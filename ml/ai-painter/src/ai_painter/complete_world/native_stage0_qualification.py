"""Durable observations for a single owned Stage0 qualification, never a resume authority."""
import os
import json
import sqlite3
import time

from . import native_stage0_formal_contract as c

_NUMERIC_REVISION = "v30-numeric-r4"
_NUMERIC_SCOPE = "WORLD-BASELINE-001/PLAN-02-005/native-stage0-qualification-1699/" + _NUMERIC_REVISION
_NUMERIC_ROOT = ".runtime/ai-painter/machine-keys/native-stage0-qualification-1699-r4"
_NUMERIC_SCHEMA = "ai-painter-native-stage0-qualification-v5"
_GOVERNANCE = "data/ai-painter/system-governance/"
_PY = "ml/ai-painter/src/ai_painter/complete_world/"
_ADAPTERS = {"scripts/lib/native-stage0-formal-service.mjs", "ml/ai-painter/scripts/native_stage0_formal_worker.py"}
_NUMERIC_ADAPTERS = _ADAPTERS | {
    _PY + "native_training_bounded_weight_vjp_v1.py",
    _PY + "native_stage0_formal_contract.py", _PY + "native_stage0_formal_device.py",
    "scripts/lib/ai-painter-owned-worker-v1.mjs", "scripts/lib/ai-painter-owned-worker-native-v1.mjs",
    "scripts/lib/native-stage0-formal-review.mjs",
}


def check_live(root, ticket):
    if "attempt" not in ticket:
        return
    c.need(not (root / "cancel").exists() and time.time() < c.timestamp(ticket["deadlineUtc"]),
           "qualification stopped or expired")
    db = sqlite3.connect((root / "attempt.sqlite").resolve(strict=True).as_uri() + "?mode=ro",
                         uri=True, timeout=2)
    try:
        row = db.execute("SELECT id, state, phase, ticket, issue FROM attempt WHERE slot=1").fetchone()
        dispatch = db.execute("SELECT body FROM events WHERE kind=?", ("launched:" + ticket["phase"],)).fetchone()
        c.need(dispatch and json.loads(dispatch[0])["ticket"]["sha256"] == ticket["ticketDigest"], "dispatch uncommitted")
        c.need(row and row[:4] == (ticket["attempt"], "running", ticket["phase"], ticket["ticketDigest"]),
               "qualification dispatch no longer live")
        issue = json.loads(row[4])
        claim = db.execute("SELECT body FROM events WHERE kind='consumed'").fetchone()
        verify_window(ticket, issue, json.loads(claim[0]) if claim else None)
    finally:
        db.close()


def verify_window(ticket, issue, claim):
    pack = issue["pack"]
    if isinstance(pack["package"], dict) and pack["package"].get("path") == _GOVERNANCE + _NUMERIC_SCHEMA + ".json":
        c.need(issue["scope"] == pack["request"]["scope"] == _NUMERIC_SCOPE
               and issue["candidate"] == pack["request"]["candidate"] == c.WORKER_ENTRY_RUN,
               "wrong numeric qualification ledger")
    window = pack["window"]
    issued = int(c.timestamp(ticket["issuedAtUtc"]) * 1000 + 0.5)
    deadline = int(c.timestamp(ticket["deadlineUtc"]) * 1000 + 0.5)
    claimed = int(c.timestamp(claim["at"]) * 1000 + 0.5) if claim else None
    now = time.time() * 1000
    c.need(claim and issue["id"] == claim["id"] == ticket["attempt"]
           and pack["orderSha256"] == ticket["orderSha256"] == claim["orderSha256"]
           and pack["base"] == ticket["policy"] and pack["package"] == ticket["package"]
           and window["start"] <= issue["issued"] <= claimed <= window["lastStart"] == issue["lastStart"]
           and issue["deadline"] - claimed >= window["requiredMs"] >= 3000000
           and issue["deadline"] == window["deadline"]
           and claimed <= issued <= now < deadline
           and ticket["phase"] in ("cpu", "gpu-first24", "gpu-last24", "pair", "restore")
           and issued < deadline <= issue["deadline"] - 600000
           and deadline - issued <= (300000 if ticket["phase"] == "cpu" else 840000),
           "qualification work-order or deadline mismatch")


