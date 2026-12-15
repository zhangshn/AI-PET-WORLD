import hashlib
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from ai_painter.complete_world import native_stage0_formal_contract as c


class LocalFormalStageTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)

    @unittest.skipUnless(os.name == "nt", "Windows sharing semantics")
    def test_short_lived_reader_lock_retries_only_the_same_staged_heartbeat(self):
        dst = self.root / "heartbeat.json"
        dst.write_bytes(b"old")
        real_replace = os.replace
        locked = dst.open("rb")
        self.addCleanup(locked.close)
        failed = threading.Event()
        def release_reader():
            if failed.wait(2):
                locked.close()
        reader = threading.Thread(target=release_reader)
        reader.start()
        calls = []
        def observed(temp, target):
            calls.append((temp, target))
            try:
                return real_replace(temp, target)
            except PermissionError:
                failed.set()
                raise
        try:
            with patch.object(c, "ROOT", self.root), patch.object(os, "replace", observed):
                record = c.publish(dst, b"new", self.root, replace=True, deadline=time.time()+2)
        finally:
            failed.set()
            reader.join(2)
        self.assertFalse(reader.is_alive())
        self.assertGreaterEqual(len(calls), 2)
        self.assertLessEqual(len(calls), 5)
        self.assertEqual(len(set(calls)), 1)
        self.assertEqual(record["sha256"], hashlib.sha256(b"new").hexdigest())
        self.assertEqual(dst.read_bytes(), b"new")

    @unittest.skipUnless(os.name == "nt", "Windows sharing semantics")
    def test_persistent_reader_lock_preserves_both_versions_and_throws(self):
        dst = self.root / "heartbeat.json"
        dst.write_bytes(b"old")
        with dst.open("rb"), patch.object(c, "ROOT", self.root), self.assertRaises(PermissionError):
            c.publish(dst, b"new", self.root, replace=True)
        self.assertEqual(dst.read_bytes(), b"old")
        self.assertEqual(next(self.root.glob("*.pending")).read_bytes(), b"new")

    def test_unrelated_failure_or_expired_deadline_does_not_repeat_publication(self):
        dst = self.root / "heartbeat.json"
        with patch.object(os, "replace", side_effect=FileNotFoundError()) as replace:
            with self.assertRaises(FileNotFoundError):
                c.replace_status(self.root / "a", dst, time.time()+1)
            self.assertEqual(replace.call_count, 1)
            with self.assertRaises(TimeoutError):
                c.replace_status(self.root / "a", dst, time.time()-1)
            self.assertEqual(replace.call_count, 1)

    def test_successor_gpu_entry_reserves_on_both_card_limits(self):
        from native_stage0_formal_worker import checked_card
        uuid="GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd"
        def row(used, free, temperature=40):
            return f"{uuid}, 8151, {used}, {free}, {temperature}"
        self.assertEqual(checked_card(row(2000,6151),True)["usedMiB"],2000)
        for reading in (row(3000,5151),row(2000,5000),row(2000,6151,85),row(2000,6151)+"\n"+row(2000,6151)):
            with self.subTest(reading=reading),self.assertRaises(ValueError):
                checked_card(reading,True)
        self.assertEqual(checked_card(row(3000,5151),False)["freeMiB"],5151)

    def card_stream(self):
        from native_stage0_formal_worker import OwnedCardStream
        from unittest.mock import Mock
        file = self.root / "card.csv"
        log = file.open("xb", buffering=0)
        self.addCleanup(log.close)
        sampler = Mock()
        sampler.poll.return_value = None
        return log, sampler, OwnedCardStream(file, log, sampler)

    @staticmethod
    def sample(ms, values="8151, 2000, 6151, 35.12"):
        from datetime import datetime
        stamp = datetime.fromtimestamp(ms/1000).strftime("%Y/%m/%d %H:%M:%S.%f")[:-3]
        return f"{stamp}, GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd, {values}\r\n".encode()

    def test_owned_stream_catches_up_with_partial_rows_without_query(self):
        log, sampler, feed = self.card_stream()
        now = time.time_ns()//1000000 - 100
        log.write(b"".join(self.sample(i) for i in range(now-6000,now,500)))
        line = self.sample(now, "8151, 3000, 5151, 31")
        log.write(line[:20])
        with patch("subprocess.run", side_effect=AssertionError("extra card query")):
            self.assertEqual(feed.check(self.root, False, True, time.time()+2)["usedMiB"], 2000)
            log.write(line[20:])
            self.assertEqual(feed.check(self.root, False, False, time.time()+2)["usedMiB"], 3000)
            with self.assertRaisesRegex(ValueError, "budget"):
                feed.check(self.root, False, True, time.time()+2)
            sampler.poll.return_value = 0
            with self.assertRaisesRegex(ValueError, "sampler"):
                feed.check(self.root, False, False, time.time()+2)

    def test_owned_stream_rejects_untrusted_acquisition(self):
        from native_stage0_formal_worker import OwnedCardStream
        log, sampler, _ = self.card_stream()
        now = time.time_ns()//1000000 - 50
        good = self.sample(now)
        for row in (b"", b"truncated", b"bad\n", b"x"*512, self.sample(now+5000), self.sample(now-4100),
                    good+good, good+self.sample(now-200), self.sample(now-4000)+good,
                    self.sample(now-500, "8151, 5100, 2800, 85")+good, self.sample(now-500, "8151, 6000, 2120, 40")+good,
                    self.sample(now-500, "8151, 4000, 1800, 31")+good, good.replace(b"GPU-48", b"GPU-00"),
                    self.sample(now-500, "8152, 2000, 6151, 35")+good):
            with self.subTest(row=row):
                log.seek(0)
                log.truncate()
                log.write(row)
                feed = OwnedCardStream(self.root/"card.csv", log, sampler)
                with self.assertRaises(ValueError):
                    feed.check(self.root, False, False, time.time()+1)

    def test_owned_stream_bound_to_open_file_and_phase(self):
        log, _, feed = self.card_stream()
        log.write(self.sample(time.time_ns()//1000000 - 50))
        with self.assertRaises(ValueError):
            feed.check(self.root, True, False, time.time()+1)
        with self.assertRaises(ValueError):
            feed.check(self.root, False, False, time.time()-1)
        log.close()
        (self.root/"card.csv").rename(self.root/"original")
        (self.root/"card.csv").write_bytes((self.root/"original").read_bytes())
        with self.assertRaisesRegex(ValueError, "identity"):
            feed.check(self.root, False, False, time.time()+1)

    def test_core_balance_uses_the_unmodified_native_loss_without_a_foreign_scope(self):
        import painter_stage4_rock_background_training_profile_v1 as profile
        from ai_painter.complete_world import native_stage0_formal_device as driver
        model = object()
        with patch.object(c, "RUN_ID", driver.CORE_BALANCE):
            with driver.stage0_objective(profile, model):
                self.assertIsNone(profile._SUPPORT_SUCCESSOR.get())
                self.assertIsNone(profile._BOUNDARY.get())
            for context in (profile._SUPPORT_SUCCESSOR, profile._BOUNDARY):
                token = context.set(model)
                try:
                    with self.assertRaisesRegex(ValueError, "foreign loss scope"):
                        driver.stage0_objective(profile, model)
                finally:
                    context.reset(token)
        with patch.object(c, "RUN_ID", driver.OWNED_SAMPLING), patch.object(profile, "native_support_successor") as prior:
            self.assertIs(driver.stage0_objective(profile, model), prior.return_value)
            prior.assert_called_once_with(model)

    def test_clock_successor_preserves_physical_age_checks(self):
        import prepare_native_stage0_gate as gate
        from ai_painter.complete_world import native_stage0_formal_device as driver
        clock_id = "stage0-native-256-support-structure-v13"
        self.assertIn(clock_id, driver.CORE_RUNS)
        self.assertIn(clock_id, gate.SOURCE_RUNS)
        for gap in (3771, 4053):
            with self.subTest(gap=gap):
                log, _, feed = self.card_stream()
                now = time.time_ns() // 1000000 - 10
                log.write(self.sample(now-gap))
                log.write(self.sample(now))
                if gap < 4000:
                    feed.check(self.root, False, False, time.time()+2)
                else:
                    with self.assertRaisesRegex(ValueError, "discontinuity"):
                        feed.check(self.root, False, False, time.time()+2)
                log.close()
                (self.root/"card.csv").rename(self.root/f"trace-{gap}.csv")

    def test_train_source_successor_checks_archive_identity_and_original_scope(self):
        import prepare_native_stage0_gate as gate
        import painter_stage4_rock_background_training_profile_v1 as profile
        from ai_painter.complete_world import native_stage0_formal_device as driver
        self.assertEqual(gate.SOURCE_RUN, driver.SOURCE_TRAINING)
        with patch.object(c, "RUN_ID", gate.SOURCE_RUN), driver.stage0_objective(profile, object()):
            self.assertIsNone(profile._SUPPORT_SUCCESSOR.get())
            self.assertIsNone(profile._BOUNDARY.get())
        for run_id, wrong in ((gate.GUIDE_RUN, gate.SOURCE_MANIFEST_SHA),
                              (gate.SOURCE_RUN, gate.GUIDE_MANIFEST_SHA),
                              (gate.SOURCE_RUN, gate.CORRECTED_MANIFEST_SHA),
                              (driver.CORE_BALANCE, gate.SOURCE_MANIFEST_SHA)):
            with self.assertRaisesRegex(ValueError, "unregistered_corrected_release"):
                gate.corrected_source(None, {"runId": run_id, "sourceRelease": {"sha256": wrong}},
                                      {}, {}, [], {})

    def test_registered_source_generations_keep_their_own_replacement_sets(self):
        import prepare_native_stage0_gate as gate
        from check_stage4_mvp_structured_object_v18_cpu_acceptance import BoundReader

        # Read immutable metadata through the ordinary gate, never a held-out
        # image, checkpoint or training service. The last index row is a dict
        # in both generations and must not select the correction policy.
        versions = {}
        for version in (9, 10, 11, 12, 13, 14):
            with self.subTest(version=version):
                file = gate.ROOT / "data/ai-painter/system-governance" / (
                    f"ai-painter-native-stage0-formal-training-v{version}.json")
                policy = json.loads(file.read_bytes())
                self.assertEqual(policy["runId"], f"stage0-native-256-support-structure-v{version}")
                reader = BoundReader(gate.ROOT)
                _, rows, expected, order, plan = gate.source(reader, policy)
                ids = reader.json(policy["trainMembership"])["sampleIds"]
                self.assertEqual(plan["datasetManifest"], policy["sourceRelease"])
                self.assertEqual(ids, list(rows))
                self.assertEqual(len(set(order)), 48)
                self.assertEqual(set(order), set(ids))
                self.assertTrue(all(row["split"] == "train" for row in rows.values()))
                changes = {sid for sid in ids if "verifiedParent" in expected[sid]}
                if version == 14:
                    self.assertEqual(changes, versions[True] | {
                        "mvp64-slot183-monsoon-bamboo-20261215", "mvp64-slot184-seasonal-forest-20261215"})
                else:
                    self.assertEqual(len(changes), 6 if version >= 12 else 4)
                    self.assertEqual(changes, versions.setdefault(version >= 12, changes))
                reader.unchanged()
        self.assertEqual(versions[True] - versions[False],
                         {"mvp64-slot148-red-earth-20261214", "mvp64-slot188-dry-transition-20261214"})
        self.assertTrue(versions[False] < versions[True])

    def test_numeric_stop_keeps_the_named_parameters_original_five_gradients(self):
        import io
        import torch
        from ai_painter.complete_world import native_stage0_formal_device as driver
        from ai_painter.complete_world import terrain_ecology_native_joint_priority_device_v1 as gradients

        model = torch.nn.Linear(2, 1)
        cause = ValueError("actual four-term total gradient identity differs at parameter 0")
        guards = []
        with self.assertRaises(ValueError) as caught:
            with driver.capture_failed_gradient(model, lambda: guards.append(True)):
                observer = gradients._OBSERVER.get()
                for index, label in enumerate(gradients.COMPONENTS_IN_ORDER):
                    values = [None] * 109
                    if index != 2:
                        values[0] = torch.full_like(model.weight, float(index))
                    observer("complete", label, tuple(values))
                raise cause
        self.assertIs(caught.exception, cause)
        self.assertEqual(guards, [True])
        capture = torch.load(io.BytesIO(cause.native_failed_gradient), weights_only=True)
        self.assertEqual(capture["name"], "weight")
        self.assertEqual(capture["labels"], list(gradients.COMPONENTS_IN_ORDER))
        self.assertEqual(capture["shape"], list(model.weight.shape))
        self.assertEqual(len(capture["gradients"]), 5)
        for index, value in enumerate(capture["gradients"]):
            if index == 2:
                self.assertIsNone(value)
            else:
                self.assertTrue(torch.equal(value, torch.full_like(model.weight, float(index))))

    def test_resource_failure_does_not_attempt_a_numerical_capture(self):
        from ai_painter.complete_world import native_stage0_formal_device as driver

        error = ValueError("host memory limit")
        with self.assertRaises(ValueError) as caught:
            with driver.capture_failed_gradient(None, lambda: self.fail("unexpected device read")):
                raise error
        self.assertIs(caught.exception, error)
        self.assertFalse(hasattr(error, "native_failed_gradient"))

    def test_exclusive_checkpoint_and_aggregate_reserve(self):
        dst=self.root/"recovery.pt"
        with patch.object(c,"ROOT",self.root):
            ref=c.publish(dst,b"x",self.root)
            self.assertEqual(ref["sha256"],hashlib.sha256(b"x").hexdigest())
            with self.assertRaises(FileExistsError):c.publish(dst,b"replacement",self.root)
            self.assertEqual(dst.read_bytes(),b"x")
            with self.assertRaises(ValueError):c.room(self.root,65*c.MIB,64*c.MIB)

    def test_fresh_ticket_rejects_parent_skipped_position_or_foreign_worker(self):
        root=self.root/"run";folder=root/"segments/01";folder.mkdir(parents=True)
        f=folder/"ticket.json";active=self.root/"active.json"
        active.write_text(json.dumps({"runnerPid":22,"executableSha256":"actual"}))
        ticket={"runId":c.RUN_ID,"phase":"cpu_rehearsal","segment":1,"startPair":0,"endPair":24,
                "issuedAtUtc":"2026-11-03T00:00:00+00:00","segmentDeadlineUtc":"2026-11-03T00:10:00+00:00",
                "runDeadlineUtc":"2026-11-03T06:00:00+00:00","policySha256":"sha","ownerRunnerPid":22,"previous":None}
        with patch.object(c,"CPU_RUN",root),patch.object(c,"ACTIVE",active),patch.object(c,"binding_external_python",return_value="actual"):
            at=c.timestamp(ticket["issuedAtUtc"])+1
            f.write_text(json.dumps(ticket));self.assertIsNone(c.verify_ticket(root,1,cpu=True,policy_sha="sha",current_time=at)["previous"])
            for changed in ({"previous":{"source":"smoke"}},{"ownerRunnerPid":9},{"endPair":48},{"phase":"train"},{"policySha256":"wrong"}):
                with self.subTest(changed=changed),self.assertRaises(ValueError):
                    f.write_text(json.dumps({**ticket,**changed}));c.verify_ticket(root,1,cpu=True,policy_sha="sha",current_time=at)
            f.write_text(json.dumps(ticket))
            with self.assertRaises(ValueError):c.verify_ticket(root,1,cpu=True,policy_sha="sha",current_time=at+900)

    def test_mode_receipt_preserves_order_and_exact_boolean_types(self):
        old=[{"modules":[("",True),("layer",False)],"requiresGrad":[("w",True)]}]
        self.assertEqual(c.primitive_modes(old)[0]["modules"],[["",True],["layer",False]])
        old[0]["modules"][0]=("",1)
        with self.assertRaises(ValueError):c.primitive_modes(old)

if __name__=="__main__":unittest.main()
