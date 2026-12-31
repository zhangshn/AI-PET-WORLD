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


@unittest.skipUnless(os.name == "nt", "Windows sharing semantics")
class TerrainContrastBindingTests(unittest.TestCase):
    def test_entry_forecast_keeps_original_precision_and_entry_evaluation(self):
        self.assertIn(c.WORKER_ENTRY_RUN, c.PAIRED_CONV_RUNS)
        self.assertIn(c.WORKER_ENTRY_RUN, c.HOST_ADMISSION_RUNS)
        self.assertIn(c.WORKER_ENTRY_RUN, c.PAIRED_NORM_RUNS)

    def test_convolution_pair_refuses_overwrite_and_overrun(self):
        import torch
        from ai_painter.complete_world.native_stage0_formal_device import _ActivationAdjoint
        pair = _ActivationAdjoint(convolution=True)
        source = torch.tensor([1 + 2**-35], dtype=torch.float64)
        first = pair.rounded(source)
        with self.assertRaisesRegex(ValueError, "unconsumed"):
            pair.rounded(source)
        self.assertIs(pair.take(first), source)
        for _ in range(74):
            self.assertIs(pair.take(pair.rounded(source)), source)
        with self.assertRaisesRegex(ValueError, "missing paired"):
            pair.take(pair.rounded(source))

    def test_convolution_pair_checks_every_adjoining_gradient(self):
        from types import SimpleNamespace
        from ai_painter.complete_world.native_stage0_formal_device import _TerrainInputPrecision, _ActivationAdjoint
        pair = _ActivationAdjoint(convolution=True)
        state = SimpleNamespace(conv_pair=pair, calls=dict.fromkeys(range(30), 5),
                                weight_calls=dict.fromkeys(range(8), 5), bias_calls=dict.fromkeys(range(15), 5))
        with patch.object(c, "RUN_ID", c.PAIRED_CONV_RUN):
            for pair.calls, pair.pending in ((74, None), (75, object()), (76, None)):
                with self.assertRaisesRegex(ValueError, "incomplete paired terrain convolution"):
                    _TerrainInputPrecision.verify(state)
            pair.calls, pair.pending = 75, None
            _TerrainInputPrecision.verify(state)

    def test_paired_activation_preserves_unrounded_value_only_for_matching_tensor_once(self):
        import torch
        from ai_painter.complete_world.native_stage0_formal_device import _ActivationAdjoint
        pair = _ActivationAdjoint()
        value = torch.tensor([1.0 + 2**-30], dtype=torch.float64)
        rounded = pair.rounded(value)
        self.assertFalse(torch.equal(rounded.double(), value))
        self.assertIs(pair.take(rounded), value)
        with self.assertRaisesRegex(ValueError, "missing paired"):
            pair.take(rounded)
        for mutate in (lambda t: t.clone(), lambda t: t.add_(0), lambda t: t.view(1, 1)):
            with self.assertRaisesRegex(ValueError, "derivative changed"):
                pair.take(mutate(pair.rounded(value)))
        self.assertEqual(pair.calls, 1)

    def test_paired_terrain_gradients_are_complete_and_consumed(self):
        from types import SimpleNamespace
        from ai_painter.complete_world.native_stage0_formal_device import _OrderedAdjoints, _ActivationAdjoint
        pair = _ActivationAdjoint()
        counts = SimpleNamespace(pair=pair, upsamples=15, activations=135, inputs=15, filter_calls=5)
        with patch.object(c, "RUN_ID", c.PAIRED_NORM_RUN):
            for pair.calls, pair.pending in ((79, None), (80, object()), (81, None)):
                with self.assertRaisesRegex(ValueError, "incomplete paired"):
                    _OrderedAdjoints.verify(counts)
            pair.calls, pair.pending = 80, None
            _OrderedAdjoints.verify(counts)

    def test_v25_ordered_bilinear_matches_independent_double_vjp(self):
        import torch
        from ai_painter.complete_world.native_stage0_formal_device import _bilinear_adjoint
        for h, w in ((1, 1), (1, 7), (5, 1), (7, 9), (96, 128), (48, 64), (24, 32)):
            x = torch.zeros((1, 2, h, w), dtype=torch.float64, requires_grad=True)
            y = torch.nn.functional.interpolate(x, scale_factor=2, mode="bilinear", align_corners=False)
            corners = torch.zeros_like(y, dtype=torch.float32)
            corners[..., 0, 0], corners[..., -1, -1] = 1, -2
            mixed = torch.arange(y.numel()).reshape_as(y).float().sin()
            for dy in (mixed, corners, torch.ones_like(corners)):
                expected = torch.autograd.grad(y, x, dy.double(), retain_graph=True)[0]
                self.assertTrue(torch.equal(_bilinear_adjoint(dy), expected.float()), (h, w))

    def test_v25_convolution_mode_is_restored_on_failure(self):
        import torch
        from ai_painter.complete_world.native_stage0_formal_device import _fixed_convolutions
        previous = torch.backends.cudnn.deterministic
        with self.assertRaisesRegex(RuntimeError, "test failure"):
            with _fixed_convolutions():
                self.assertTrue(torch.backends.cudnn.deterministic)
                raise RuntimeError("test failure")
        self.assertEqual(torch.backends.cudnn.deterministic, previous)

    def test_v25_requires_full_adjoint_receipts_for_generator_update(self):
        from types import SimpleNamespace
        from ai_painter.complete_world import native_stage0_formal_device as driver
        ordered = object.__new__(driver._OrderedAdjoints)
        ordered.inputs, ordered.upsamples, ordered.activations = 15, 15, 135
        ordered.filter_calls = 0
        prior = SimpleNamespace(calls=5, norm_calls=5, verify=lambda: None, bias_calls={"total": 75},
                                weight_calls={"total": 40})
        with patch.object(c, "RUN_ID", c.ORDERED_ADJOINT_RUN):
            mode = (prior, prior, prior, prior, ordered)
            self.assertEqual(driver.precision_receipt(mode)["profile"], driver.ORDERED_PROFILE)
            for key in ("inputs", "upsamples", "activations"):
                with patch.object(ordered, key, getattr(ordered, key) - 1), self.assertRaises(ValueError):
                    driver.precision_receipt(mode)
            with self.assertRaises(ValueError):
                driver.precision_receipt(mode[:-1])
        with patch.object(c, "RUN_ID", c.DECODER_WEIGHT_RUN):
            for count in (0, 4, 6):
                ordered.filter_calls = count
                with self.assertRaisesRegex(ValueError, "decoder filter count"):
                    driver.precision_receipt(mode)
            ordered.filter_calls = 5
            receipt = driver.precision_receipt(mode)
            self.assertEqual(receipt["profile"], driver.DECODER_WEIGHT_PROFILE)
            self.assertEqual(receipt["decoderFilterCalls"], 5)
            with patch.object(c, "RUN_ID", c.CLOCK_CHECK_RUN):
                self.assertEqual(driver.precision_receipt(mode), receipt)
        with patch.object(c, "RUN_ID", c.ORDERED_ADJOINT_RUN), self.assertRaises(ValueError):
            driver.precision_receipt(mode)

    def test_host_admission_shares_the_ticket_clock_and_never_waits_below_hard_floors(self):
        from datetime import datetime, timezone
        from types import SimpleNamespace
        import native_stage0_formal_worker as worker
        sample = {"hostFreeBytes": 13791027200, "hostMinimumBytes": 13 * 2**30,
                  "diskFreeBytes": 388913254400, "diskMinimumBytes": 2 * 2**30}
        stamp = lambda sec: datetime.fromtimestamp(sec, timezone.utc).isoformat()
        ticket = {"issuedAtUtc": stamp(0), "segmentDeadlineUtc": stamp(840), "runDeadlineUtc": stamp(32400)}
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for first, seconds, polls in ((sample, 2.5, 58), (sample, 60, 0),
                                          ({**sample, "hostFreeBytes": 13 * 2**30}, 1, 0),
                                          ({**sample, "hostFreeBytes": 10 * 2**30 - 1}, 1, 0),
                                          ({**sample, "diskFreeBytes": 2 * 2**30 - 1}, 1, 0)):
                clock = SimpleNamespace(time=lambda: seconds, monotonic=lambda: seconds)
                def advance(duration):
                    nonlocal seconds
                    seconds += duration
                clock.sleep = advance
                info = {}
                with patch.object(worker, "time", clock), patch.object(worker, "_entry_headroom", return_value=first):
                    last = worker._wait_for_entry_memory(root, ticket, first, info)
                self.assertEqual(info["polls"], polls)
                self.assertLessEqual(seconds, 60)
                self.assertEqual(last, first)
                if first["hostFreeBytes"] < sample["hostMinimumBytes"]:
                    with self.assertRaisesRegex(ValueError, "entry headroom"):
                        worker._verify_headroom(last)
            (root / "stop.json").write_bytes(b"{}")
            with patch.object(worker, "time", SimpleNamespace(time=lambda: 1, monotonic=lambda: 1)):
                with self.assertRaisesRegex(ValueError, "registered stop"):
                    worker._wait_for_entry_memory(root, ticket, sample, {})

    def test_v24_host_recovery_revalidates_before_exactly_one_segment(self):
        import torch
        import native_stage0_formal_worker as worker
        from ai_painter.complete_world import native_stage0_formal_device as device
        from datetime import datetime, timezone
        now = time.time()
        stamp = lambda sec: datetime.fromtimestamp(now + sec, timezone.utc).isoformat()
        low = {"hostFreeBytes": 13791027200, "hostMinimumBytes": 13 * 2**30,
               "diskFreeBytes": 388913254400, "diskMinimumBytes": 2 * 2**30}
        ready = {**low, "hostFreeBytes": 13 * 2**30}
        ticket = {"runId": c.HOST_ADMISSION_RUN, "phase": "train", "segment": 8, "startPair": 168,
                  "endPair": 192, "issuedAtUtc": stamp(-1), "segmentDeadlineUtc": stamp(830),
                  "runDeadlineUtc": stamp(32000)}
        for change in ("ticket", "dipped", "recovered"):
            with tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                folder = root / "segments" / "08"
                folder.mkdir(parents=True)
                policy = root / "policy.json"
                policy.write_bytes(b"{}")
                (folder / "ticket.json").write_bytes(c.encoded(ticket))
                second = {**ticket, "endPair": 193} if change == "ticket" else ticket
                readings = [low, ready, low if change == "dipped" else ready]
                with patch.multiple(c, ROOT=root, RUN=root, RUN_ID=ticket["runId"], POLICY=policy), \
                     patch.object(worker.sys, "argv", ["worker", "--segment", "8"]), \
                     patch.object(worker, "constrain_stage0_job"), patch.object(worker.time, "sleep"), \
                     patch.object(worker, "_entry_headroom", side_effect=readings), \
                     patch.object(c, "verify_ticket", side_effect=[ticket, second]) as verify, \
                     patch.object(torch, "set_num_threads"), patch.object(torch, "set_num_interop_threads"), \
                     patch.object(device, "device_segment", return_value={}) as segment:
                    if change == "recovered":
                        worker.main()
                        segment.assert_called_once()
                        result = c.read(folder / "result.json")
                        self.assertEqual(result["entryAdmission"]["first"], low)
                        self.assertEqual(result["entryAdmission"]["last"], ready)
                        self.assertEqual(result["entryAdmission"]["polls"], 1)
                        self.assertFalse((folder / "worker-failure.json").exists())
                    else:
                        reason = "ticket changed" if change == "ticket" else "entry headroom"
                        with self.assertRaisesRegex(ValueError, reason):
                            worker.main()
                        segment.assert_not_called()
                        self.assertFalse((folder / "result.json").exists())
                        self.assertIn(reason, c.read(folder / "worker-failure.json")["detail"])
                    self.assertEqual(verify.call_count, 2)

    def test_entry_readings_at_exact_limits_and_shortfalls(self):
        from types import SimpleNamespace
        import native_stage0_formal_worker as worker
        for cpu in (True, False):
            host, disk = (10 if cpu else 13) * 2**30, 2 * 2**30
            with patch("psutil.virtual_memory", return_value=SimpleNamespace(available=host)), \
                 patch("shutil.disk_usage", return_value=SimpleNamespace(free=disk)):
                sample = worker._entry_headroom(Path.cwd(), cpu)
            self.assertEqual(sample, {"hostFreeBytes": host, "hostMinimumBytes": host,
                                      "diskFreeBytes": disk, "diskMinimumBytes": disk})
            worker._verify_headroom(sample)
            for resource in ("host", "disk", "host+disk"):
                low = dict(sample)
                for key in resource.split("+"):
                    low[key+"FreeBytes"] -= 1
                with self.assertRaises(ValueError) as caught:
                    worker._verify_headroom(low)
                self.assertEqual(str(caught.exception), "native_stage0_formal/entry headroom " + resource
                                 + " " + c.encoded(low).decode("ascii"))

    def test_entry_failure_written_after_ticket_validation_only(self):
        import native_stage0_formal_worker as worker
        sample = {"hostFreeBytes": 13 * 2**30 - 1, "diskFreeBytes": 3 * 2**30,
                  "hostMinimumBytes": 13 * 2**30, "diskMinimumBytes": 2 * 2**30}
        for final in (False, True):
            with tempfile.TemporaryDirectory() as temp:
                root, segment = Path(temp), 48 if final else 13
                folder = root / "segments" / str(segment)
                folder.mkdir(parents=True)
                policy = root / "policy.json"
                policy.write_bytes(b"{}")
                ticket = folder / ("final-readback-ticket.json" if final else "ticket.json")
                data = {"runId": c.RESOURCE_EVIDENCE_RUN, "segment": segment}
                ticket.write_bytes(c.encoded(data))
                failure = folder / ("final-readback-failure.json" if final else "worker-failure.json")
                args = ["worker", "--verify-final" if final else "--segment", str(segment)]
                with patch.multiple(c, ROOT=root, RUN=root, RUN_ID=data["runId"], POLICY=policy), \
                     patch.object(worker.sys, "argv", args), patch.object(worker, "constrain_stage0_job"), \
                     patch.object(worker, "_entry_headroom", return_value=sample) as probe, \
                     patch.object(c, "final_ticket" if final else "verify_ticket", return_value=data) as verify:
                    verify.side_effect = ValueError("invalid ticket")
                    with self.assertRaisesRegex(ValueError, "invalid ticket"):
                        worker.main()
                    self.assertFalse(failure.exists())
                    probe.assert_not_called()
                    verify.side_effect = None
                    with self.assertRaisesRegex(ValueError, "entry headroom host") as caught:
                        worker.main()
                    record = c.read(failure)
                    self.assertEqual(record["ticket"], c.binding(ticket))
                    self.assertEqual(record["policySha256"], c.binding(policy)["sha256"])
                    self.assertEqual(record["entryResources"], sample)
                    self.assertEqual(record["runId"], data["runId"])
                    self.assertEqual(record["segment"], segment)
                    self.assertEqual(record["detail"], str(caught.exception))
                    self.assertEqual(record["pid"], os.getpid())
                    self.assertEqual(record["errorType"], "ValueError")

    def test_plain_weight_receipts_do_not_accept_compensating_call_counts(self):
        from types import SimpleNamespace
        import native_stage0_formal_worker as worker
        from ai_painter.complete_world import native_stage0_formal_device as device
        run = c.TERRAIN_WEIGHT_RUN
        self.assertEqual(worker.CANDIDATE_POLICIES[run].name, "ai-painter-native-stage0-formal-training-v22.json")
        modes = [SimpleNamespace(calls=5, norm_calls=5) for _ in range(3)]
        extra = SimpleNamespace(calls=dict.fromkeys(range(30), 5), bias_calls=dict.fromkeys(range(15), 5),
                                weight_calls=dict.fromkeys(device.TERRAIN_PLAIN_WEIGHTS, 5))
        extra.verify = lambda: device._TerrainInputPrecision.verify(extra)
        modes.append(extra)
        with patch.object(c, "RUN_ID", run):
            receipt = device.precision_receipt(modes)
            self.assertEqual(receipt["terrainWeightCalls"], 40)
            self.assertEqual(receipt["profile"], device.TERRAIN_WEIGHT_PROFILE)
            extra.weight_calls.update({8: 4, 12: 6})
            with self.assertRaisesRegex(ValueError, "incomplete terrain weight"):
                device.precision_receipt(modes)

    def test_registered_terrain_bias_reduction_and_per_layer_receipts(self):
        from types import SimpleNamespace
        import torch
        import native_stage0_formal_worker as worker
        from ai_painter.complete_world import native_stage0_formal_device as device
        run = c.TERRAIN_BIAS_RUN
        self.assertEqual(worker.CANDIDATE_POLICIES[run].name, "ai-painter-native-stage0-formal-training-v21.json")
        for width in (48, 96, 192):
            dy = torch.tensor([1e8, 1., -1e8, 2.]).repeat(1, width, 2, 1)
            torch.testing.assert_close(device._terrain_bias_sum(dy), torch.full((width,), 6.), rtol=0, atol=0)
        with self.assertRaisesRegex(ValueError, "invalid Stage0 terrain adjoint"):
            device._terrain_bias_sum(dy.double())
        modes = [SimpleNamespace(calls=5, norm_calls=5) for _ in range(3)]
        extra = SimpleNamespace(calls=dict.fromkeys(range(30), 5), bias_calls=dict.fromkeys(range(15), 5))
        extra.verify = lambda: device._TerrainInputPrecision.verify(extra)
        modes.append(extra)
        with patch.object(c, "RUN_ID", run):
            self.assertEqual(device.precision_receipt(modes), dict(profile=device.TERRAIN_BIAS_PROFILE,
                             normInputCalls=80, convInputCalls=75, terrainConvBiasCalls=75,
                             terrainCalls=5, outputCalls=5, biasCalls=5))
            extra.bias_calls.update({2: 4, 3: 6})
            with self.assertRaisesRegex(ValueError, "incomplete terrain bias"):
                device.precision_receipt(modes)

    def test_terrain_input_coverage_requires_each_registered_layer_five_times(self):
        from types import SimpleNamespace
        from ai_painter.complete_world import native_stage0_formal_device as device
        import native_stage0_formal_worker as worker
        run = c.TERRAIN_INPUT_RUN
        self.assertEqual(worker.CANDIDATE_POLICIES[run].name, "ai-painter-native-stage0-formal-training-v20.json")
        self.assertEqual(c.registered_model(run), c.registered_model(c.CONTRAST_RUN))
        modes = [SimpleNamespace(calls=5, norm_calls=5) for _ in range(3)]
        extra = SimpleNamespace(calls=dict.fromkeys(range(30), 5))
        extra.verify = lambda: device._TerrainInputPrecision.verify(extra)
        modes.append(extra)
        with patch.object(c, "RUN_ID", run):
            self.assertEqual(device.precision_receipt(modes), dict(profile=device.TERRAIN_INPUT_PROFILE,
                             normInputCalls=80, convInputCalls=75, terrainCalls=5, outputCalls=5, biasCalls=5))
            extra.calls.update({1: 4, 2: 6})
            with self.assertRaisesRegex(ValueError, "incomplete terrain input"):
                device.precision_receipt(modes)
        with patch.object(c, "RUN_ID", c.STEM_NORM_RUN):
            with self.assertRaisesRegex(ValueError, "incomplete stem bias"):
                device.precision_receipt(modes)

    def test_convolution_input_gradient_matches_explicit_double_transpose(self):
        import torch
        from ai_painter.complete_world.native_stage0_formal_device import _terrain_conv_dx, _terrain_plain_weight
        gen = torch.Generator().manual_seed(20260929)
        x = torch.randn(1, 4, 24, 32, generator=gen)
        dy = torch.randn(1, 3, 24, 32, generator=gen)
        w = torch.randn(3, 4, 3, 3, generator=gen)
        ref = torch.nn.functional.conv_transpose2d(dy.double(), w.double(), padding=1).float()
        with torch.no_grad():
            for mask in ((True, True, True), (True, False, True)):
                p = dict(input=x, grad_output=dy, weight=w, stride=(1, 1), dilation=(1, 1), padding=(1, 1),
                         groups=1, transposed=False, output_padding=(0, 0), bias_sizes=(3,), output_mask=mask)
                torch.testing.assert_close(_terrain_conv_dx(p, x.shape, mask), ref, rtol=0, atol=0)
                if mask[1]:
                    patches = torch.nn.functional.unfold(x.double(), 3, padding=1)
                    dw = (dy.double().flatten(2) @ patches.transpose(1, 2)).reshape_as(w).float()
                    torch.testing.assert_close(_terrain_plain_weight(p, w), dw, rtol=0, atol=0)
                else:
                    with self.assertRaisesRegex(ValueError, "invalid native terrain weight"):
                        _terrain_plain_weight(p, w)
                for change in (dict(output_mask=(False, True, True)), dict(groups=2), dict(grad_output=dy.double())):
                    with self.assertRaisesRegex(ValueError, "unexpected terrain input"):
                        _terrain_conv_dx(dict(p, **change), x.shape, mask)

    def test_stem_norm_requires_exact_profile_and_call_count(self):
        from types import SimpleNamespace
        import native_stage0_formal_worker as worker
        from ai_painter.complete_world import native_stage0_formal_device as device
        run = c.STEM_NORM_RUN
        self.assertIn(run, device.CORE_RUNS)
        self.assertIn(run, worker.GUIDE_SOURCES)
        self.assertEqual(c.registered_model(run), c.registered_model(c.CONTRAST_RUN))
        self.assertEqual(worker.CANDIDATE_POLICIES[run].name, "ai-painter-native-stage0-formal-training-v19.json")
        modes = [SimpleNamespace(calls=5, norm_calls=5) for _ in range(3)]
        with patch.object(c, "RUN_ID", run):
            self.assertEqual(device.precision_receipt(modes), dict(profile=device.NORM_PROFILE,
                             biasCalls=5, normInputCalls=5, terrainCalls=5, outputCalls=5))
            for count in (0, 4, 6):
                modes[2].norm_calls = count
                with self.assertRaisesRegex(ValueError, "incomplete stem normalization"):
                    device.precision_receipt(modes)

    def test_norm_vjp_matches_independent_formula_on_five_frozen_gradients(self):
        import io
        import torch
        from ai_painter.complete_world import native_stage0_formal_device as device
        import native_stage0_formal_worker as worker
        root = Path(__file__).resolve().parents[3]
        policy = json.loads((root / worker.CANDIDATE_POLICIES[c.STEM_NORM_RUN]).read_bytes())
        src = policy["normCorrection"]["failure"]["inputs"]
        data = (root / src["path"]).read_bytes()
        self.assertEqual(len(data), src["bytes"])
        self.assertEqual(hashlib.sha256(data).hexdigest(), src["sha256"])
        blob = torch.load(io.BytesIO(data), map_location="cpu", weights_only=True)
        inputs = dict(blob["shared"], N=1, C=48, HxW=49152, group=8, output_mask=(True, True, True))
        self.assertEqual(blob["grads"].shape, (5, 48, 192, 256))
        with torch.no_grad():
            x = inputs["input"].double().reshape(1, 8, -1) - inputs["mean"].double().unsqueeze(-1)
            scale = inputs["rstd"].double().unsqueeze(-1)
            for dy in blob["grads"].split(1):
                inputs["grad_out"] = dy
                u = (dy.double() * inputs["weight"].double().view(1, 48, 1, 1)).reshape(1, 8, -1)
                reference = (u - u.mean(-1, keepdim=True)
                             - x * (x * u).mean(-1, keepdim=True) * scale.square()) * scale
                actual = device._stem_norm_input_gradient(inputs)
                torch.testing.assert_close(actual, reference.reshape_as(dy).float(), rtol=0, atol=1e-12)
            for override in (dict(group=4), dict(grad_out=dy.double()), dict(output_mask=(True, False, True))):
                with self.assertRaisesRegex(ValueError, "unexpected stem normalization"):
                    device._stem_norm_input_gradient(dict(inputs, **override))

    def test_bias_candidate_requires_all_five_vjps_without_changing_the_old_profile(self):
        from types import SimpleNamespace
        import native_stage0_formal_worker as worker
        import prepare_native_stage0_gate as gate
        from ai_painter.complete_world import native_stage0_formal_device as device
        run = c.STEM_BIAS_RUN
        self.assertEqual(c.registered_model(run), c.registered_model(c.CONTRAST_RUN))
        self.assertIn(run, device.CORE_RUNS)
        self.assertIn(run, worker.GUIDE_SOURCES)
        self.assertIn(run, gate.GUIDE_RUNS)
        self.assertEqual(worker.CANDIDATE_POLICIES[run].name, "ai-painter-native-stage0-formal-training-v18.json")
        modes = [SimpleNamespace(calls=5) for _ in range(3)]
        with patch.object(c, "RUN_ID", run):
            self.assertEqual(device.precision_receipt(modes), dict(profile=device.STEM_PROFILE,
                             terrainCalls=5, outputCalls=5, biasCalls=5))
            for count in (4, 6):
                modes[-1].calls = count
                with self.assertRaisesRegex(ValueError, "incomplete stem bias"):
                    device.precision_receipt(modes)
            with self.assertRaisesRegex(ValueError, "incomplete stem bias"):
                device.precision_receipt(modes[:2])
        with patch.object(c, "RUN_ID", c.CONTRAST_RUN):
            self.assertEqual(device.precision_receipt(modes[:2])["profile"], device.OUTPUT_PROFILE)
            with self.assertRaisesRegex(ValueError, "unexpected precision"):
                device.precision_receipt(modes)

    def test_bias_reduction_cancels_before_rounding_and_rejects_invalid_adjoints(self):
        import math
        import torch
        from ai_painter.complete_world.native_stage0_formal_device import _stem_bias_sum
        upstream = torch.zeros((1, 48, 192, 256), dtype=torch.float32)
        for channel in range(48):
            upstream[0, channel, 0, :3] = torch.tensor([2**26, channel + 1, -(2**26)])
        expected = torch.tensor([math.fsum(x.tolist()) for x in upstream[0, :, 0, :3]], dtype=torch.float32)
        torch.testing.assert_close(_stem_bias_sum(upstream), expected, atol=0, rtol=0)
        for invalid in (upstream[:, :47], upstream.double(), upstream.detach().requires_grad_()):
            with self.assertRaisesRegex(ValueError, "invalid Stage0 stem adjoint"):
                _stem_bias_sum(invalid)
        upstream[0, 29, 0, 0] = float("nan")
        with self.assertRaisesRegex(ValueError, "nonfinite Stage0 stem bias"):
            _stem_bias_sum(upstream)

    def test_only_contrast_run_may_open_new_identity(self):
        import native_stage0_formal_worker as worker
        import prepare_native_stage0_gate as gate
        from ai_painter.complete_world import native_stage0_formal_device as device
        from ai_painter.complete_world import terrain_ecology_native_recomputed_stage_v1 as family
        self.assertEqual(c.registered_model(c.CONTRAST_RUN), family.CONTRAST_CAPABILITY)
        self.assertIn(c.CONTRAST_RUN, device.CORE_RUNS)
        self.assertIn(c.CONTRAST_RUN, gate.GUIDE_RUNS)
        self.assertIn(c.CONTRAST_RUN, worker.GUIDE_SOURCES)
        self.assertEqual(worker.CANDIDATE_POLICIES[c.CONTRAST_RUN].name,
                         "ai-painter-native-stage0-formal-training-v17.json")
        old = worker.HEARTBEAT_SOURCE
        self.assertEqual(c.registered_model(old), family.CAPABILITY)
        prior = dict(nativeCapability=family.CAPABILITY, stage=0, seed=20260929,
                     checkpointLoads=0, optimizerSteps=0)
        for run, capability in [(c.CONTRAST_RUN, family.CAPABILITY), (old, family.CONTRAST_CAPABILITY)]:
            with self.assertRaisesRegex(ValueError, 'wrong_stage0_model_binding'):
                gate.fresh_networks([], prior, policy=dict(runId=run, model=capability))


class HeartbeatSharingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.hb = c.TrainingHeartbeat(self.root, self.root, time.time()+10)
        self.dst = self.root / "heartbeat.json"

    def defer(self):
        self.hb.update(b"original", 0)
        with self.dst.open("rb") as reader:
            self.hb.update(b"staged", 0)
            self.assertEqual(reader.read(), b"original")
        self.assertIsNotNone(self.hb.pending)
        return self.hb.pending[0]

    def test_actual_windows_lock_defers_one_snapshot_without_regenerating(self):
        temp = self.defer()
        identity = temp.stat().st_ino
        stamp = self.hb.pending[2]
        with self.dst.open("rb"):
            self.hb.update(b"ignored", 0)
            self.assertEqual([temp], list(self.root.glob("*.pending")))
            self.assertEqual(temp.read_bytes(), b"staged")
        self.hb.update(b"new", 0)
        self.assertIsNone(self.hb.pending)
        self.assertEqual(self.dst.stat().st_ino, identity)
        self.assertEqual(self.dst.read_bytes(), b"staged")
        self.assertEqual(self.hb.expiry, stamp + 120)
        self.hb.update(b"finished", 0, final=True)
        self.assertEqual(self.dst.read_bytes(), b"finished")

    def test_original_deadline_and_freshness_cannot_be_extended(self):
        temp = self.defer()
        with patch.object(time, "monotonic", return_value=self.hb.expiry):
            with self.assertRaisesRegex(ValueError, "freshness"):
                self.hb.update(b"new", 0)
        self.hb.deadline = time.time()-1
        with self.assertRaisesRegex(ValueError, "deadline"):
            self.hb.update(b"new", 0)
        self.assertEqual(temp.read_bytes(), b"staged")
        self.assertEqual(self.dst.read_bytes(), b"original")

    def test_changed_staging_or_destination_cannot_be_replaced(self):
        temp = self.defer()
        temp.write_bytes(b"forged")
        with self.assertRaisesRegex(ValueError, "staged heartbeat changed"):
            self.hb.update(b"new", 0)
        self.dst.write_bytes(b"foreign")
        with self.assertRaisesRegex(ValueError, "published heartbeat changed"):
            self.hb.update(b"new", 0)
        self.assertEqual(self.dst.read_bytes(), b"foreign")

    def test_first_publication_must_succeed(self):
        with patch.object(os, "rename", side_effect=PermissionError("first")), self.assertRaises(PermissionError):
            self.hb.update(b"initial", 0)
        self.assertIsNone(self.hb.pending)
        self.assertFalse(self.dst.exists())

    def test_generic_access_denial_without_confirmed_sharing_is_fatal(self):
        self.hb.update(b"initial", 0)
        denied = PermissionError(13, "access denied", str(self.dst), 5)
        with patch.object(os, "replace", side_effect=denied) as replace, self.assertRaises(PermissionError):
            self.hb.update(b"new", 0)
        self.assertLessEqual(replace.call_count, 5)
        self.assertIsNone(self.hb.pending)

    def test_final_callback_does_not_skip_an_unresolved_write(self):
        temp = self.defer()
        with self.dst.open("rb"), self.assertRaises(PermissionError):
            self.hb.update(b"end", 0, final=True)
        self.assertEqual(temp.read_bytes(), b"staged")
        self.assertEqual(self.dst.read_bytes(), b"original")

    def test_final_callback_flushes_original_bytes_before_final_snapshot(self):
        self.defer()
        real = os.replace
        writes = []
        def observe(src, dst):
            writes.append(src.read_bytes())
            real(src, dst)
        with patch.object(os, "replace", observe):
            self.hb.update(b"end", 0, final=True)
        self.assertEqual(writes, [b"staged", b"end"])

    def test_native_guard_keeps_sampling_during_sharing_and_flushes_before_seal(self):
        from types import SimpleNamespace
        from datetime import datetime, timezone
        from ai_painter.complete_world import native_stage0_formal_device as driver
        import torch
        self.assertFalse(torch.cuda.is_initialized())
        end = datetime.fromtimestamp(time.time()+30, timezone.utc).isoformat()
        ticket = dict(segmentDeadlineUtc=end, runDeadlineUtc=end, ownerRunnerPid=os.getpid(),
                      phase="train", segment=17, startPair=384)
        active = self.root / "fixture-owner.json"
        active.write_bytes(c.encoded({"runnerPid": os.getpid()}))
        checks = []
        def sample(*args):
            checks.append(args)
            return dict(usedMiB=2500, freeMiB=5500, totalMiB=8000, temperatureC=50)
        with patch.object(c, "RUN_ID", driver.SHARED_HEARTBEAT), patch.object(c, "ACTIVE", active), \
                patch.object(c, "owned_card_stream", SimpleNamespace(check=sample), create=True), \
                patch.object(driver.psutil, "virtual_memory", return_value=SimpleNamespace(available=16*2**30)), \
                patch.object(driver.shutil, "disk_usage", return_value=SimpleNamespace(free=4*2**30)):
            guard = driver.Guard(self.root, self.root, ticket, lambda: dict(peakJobBytes=100))
            guard.check("entry")
            with self.dst.open("rb"):
                guard.completed["D"] += 1
                guard.last_heartbeat = 0
                guard.check("D_applied")
                self.assertIsNotNone(guard.heartbeat.pending)
                self.assertEqual(c.read(self.dst)["completedInMemory"]["D"], 384)
                guard.check()
            guard.completed["G"] += 1
            guard.check("segment_complete")
            self.assertEqual(len(checks), 4)
            self.assertIsNone(guard.heartbeat.pending)
            self.assertEqual(c.read(self.dst)["completedInMemory"], {"D": 385, "G": 385})
            self.assertFalse(torch.cuda.is_initialized())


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