def _verify_numeric_route(policy, binding, root, folder, ticket, pack, digest, active):
    # The environment selects a namespace only. The owned command pins the
    # ticket, which binds the package bytes and the signed live ledger entry.
    c.need(c.RUN_ID == policy["runId"] == c.WORKER_ENTRY_RUN and c.numeric_qualification
           and active == ticket["phase"] and digest == ticket["package"]["sha256"]
           and pack["numericRevision"] == _NUMERIC_REVISION
           and pack["request"]["scope"] == _NUMERIC_SCOPE
           and pack["orderPath"] == _NUMERIC_ROOT + "/work-order.json"
           and root == c.ROOT / (policy["service"]["realRunRoot"] + "-qualification-independent-1699-r4")
           and folder == root / (active + "-" + binding["sha256"]),
           "numeric qualification route mismatch")
    deps = [item["path"] for item in pack["dependencies"]]
    c.need(len(deps) == len(set(deps)) and {
        _PY + "native_stage0_qualification.py", _PY + "native_stage0_numeric_v30.py",
        "scripts/lib/native-stage0-qualification.mjs", "scripts/lib/native-stage0-qualification-order.mjs",
        "scripts/lib/native-stage0-qualification-1699.mjs", "scripts/lib/native-stage0-numeric-v30.mjs",
    }.issubset(deps), "missing numeric qualification program")
    for name in ("sourceOperands", "sourceRelease", "trainMembership", "validationMembership"):
        c.need(pack[name] == policy[name], "numeric qualification data mismatch")


def verify_package(policy, binding, root, folder, ticket, token, check_ref):
    c.need(ticket["attempt"] == token[0] and c.binding(folder / "ticket.json")["sha256"] == token[1],
           "qualification command binding")
    digest = os.environ.get("AI_PAINTER_V30_QUALIFICATION_1699")
    schema = _NUMERIC_SCHEMA if digest else "ai-painter-native-stage0-qualification-v3"
    manifest = c.ROOT / (_GOVERNANCE + schema + ".json")
    pack = c.read(c.bound(ticket["package"], manifest))
    if digest:
        from .native_stage0_numeric_v30 import _active
        _verify_numeric_route(policy, binding, root, folder, ticket, pack, digest, _active.get())
    c.need(pack["schemaVersion"] == schema
           and pack["request"]["candidate"] == c.RUN_ID and pack["request"]["plan"] == "PLAN-02-005"
           and pack["request"]["action"] == "independent-qualification", "qualification request")
    c.need(pack["base"] == binding and pack["candidate"] == c.RUN_ID and
           pack["interpreter"] == policy["service"]["interpreter"] and
           pack["interpreter"]["sha256"] == c.binding_external_python(), "qualification provenance")
    changes = {item["before"]["path"]: item for item in pack["changes"]}
    c.need(len(changes) == len(pack["changes"])
           and set(changes) == (_NUMERIC_ADAPTERS if digest else _ADAPTERS), "adapter scope")
    for item in policy["programs"]:
        change = changes.pop(item["path"], None)
        if change:
            c.need(change["before"] == item and change["after"]["path"] == item["path"], "adapter identity")
            item = change["after"]
        check_ref(item)
    c.need(not changes, "unknown adapter")
    for extra in pack["dependencies"]:
        check_ref(extra)
    for name in ("sourceOperands", "sourceRelease", "trainMembership", "validationMembership"):
        check_ref(policy[name])
    ticket["ticketDigest"] = token[1]
    check_live(root, ticket)
    c.room(root, reserve=65*c.MIB+65536)



