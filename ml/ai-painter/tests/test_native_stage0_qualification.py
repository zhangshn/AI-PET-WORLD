"""Owned CPU fixture for native-stage0-qualification.test.mjs. No training inputs."""
import os
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import patch


class QualificationWindowTests(unittest.TestCase):
    def test_order_and_phase_limits(self):
        from ai_painter.complete_world import native_stage0_qualification as q
        ticket = dict(attempt="a", orderSha256="order", policy="p", package="q", phase="cpu",
                      issuedAtUtc="2026-12-19T23:59:59Z", deadlineUtc="2026-12-20T00:04:59Z")
        start = int(q.c.timestamp(ticket["issuedAtUtc"]) * 1000)
        window = dict(start=start-1, lastStart=start, deadline=start+3001000, requiredMs=3001000)
        issue = dict(id="a", pack=dict(window=window, orderSha256="order", base="p", package="q"),
                     issued=start-1, lastStart=start, deadline=window["deadline"])
        claim = dict(id="a", orderSha256="order", at=ticket["issuedAtUtc"])
        with patch.object(q.time, "time", return_value=start/1000+1):
            q.verify_window(ticket, issue, claim)
            for changed in [None, dict(claim, orderSha256="other"), dict(claim, at="2026-12-20T00:00:00Z")]:
                with self.assertRaises(ValueError):
                    q.verify_window(ticket, issue, changed)
            with self.assertRaises(ValueError):
                q.verify_window(dict(ticket, deadlineUtc="2026-12-20T00:05:00Z"), issue, claim)
        for tick in [start/1000-1, start/1000+300]:
            with patch.object(q.time, "time", return_value=tick), self.assertRaises(ValueError):
                q.verify_window(ticket, issue, claim)


class QualificationEvidenceTests(unittest.TestCase):
    def test_admission_measurements_and_runtime_limits(self):
        from types import SimpleNamespace
        import native_stage0_formal_worker as worker

        threads = SimpleNamespace(get_num_threads=lambda: 2, get_num_interop_threads=lambda: 2)
        root = Path.cwd()
        with patch.object(worker.c, "publish") as publish:
            for point in ("started", "loaded", "finished"):
                sample = worker._qualification_sample(root, torch=threads if point == "finished" else None)
                self.assertGreater(sample["workingSetBytes"], 0)
                self.assertGreater(sample["processThreads"], 0)
                self.assertGreater(worker.c.timestamp(sample["atUtc"]), 0)
                self.assertEqual(sample["hostMinimumBytes"], (10 if point == "finished" else 13) * 2**30)
                self.assertEqual(sample["diskMinimumBytes"], 2 * 2**30)
                sample.update(hostFreeBytes=sample["hostMinimumBytes"], diskFreeBytes=sample["diskMinimumBytes"])
                worker._qualification_observe(root / "stage", point, sample)
                for key in ("hostFreeBytes", "diskFreeBytes"):
                    low = dict(sample, **{key: sample[key] - 1})
                    with self.assertRaisesRegex(ValueError, "entry headroom"):
                        worker._qualification_observe(root / "stage", point, low)
                    publish.assert_called_with(root / "stage" / f"worker-{point}.json",
                                               worker.c.encoded(low), root, reserve=65 * worker.c.MIB + 65536)
            for key in ("torchThreads", "torchInteropThreads"):
                with self.assertRaisesRegex(ValueError, "thread limit"):
                    worker._qualification_observe(root / "stage", "finished", dict(sample, **{key: 3}))
            publish.side_effect = OSError("unavailable")
            with self.assertRaises(OSError):
                worker._qualification_observe(root / "stage", "finished", sample)

    def test_failure_snapshot_and_changed_network_and_optimizer(self):
        from unittest.mock import Mock
        import native_stage0_formal_worker as worker

        driver, trial, position = Mock(), object(), {"epoch": 1}
        root = Path.cwd()
        before = dict(networks="a", adamw="b")
        after = dict(networks="c", adamw="d")
        driver.pre_pair_capture.return_value = b"private"
        with patch.object(worker.c, "state_digests", return_value=before), patch.object(worker.c, "publish") as publish:
            result = {}
            raw = worker._qualification_before_pair(driver, trial, position, root / "stage", result)
            driver.pre_pair_capture.assert_called_once_with(trial, position)
            self.assertEqual(raw, b"private")
            self.assertEqual(result, {"beforeStates": before})
            publish.assert_called_once_with(root / "stage" / "pair-before-states.json",
                                            worker.c.encoded(before), root, reserve=65 * worker.c.MIB + 65536)
            for size in (0, 63 * worker.c.MIB + 1):
                driver.pre_pair_capture.return_value = range(size)
                with self.assertRaisesRegex(ValueError, "pre-pair capture"):
                    worker._qualification_before_pair(driver, trial, position, root / "stage", {})
            publish.side_effect = OSError("no evidence")
            with self.assertRaises(OSError):
                worker._qualification_before_pair(driver, trial, position, root / "stage", {})
        worker._qualification_changed(before, after)
        for key in before:
            with self.assertRaisesRegex(ValueError, "unchanged " + key):
                worker._qualification_changed(before, dict(after, **{key: before[key]}))