class FormalHandoffTests(unittest.TestCase):
    def test_denied_subtree_does_not_become_zero_capacity_used(self):
        def denied(root, onerror):
            onerror(PermissionError("cannot account for retained files"))
        with patch.object(c.os, "walk", side_effect=denied):
            with self.assertRaises(PermissionError):
                c.usage(Path("parent"))

    def test_file_and_reserve_must_fit_before_write(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            target = root/"recovery.pt"
            target.write_bytes(b"prior")
            free = 2048*c.MIB + 3 + 1
            with patch.object(c, "RUN", root), patch.object(c.shutil, "disk_usage") as disk:
                disk.return_value.free = free-1
                with self.assertRaisesRegex(ValueError, "volume floor"):
                    c._stage(target, b"new", root, 1)
                self.assertEqual(list(root.iterdir()), [target])
                disk.return_value.free = free
                staged = c._stage(target, b"new", root, 1)
                self.assertEqual(staged.read_bytes(), b"new")
                self.assertEqual(target.read_bytes(), b"prior")

    def test_worker_timings_include_device_fence_and_are_disjoint(self):
        from ai_painter.complete_world import native_stage0_formal_device as worker
        with patch.object(worker.torch.cuda, "is_initialized", return_value=True), \
                patch.object(worker.torch.cuda, "synchronize") as fence, \
                patch.object(worker.time, "monotonic_ns", side_effect=[2, 6, 14, 15]):
            clock = worker._SegmentTiming()
            clock.mark("load")
            clock.mark("updates")
            self.assertEqual(clock.report()["intervals"], {"load": 4, "updates": 8})
            self.assertEqual(clock.report()["totalNs"], 12)
            self.assertEqual(fence.call_count, 2)
            with self.assertRaisesRegex(ValueError, "segment clock"):
                clock.mark("updates")


class V30ContinuationTests(unittest.TestCase):
    def setUp(self):
        from datetime import datetime, timezone
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.run = self.base / "continuations" / c.V30_RECOVERY_ID
        self.root = self.run / "segments/16"
        self.root.mkdir(parents=True)
        self.prior = self.base / "continuations/owner-1683/segments/15"
        self.prior.mkdir(parents=True)
        self.proof = self.base / "evidence"
        self.proof.mkdir()
        self.stamp = lambda sec: datetime.fromtimestamp(sec, timezone.utc).isoformat()
        scope = patch.multiple(c, ROOT=self.base, RUN=self.run, RUN_ID=c.WORKER_ENTRY_RUN, ACTIVE=self.base/"active.json",
                               CONTINUATION_BASE=self.base, V30_EVIDENCE=self.proof, V30_STORAGE=None,
                               CONTINUATION={"executionId": c.V30_RECOVERY_ID, "sealedSegments": 15})
        scope.start()
        self.addCleanup(scope.stop)
        self.permit = self.put(self.proof/"formal-dispatch.json", {})
        self.ledger = self.put(self.proof/"resource-ledger-v1.json", {})
        self.put(self.run/"opening.json", {"continuation": self.permit, "resourceLedger": self.ledger,
                                          "startedAtUtc": self.stamp(0), "runDeadlineUtc": self.stamp(64800)})
        self.put(c.ACTIVE, {"runnerPid": 11, "executableSha256": c.binding_external_python()})
        self.previous = self.seal(self.prior, 15)
        self.ticket = self.issue(16)

    def put(self, path, data):
        path.write_bytes(c.encoded(data))
        return c.binding(path)

    def seal(self, folder, n):
        checkpoint = self.put(folder/"recovery.pt", {"pairs": n*24})
        counts = {"generator": n*24, "discriminator": n*24}
        result = self.put(folder/"result.json", {"counts": counts, "checkpoint": checkpoint, "workerPid": 15})
        owned = self.put(folder/"ownership.json", {"ok": True, "receipt": {"ownerClosed": True,
                         "cleanupConfirmed": True, "guardReleaseConfirmed": True, "liveOwnerCleanupConfirmed": True,
                         "guard": {"identity": "sealed"}, "proof": {"rootPid": 15, "assignedBeforeResume": True,
                         "killOnJobClose": True, "exitCode": 0, "activeProcessesAfterCleanup": 0}}})
        receipt = self.put(folder/"seal.json", {"segment": n, "mode": "train", "runId": c.WORKER_ENTRY_RUN,
                           "endPair": n*24, "checkpoint": checkpoint, "result": result, "ownership": owned,
                           "guardIdentity": "sealed", "workerPid": 15, "stateDigest": {"networks": "parent"}})
        return {"receipt": receipt, "checkpoint": checkpoint}

    def issue(self, n, final=False):
        start = n*24 if final else (n-1)*24
        return {"runId": c.WORKER_ENTRY_RUN, "segment": n, "startPair": start, "endPair": 24*n,
                "policySha256": "source", "ownerRunnerPid": 11, "phase": "verify_final" if final else "train",
                "previous": self.previous, "issuedAtUtc": self.stamp(1), "segmentDeadlineUtc": self.stamp(121 if final else 841),
                "runDeadlineUtc": self.stamp(64800), "recovery": {"permit": self.permit, "resourceLedger": self.ledger,
                "balance": {"attemptId": c.V30_ATTEMPTS[0], "storage": {"recoveryBytes": 3072*c.MIB},
                "execution": {"remainingD": 1152-start, "remainingG": 1152-start, "usableMs": 64799000}}}}

    def test_segment_16_authenticates_15_and_ignores_legacy_deadline(self):
        self.assertEqual(c.segment_folder(self.run, 1), self.base/"segments/01")
        self.assertEqual(c.segment_folder(self.run, 2), self.prior.parent/"02")
        self.assertEqual(c.segment_folder(self.run, 15), self.prior)
        self.assertEqual(c.segment_folder(self.run, 16), self.root)
        def check():
            self.put(self.root/"ticket.json", self.ticket)
            return c.verify_ticket(self.run, 16, cpu=False, policy_sha="source", current_time=2)
        self.assertEqual(check(), self.ticket)
        for key, value in (("startPair", 24), ("endPair", 1153), ("runDeadlineUtc", self.stamp(64801)),
                           ("segmentDeadlineUtc", self.stamp(842))):
            with patch.dict(self.ticket, {key: value}), self.assertRaises(ValueError):
                check()
        with patch.dict(self.ticket["recovery"]["balance"]["execution"], remainingG=793), self.assertRaises(ValueError):
            check()
        self.put(self.prior/"recovery.pt", {})
        with self.assertRaisesRegex(ValueError, "immutable reference"):
            check()

    def test_new_storage_only_for_the_verified_continuation(self):
        with self.assertRaises(ValueError):
            c.room(self.run, 1)
        c.verify_v30_allocation(self.ticket)
        c.room(self.run, 129*c.MIB, 64*c.MIB)
        with self.assertRaises(ValueError):
            c.room(self.run, 3072*c.MIB)
        with self.assertRaises(ValueError):
            c.room(self.prior, 129*c.MIB)
        budget = self.ticket["recovery"]["balance"]["storage"]
        budget["recoveryBytes"] = 7168*c.MIB
        c.verify_v30_allocation(self.ticket)
        c.room(self.run, 3072*c.MIB)
        budget["recoveryBytes"] += 1
        with self.assertRaises(ValueError):
            c.verify_v30_allocation(self.ticket)

    def test_partial_update_survives_interruption_without_claiming_a_full_pair(self):
        c.verify_v30_allocation(self.ticket)
        journal = c.UpdateJournal(self.run, self.root, self.ticket)
        journal.record("intent", "D", {"D": 360, "G": 360})
        journal.record("confirmed", "D", {"D": 361, "G": 360})
        journal.record("intent", "G", {"D": 361, "G": 360})
        with self.assertRaises(ValueError):
            journal.record("confirmed", "D", {"D": 362, "G": 360})
        with self.assertRaises(ValueError):
            c.UpdateJournal(self.run, self.root, self.ticket)
        rows = [json.loads(line) for line in journal.path.read_bytes().splitlines()]
        self.assertEqual([r["pair"] for r in rows], [361]*3)
        self.assertEqual(rows[-1]["completedInMemory"], {"D": 361, "G": 360})
        self.assertEqual([r["event"] for r in rows], ["intent", "confirmed", "intent"])
        self.assertEqual(c.update_event(1128, 95)["completedInMemory"], {"D": 1152, "G": 1152})
        for start, index in ((1128, 96), (1152, 0), (336, 0)):
            with self.assertRaises(ValueError):
                c.update_event(start, index)

    def test_final_only_after_verified_1152_and_never_extra_updates(self):
        folder = self.run / "segments/48"
        folder.mkdir()
        self.previous = self.seal(folder, 48)
        ticket = self.issue(48, final=True)
        self.put(folder/"final-readback-ticket.json", ticket)
        self.assertEqual(c.final_ticket(48, "source", 2), ticket)
        for key, value in (("startPair", 1153), ("segmentDeadlineUtc", self.stamp(122))):
            with patch.dict(ticket, {key: value}), self.assertRaises(ValueError):
                self.put(folder/"final-readback-ticket.json", ticket)
                c.final_ticket(48, "source", 2)
        with self.assertRaises(ValueError):
            c.verify_v30_allocation(self.issue(48))

    def test_observation_recovery_requires_the_closed_writer_and_both_original_ledgers(self):
        c.verify_v30_allocation(self.ticket)
        initial, replacement = c.V30_ATTEMPTS[:2]
        folder = self.root
        updates = [dict(c.update_event(360, i), attemptId=initial, workerPid=15, segment=16) for i in range(96)]
        rows = [{"pair": i} for i in range(361, 385)]
        for name, lines in (("updates.jsonl", updates), ("pairs.jsonl", rows)):
            (folder/name).write_bytes(b"".join(c.encoded(row)+b"\n" for row in lines))
        checkpoint = self.put(folder/"recovery.pt", {"pairs": 384})
        restore = self.put(folder/"restore-proof.json", dict(self.previous, workerPid=15, stateDigest={"networks": "parent"},
                                                            counts={"generator": 360, "discriminator": 360}))
        self.put(folder/"ownership.json", {"ok": False, "receipt": {"ownerClosed": True, "guardReleaseConfirmed": True,
                 "liveOwnerCleanupConfirmed": True, "cleanupConfirmed": True, "proof": {"activeProcessesAfterCleanup": 0,
                 "rootPid": 15, "assignedBeforeResume": True, "killOnJobClose": True, "exitCode": 1}}})
        sample = {"schema": "native-stage0-training-complete-v1", "attemptId": initial, "workerPid": 15,
                  "ticket": self.put(folder/"ticket.json", self.ticket), "counts": {"generator": 384, "discriminator": 384},
                  "forwardCounts": {"G": 48, "D": 72}, "stateDigest": {"networks": "example"},
                  "checkpointVerification": {"stateDigest": {"networks": "example"}, "checkpoint": checkpoint},
                  "checkpoint": checkpoint, "trainingRows": rows, "restoreProof": restore,
                  "pairLedger": c.binding(folder/"pairs.jsonl"), "updateLedger": c.binding(folder/"updates.jsonl")}
        self.put(folder/"training-complete.json", sample)
        prepared = dict(sample, schema="native-stage0-training-prepared-v1")
        del prepared["checkpointVerification"]
        self.put(folder/"training-prepared.json", prepared)
        archive = self.run / "failures" / initial / "segments/16"
        archive.parent.mkdir(parents=True)
        folder.rename(archive)
        folder.mkdir()
        (self.run/"replacements").mkdir()
        receipt = self.ticket["recovery"]
        receipt["balance"]["attemptId"] = replacement
        for name, value in (("training-complete.json", sample), ("training-prepared.json", prepared)):
            receipt["observationOnly"] = c.binding(archive/name)
            receipt["replacement"] = self.put(self.run/"replacements"/(replacement+".json"), {"body": {
                "domain": "WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1689/replacement",
                "attemptId": replacement, "permit": self.permit, "resourceLedger": self.ledger, "previous": self.previous,
                "segment": 16, "observationOnly": receipt["observationOnly"]}})
            c.verify_v30_allocation(self.ticket)
            self.assertEqual(c.completed_training(self.run, folder, self.ticket)[0], value)
            with patch.dict(receipt, observationOnly=None), self.assertRaises(ValueError):
                c.verify_v30_allocation(self.ticket)
        with self.assertRaises(ValueError):
            c.UpdateJournal(self.run, folder, self.ticket)
        for file in ("ownership.json", "updates.jsonl", "pairs.jsonl", "recovery.pt", "restore-proof.json"):
            path = archive/file
            original = path.read_bytes()
            if file == "ownership.json":
                data = json.loads(original)
                data["receipt"]["proof"]["activeProcessesAfterCleanup"] = 1
                self.put(path, data)
            else:
                path.write_bytes(original + b" ")
            with self.assertRaises(ValueError):
                c.completed_training(self.run, folder, self.ticket)
            path.write_bytes(original)


class V30NumericTests(unittest.TestCase):
    def test_numeric_migration_requires_an_independent_equal_reload_and_exact_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.multiple(c, ROOT=root, NUMERIC_ROOT=root):
                def save(name, value):
                    path = root/name
                    path.parent.mkdir(exist_ok=True, parents=True)
                    path.write_bytes(c.encoded(value))
                    return c.binding(path)
                prior = {"seal":35}
                state = {"networks":"original", "adamw":"moments", "cudaRng":"cuda"}
                seal = {"checkpoint":{"original":840}, "stateDigest":state}
                checkpoint = save("migrate/recovery.pt", {"payload":"migrated"})
                source = {"runId":c.WORKER_ENTRY_RUN, "phase":"migrate", "pid":1,
                          "ticket":save("migrate/ticket.json", {"number":1}), "counts":{"generator":840,"discriminator":840},
                          "original":seal["checkpoint"], "stateDigest":state, "beforeStates":state, "historySha256":"cursor",
                          "optimizerUpdates":0, "checkpoint":checkpoint, "revision":c.NUMERIC_REVISION}
                migration = save("migrate/result.json", source)
                replay = dict(source, phase="reload", pid=2, migration=migration, ticket=save("reload/ticket.json", {"number":2}))
                move = {"result":migration, "reload":save("reload/result.json", replay), "checkpoint":checkpoint,
                        "previous":prior, "original":seal["checkpoint"], "revision":c.NUMERIC_REVISION, "stateDigest":state}
                permit = {"migration":save("migration.json", {"envelope":1})}
                with patch.object(c, "signed_numeric", return_value=move):
                    self.assertEqual(c.numeric_migration(permit, prior, seal), move)
                    for key, wrong in (("pid",1), ("stateDigest",dict(state, cudaRng="drift")), ("historySha256","reset"),
                                       ("checkpoint",seal["checkpoint"]), ("optimizerUpdates",1)):
                        move["reload"] = save("reload/result.json", {**replay, key:wrong})
                        with self.assertRaises(ValueError):
                            c.numeric_migration(permit, prior, seal)
                    move["reload"] = save("reload/result.json", replay)
                    save("migrate/recovery.pt", {"payload":"changed"})
                    with self.assertRaisesRegex(ValueError, "immutable reference"):
                        c.numeric_migration(permit, prior, seal)

    def test_numeric_ticket_has_its_own_840_parent_and_312_remaining(self):
        from datetime import datetime, timezone
        stamp = lambda sec: datetime.fromtimestamp(sec, timezone.utc).isoformat()
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            run = base/"continuations"/c.NUMERIC_ID
            run.mkdir(parents=True)
            permit = {"executionId":c.NUMERIC_ID, "sealedSegments":35}
            with patch.multiple(c, ROOT=base, RUN=run, CONTINUATION_BASE=base, CONTINUATION=permit, V30_STORAGE=None,
                                RUN_ID=c.WORKER_ENTRY_RUN, NUMERIC_ROOT=base):
                for name in ("formal-dispatch.json", "resource-ledger-v1.json"):
                    (base/name).write_bytes(b"{}")
                recovery = {"permit":c.binding(base/"formal-dispatch.json"), "resourceLedger":c.binding(base/"resource-ledger-v1.json"),
                            "balance":{"storage":{"recoveryBytes":3072*c.MIB}, "attemptId":"owner-1699-0",
                                       "execution":{"remainingD":312, "remainingG":312, "usableMs":28799000}}}
                opening = {"continuation":recovery["permit"], "resourceLedger":recovery["resourceLedger"],
                           "startedAtUtc":stamp(0), "runDeadlineUtc":stamp(28800)}
                (run/"opening.json").write_bytes(c.encoded(opening))
                ticket = {"segment":36,"startPair":840,"issuedAtUtc":stamp(1),"runDeadlineUtc":stamp(28800),"recovery":recovery}
                self.assertEqual(c.segment_folder(run, 15), base/"continuations/owner-1683/segments/15")
                self.assertEqual(c.segment_folder(run, 35), base/"continuations/owner-1689/segments/35")
                self.assertEqual(c.segment_folder(run, 36), run/"segments/36")
                c.verify_v30_allocation(ticket)
                for key, wrong in (("segment",35), ("startPair",844), ("runDeadlineUtc",stamp(64800))):
                    with patch.dict(ticket, {key:wrong}), self.assertRaises(ValueError):
                        c.verify_v30_allocation(ticket)
                with patch.dict(recovery["balance"], attemptId="owner-1689-1"), self.assertRaises(ValueError):
                    c.verify_v30_allocation(ticket)

    def test_numeric_qualification_has_a_distinct_root_only_with_the_bound_token(self):
        import native_stage0_formal_worker as worker
        root = Path("formal")/c.WORKER_ENTRY_RUN
        for token, marker, suffix in (((), "x", "-qualification"),
                                      (("id","ticket"), "", "-qualification-independent"),
                                      (("id","ticket"), "x", "-qualification-independent-1699")):
            with patch.dict(os.environ, AI_PAINTER_V30_QUALIFICATION_1699=marker), \
                 patch.object(worker, "qualification_token", token):
                self.assertEqual(worker.qualification_root(root), root.with_name(root.name+suffix))

    def test_replay_accepts_only_its_exact_signed_ticket_and_frozen_parent(self):
        from datetime import datetime, timezone
        from copy import deepcopy
        stamp = lambda sec: datetime.fromtimestamp(sec, timezone.utc).isoformat()
        now = time.time()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            prior = root/"prior"
            folder = prior/"segments/36"
            folder.mkdir(parents=True)
            policy = root/"base.json"
            ledger = root/"ledger.json"
            contract = root/"contract.json"
            for path in (policy, ledger, root/"owner.json", folder/"pair-failure.json", folder/"failed-pre-pair.pt"):
                path.write_bytes(b"{}")
            with patch.multiple(c, ROOT=root, NUMERIC_ROOT=root, NUMERIC_PRIOR=prior):
                original_binding = c.binding
                def binding(path):
                    item = original_binding(path)
                    if path == policy:
                        item["sha256"] = "a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d"
                    if path.name == "pair-failure.json":
                        item["sha256"] = "8cbbdecf06ec03ec4911009c365eab840047b05e7ca8825f294b4f43fb5a9341"
                    return item
                failure = binding(folder/"failed-pre-pair.pt")
                ledger.write_bytes(c.encoded({"window":{"origin":stamp(now-3600), "hardEnd":stamp(now+3600)}}))
                contract.write_bytes(c.encoded({"ledger":binding(ledger), "authority":binding(root/"owner.json"),
                                                "phases":{"replay-old":180}}))
                (folder/"pair-failure.json").write_bytes(c.encoded({"prePairState":failure}))
                body = dict(phase="replay-old", runId=c.WORKER_ENTRY_RUN, revision=c.NUMERIC_REVISION,
                            domain="WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1699/isolated", contract=binding(contract),
                            policy=binding(policy), owner=binding(root/"owner.json"), resourceLedger=binding(ledger),
                            issuedAtUtc=stamp(now-10), deadlineUtc=stamp(now+100), previous={"seal":35},
                            checkpoint={"state":840}, failure=failure, programs=[])
                with patch.object(c, "signed_numeric", return_value=body) as signed, \
                     patch.object(c, "NUMERIC_CONTRACT", contract), patch.object(c, "numeric_budget"), \
                     patch.object(c, "binding", side_effect=binding), patch.object(c, "numeric_programs"), \
                     patch.object(c, "numeric_anchor", return_value=(deepcopy(body["previous"]), {"checkpoint":deepcopy(body["checkpoint"])})):
                    self.assertEqual(c.numeric_ticket("replay-old", "digest", policy), body)
                    signed.assert_called_once_with(root/"replay-old/ticket.json", "digest")
                    for key, bad in (("revision","wrong"), ("phase","replay-fixed"), ("previous",{}), ("checkpoint",failure),
                                     ("deadlineUtc",stamp(now+850)), ("failure",{})):
                        with patch.dict(body, {key:bad}), self.assertRaises(ValueError):
                            c.numeric_ticket("replay-old", "digest", policy)


if __name__=="__main__":unittest.main()