def verify_prefix(root, ticket, db):
    """Re-hash the exact closed phases and every per-sample proof before either step."""
    if ticket["phase"] != "pair":
        return
    previous = ticket["previousPhase"]
    for phase in ("gpu-last24", "gpu-first24", "cpu"):
        folder = root / (phase + "-" + ticket["policy"]["sha256"])
        row = db.execute("SELECT body FROM events WHERE kind=?", ("accepted:" + phase,)).fetchone()
        c.need(row and json.loads(row[0]) == previous, "unaccepted qualification precursor")
        end = c.read(c.bound(previous, folder / "terminal.json"))
        c.need(end["attempt"] == ticket["attempt"] and end["status"] == "completed" and
               end["package"] == ticket["package"], "qualification precursor mismatch")
        parent = c.read(c.bound(end["ticket"], folder / "ticket.json"))
        c.need(parent["phase"] == phase and parent["attempt"] == ticket["attempt"], "wrong precursor")
        c.bound(end["ownership"], folder / "ownership.json")
        result = c.read(c.bound(end["result"], folder / "result.json"))
        if phase != "cpu":
            c.bound(end["heartbeat"], folder / "heartbeat.json")
            c.need(len(result["samples"]) == 24, "missing precursor samples")
            for sample in result["samples"]:
                c.bound(sample["proof"], folder / f"sample-{int(sample['index'])}.json")
        previous = parent["previousPhase"]
    c.need(previous is None, "unexpected precursor")


def commit_event(root, ticket, kind, receipt):
    db = sqlite3.connect((root / "attempt.sqlite").resolve(strict=True).as_uri() + "?mode=rw",
                         uri=True, timeout=2)
    try:
        db.execute("PRAGMA synchronous=FULL")
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id,state,phase,ticket FROM attempt WHERE slot=1").fetchone()
        c.need(row and row[0] == ticket["attempt"] and row[2:] == ("pair", ticket["ticketDigest"]),
               "step journal mismatch")
        if kind.endswith("intent"):
            c.need(row[1] == "running", "step stopped")
            verify_prefix(root, ticket, db)
        db.execute("INSERT INTO events(kind,utc,body) VALUES(?,?,?)", (kind, c.now(), json.dumps(receipt)))
        db.commit()
    finally:
        db.close()


def paired_steps(trial, guard, folder, ticket, operation, events):
    """Intent survives a dead worker. Only a post-hook can attest a completed step."""
    root = folder.parent
    hooks = []
    first_error = None
    ref = c.binding(folder / "ticket.json")
    pending = None

    def observe(label, kind):
        nonlocal pending
        data = dict(attempt=ticket.get("attempt"), pid=os.getpid(), at=c.now(), ticket=ref,
                    step=label, kind=kind, intent=pending, completed=dict(guard.completed))
        receipt = c.publish(folder / f"{label}-{kind}.json", c.encoded(data), root,
                         reserve=65*c.MIB+65536 if kind == "intent" else 65536)

        if "attempt" in ticket:
            commit_event(root, ticket, label + "-" + kind, receipt)
        return receipt

    def before(label):
        def prepare(*_):
            nonlocal pending
            c.need(pending is None and events == ([] if label == "D" else ["D"]), "qualification step order")
            guard.check("before_" + label)
            check_live(root, ticket)
            pending = observe(label, "intent")
            check_live(root, ticket)
        return prepare

    def after(label):
        def record(*_):
            nonlocal pending
            c.need(pending is not None and events == ([] if label == "D" else ["D"]), "unexpected post-hook")
            events.append(label)
            guard.completed[label] += 1
            observe(label, "confirmed")
            pending = None
            guard.last_heartbeat = 0
            guard.check("after_" + label)
        return record

    guard.charge = True
    try:
        for opt, label in ((trial.do, "D"), (trial.go, "G")):
            hooks.append(opt.register_step_pre_hook(before(label)))
            hooks.append(opt.register_step_post_hook(after(label)))
        row = operation(trial, guard.check)
        c.need(events == ["D", "G"] and pending is None and guard.completed == {"D": 1, "G": 1} and
               trial.counts == {"discriminator": 1, "generator": 1}, "qualification count mismatch")
        return row
    except BaseException as error:
        first_error = error
        raise
    finally:
        guard.charge = False
        cleanup_error = None
        for hook in hooks:
            try:
                hook.remove()
            except BaseException as failure:
                earlier = first_error or cleanup_error
                if earlier is not None:
                    earlier.add_note(f"qualification hook cleanup: {type(failure).__name__}")
                else:
                    cleanup_error = failure
        if first_error is None and cleanup_error is not None:
            raise cleanup_error