def fixture(folder, mode):
    root = folder.parent
    assert (Path.cwd() / "fixture-only").read_text() == "cpu-qualification"
    assert folder.resolve().is_relative_to(Path.cwd()) and os.environ["CUDA_VISIBLE_DEVICES"] == ""
    project = Path(__file__).resolve().parents[1]
    sys.path[:0] = [str(project / "src"), str(project / ".venv/Lib/site-packages")]
    import torch
    from ai_painter.complete_world import native_stage0_formal_contract as c
    from ai_painter.complete_world.native_stage0_qualification import paired_steps, check_live
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    c.ROOT = Path.cwd()
    torch.manual_seed(1)
    ticket = c.read(folder / "ticket.json")
    ticket["ticketDigest"] = c.binding(folder / "ticket.json")["sha256"]
    check_live(root, ticket)

    def emit(name, data):
        return c.publish(folder / name, c.encoded(data), root)

    def sync(point):
        if mode == point:
            emit("sync.json", dict(pid=os.getpid(), point=point, values=[p.item() for p in weights]))
            time.sleep(50)
            raise AssertionError("controlled interruption was not delivered")

    class Guard:
        completed = {"D": 0, "G": 0}
        last_heartbeat = 0
        charge = False

        def check(self, phase):
            check_live(root, ticket)
            c.publish(folder / "heartbeat.json", c.encoded(dict(
                workerPid=os.getpid(), phase=phase, completedInMemory=self.completed,
                runId=ticket["runId"])), root, replace=True)
            sync(phase)

    weights = [torch.nn.Parameter(torch.tensor([5.0])), torch.nn.Parameter(torch.tensor([7.0]))]

    class Trial:
        counts = {"discriminator": 0, "generator": 0}
        do, go = [torch.optim.SGD([p], lr=1.) for p in weights]

    def steps(t, check):
        for i, (opt, name) in enumerate(((t.do, "discriminator"), (t.go, "generator"))):
            weights[i].grad = torch.ones_like(weights[i])
            opt.step()
            t.counts[name] += 1

    result = dict(phase=ticket["phase"], pid=os.getpid(), attempt=ticket["attempt"])
    guard = Guard()
    if ticket["phase"] in ("pair", "cpu"):
        trial = Trial()
        # This hook precedes the service's post-hook. The scalar really changed.
        trial.do.register_step_post_hook(lambda *_: sync("before_confirmation"))
        events = []
        sync("before_pair")
        paired_steps(trial, guard, folder, ticket, steps, events)
        assert [p.item() for p in weights] == [4., 6.]
        checkpoint = emit("toy.json", dict(weights=[p.item() for p in weights], counts=trial.counts))
        result.update(counts=trial.counts, updates=events, checkpoint=checkpoint)
    else:
        assert ticket["phase"] == "restore"
        sync("during_restore")
        previous = c.read(root / folder.name.replace("restore-", "pair-") / "result.json")
        assert previous["pid"] != os.getpid()
        checkpoint = previous["checkpoint"]
        data = c.read(c.bound(checkpoint, root / folder.name.replace("restore-", "pair-") / "toy.json"))
        assert data == dict(weights=[4., 6.], counts=dict(discriminator=1, generator=1))
        result.update(restored=dict(D=1, G=1), checkpoint=checkpoint, optimizerUpdates=0)
    assert not torch.cuda.is_initialized()
    guard.check("segment_complete")
    emit("result.json", dict(**result, added=guard.completed, cpuFixture=True))
    sync("after_result")


if __name__ == "__main__":
    fixture(Path(sys.argv[1]).resolve(), sys.argv[2])
