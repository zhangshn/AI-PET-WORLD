"""CPU-only contract fixtures. No checkpoint, model, training data or ticket is opened."""
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
import os
import sys
import unittest
from unittest.mock import patch

from ai_painter.complete_world import native_stage0_qualification as q


class Qualification1699Tests(unittest.TestCase):
    def setUp(self):
        c = q.c
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.policy = dict(runId=c.WORKER_ENTRY_RUN, service=dict(interpreter={"sha256": "py"}, realRunRoot="base"),
                           sourceOperands={}, sourceRelease={}, trainMembership={}, validationMembership={},
                           programs=[{"path": p} for p in sorted(q._NUMERIC_ADAPTERS)])
        self.binding = {"sha256": "policy"}
        self.root = Path("base-qualification-independent-1699")
        self.ticket = {"phase": "cpu", "attempt": "id", "package": {"sha256": "manifest"}}
        self.pack = dict(schemaVersion=q._NUMERIC_SCHEMA, numericRevision=q._NUMERIC_REVISION,
                         request=dict(scope=q._NUMERIC_SCOPE, candidate=c.WORKER_ENTRY_RUN,
                                      plan="PLAN-02-005", action="independent-qualification"),
                         candidate=c.WORKER_ENTRY_RUN, base=self.binding, interpreter={"sha256": "py"},
                         orderPath=q._NUMERIC_ROOT + "/work-order.json",
                         dependencies=[dict(path=p) for p in (
                             q._PY + "native_stage0_qualification.py", q._PY + "native_stage0_numeric_v30.py",
                             "scripts/lib/native-stage0-qualification.mjs", "scripts/lib/native-stage0-qualification-order.mjs",
                             "scripts/lib/native-stage0-qualification-1699.mjs", "scripts/lib/native-stage0-numeric-v30.mjs")],
                         sourceOperands={}, sourceRelease={}, trainMembership={}, validationMembership={},
                         changes=[dict(before=p, after=dict(p, sha256="new")) for p in self.policy["programs"]])
        self.phase = "cpu"
        self.stack.enter_context(patch.multiple(c, ROOT=Path("."), RUN_ID=c.WORKER_ENTRY_RUN, numeric_qualification=True,
                                                read=lambda _: self.pack, bound=lambda _, path: path,
                                                binding=lambda _: {"sha256": "ticket"},
                                                binding_external_python=lambda: "py", room=lambda *a, **kw: None))
        self.stack.enter_context(patch.dict(os.environ, AI_PAINTER_V30_QUALIFICATION_1699="manifest"))
        module = SimpleNamespace(_active=SimpleNamespace(get=lambda: self.phase))
        self.stack.enter_context(patch.dict(sys.modules, {q.__package__ + ".native_stage0_numeric_v30": module}))
        self.live = self.stack.enter_context(patch.object(q, "check_live"))

    def check(self):
        checked = []
        folder = self.root / (self.ticket["phase"] + "-policy")
        q.verify_package(self.policy, self.binding, self.root, folder, self.ticket, ("id", "ticket"), checked.append)
        return checked

    def test_all_phases_pin_numeric_scope_and_enter_ledger(self):
        for phase in ("cpu", "gpu-first24", "gpu-last24", "pair", "restore"):
            self.phase = self.ticket["phase"] = phase
            validated = self.check()
            self.assertEqual(len(validated), len(self.policy["programs"]) + len(self.pack["dependencies"]) + 4)
            self.assertTrue(all(row.get("sha256") == "new" for row in validated[:len(self.policy["programs"])]))
            self.live.assert_called_with(self.root, self.ticket)

    def test_wrong_revision_path_or_phase_rejects_before_ledger(self):
        for field, value in (("numericRevision", "old"), ("orderPath", "legacy"),
                             ("trainMembership", {"invalid": True}), ("dependencies", []),
                             ("changes", self.pack["changes"] * 2)):
            with self.subTest(field=field), patch.dict(self.pack, {field: value}), self.assertRaises(ValueError):
                self.check()
        with patch.dict(os.environ, AI_PAINTER_V30_QUALIFICATION_1699="wrong"), self.assertRaises(ValueError):
            self.check()
        self.phase = "restore"
        with self.assertRaises(ValueError):
            self.check()
        self.phase = "cpu"
        self.root = Path("base-qualification-independent")
        with self.assertRaises(ValueError):
            self.check()
        self.live.assert_not_called()

    def test_old_ledger_cannot_authorize_current_request(self):
        issue = dict(pack={"package": {"path": q._GOVERNANCE + q._NUMERIC_SCHEMA + ".json"},
                           "request": self.pack["request"]}, scope="old")
        with self.assertRaisesRegex(ValueError, "wrong numeric qualification ledger"):
            q.verify_window({}, issue, None)
