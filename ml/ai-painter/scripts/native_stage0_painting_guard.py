"""Local Windows CPU-only, one-process job for a signed V30 observation."""
import ctypes as C
import hashlib
import json
import os
from pathlib import Path
import runpy
import sys
import time
import threading
from ctypes import wintypes as W

U = C.c_size_t
Q = C.c_longlong
K = C.WinDLL("kernel32", use_last_error=True)


class Basic(C.Structure):
    _fields_ = [("process_time", Q), ("job_time", Q), ("flags", W.DWORD),
                ("low", U), ("high", U), ("active", W.DWORD),
                ("affinity", U), ("priority", W.DWORD), ("class_id", W.DWORD)]


class Extended(C.Structure):
    _fields_ = [("basic", Basic), ("io", C.c_ulonglong * 6),
                ("process_memory", U), ("job_memory", U),
                ("process_peak", U), ("job_peak", U)]


def check(condition):
    if not condition:
        raise RuntimeError("diagnostic containment or binding failed")


def win(name, returns, signature, *args):
    call = getattr(K, name)
    call.restype = returns
    call.argtypes = signature
    result = call(*args)
    if not result:
        raise C.WinError(C.get_last_error())
    return result


def contain():
    # Never use the training owner's global mutex or its Job.
    job = win("CreateJobObjectW", W.HANDLE, [W.LPVOID, W.LPCWSTR], None, None)
    process = W.HANDLE(-1)
    process_mask, system_mask = U(), U()
    win("GetProcessAffinityMask", W.BOOL, [W.HANDLE,C.POINTER(U),C.POINTER(U)],
        process, C.byref(process_mask), C.byref(system_mask))
    limit = Extended()
    # KILL_ON_JOB_CLOSE | JOB_MEMORY | PRIORITY_CLASS | AFFINITY | ACTIVE_PROCESS | PROCESS_TIME
    limit.basic.flags = 0x2000 | 0x200 | 0x20 | 0x10 | 8 | 2
    limit.basic.active = 1
    limit.basic.priority = 0x40
    limit.basic.affinity = 1 << (process_mask.value.bit_length()-1)
    limit.basic.process_time = 60 * 10_000_000
    limit.job_memory = 1600 * 1024**2
    sig = [W.HANDLE, W.INT, W.LPVOID, W.DWORD]
    win("SetInformationJobObject", W.BOOL, sig, job, 9, C.byref(limit), C.sizeof(limit))
    win("AssignProcessToJobObject", W.BOOL, [W.HANDLE, W.HANDLE], job, process)

    # Commit charge and resident RAM are distinct on Windows. Enforce both.
    cap = 768 * 1024**2
    win("SetProcessWorkingSetSizeEx", W.BOOL, [W.HANDLE, U, U, W.DWORD],
        process, 8*1024**2, cap, 4 | 2)
    low, high, flags = U(), U(), W.DWORD()
    win("GetProcessWorkingSetSizeEx", W.BOOL,
        [W.HANDLE, C.POINTER(U), C.POINTER(U), C.POINTER(W.DWORD)],
        process, C.byref(low), C.byref(high), C.byref(flags))
    check(high.value == cap and flags.value & 4)
    memory = (C.c_ulonglong * 8)()
    memory[0] = C.sizeof(memory)
    win("GlobalMemoryStatusEx", W.BOOL, [W.LPVOID], memory)
    reserve = int(os.environ["V30_LOAD_RESERVE"])
    check(reserve >= 0 and memory[4] > 2*1024**3 and memory[2] >= 13*1024**3 + cap + reserve)

    class Counters(C.Structure):
        _fields_ = [("size", W.DWORD), ("faults", W.DWORD), ("peak", U),
                    ("current", U), ("tail", U*6)]

    def observe():
        current = Extended()
        win("QueryInformationJobObject", W.BOOL, sig+[W.LPVOID], job, 9,
            C.byref(current), C.sizeof(current), None)
        win("GetProcessAffinityMask", W.BOOL, [W.HANDLE,C.POINTER(U),C.POINTER(U)],
            process, C.byref(process_mask), C.byref(system_mask))
        check(process_mask.value == limit.basic.affinity)
        check(win("GetPriorityClass", W.DWORD, [W.HANDLE], process) == 0x40)
        check(current.job_memory == limit.job_memory and current.basic.active == 1)
        counters = Counters()
        counters.size = C.sizeof(counters)
        win("K32GetProcessMemoryInfo", W.BOOL, [W.HANDLE, W.LPVOID, W.DWORD],
            process, C.byref(counters), counters.size)
        return dict(pid=os.getpid(), workingSetCap=cap, workingSetPeak=counters.peak,
                    freeCommitBeforeLoad=memory[4], committedPeak=current.job_peak, cpuSeconds=time.process_time(),
                    priority="idle", affinity=process_mask.value, processCap=1, limit=current.job_memory)
    observe()
    return observe


def main():
    check(sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode)
    check(len(sys.argv) == 1 and os.environ["CUDA_VISIBLE_DEVICES"] == "")
    check(os.environ["V30_NUMERIC_REVISION"] == "v30-numeric-r4")
    # Job CPU time is distinct from elapsed time. Keep an independent elapsed
    # bound and stop an orphan even after an abrupt observer process exit.
    parent = win("OpenProcess", W.HANDLE, [W.DWORD, W.BOOL, W.DWORD],
                 0x00100000, False, int(os.environ["V30_PARENT_PID"]))
    observe = contain()

    def watchdog():
        wait = K.WaitForSingleObject
        wait.restype = W.DWORD
        wait.argtypes = [W.HANDLE, W.DWORD]
        deadline = time.monotonic() + 89
        while wait(parent, 250) == 258 and time.monotonic() < deadline and time.process_time() < 59.5:
            pass
        os._exit(91)

    threading.Thread(target=watchdog, daemon=True).start()
    worker = Path(__file__).with_name("native_stage0_map164_diagnostic.py").resolve()
    check(hashlib.sha256(worker.read_bytes()).hexdigest() == os.environ["V30_DIAGNOSTIC_READER"])

    # Use an existing directory. PyTorch calls makedirs(exist_ok=True)
    # while importing the eager execution helpers. Never probe a writable temp.
    import tempfile
    cache = str(Path(".runtime/ai-painter/native-stage0-diagnostics/owner-1699-r4-map164").absolute())
    check(os.path.isdir(cache))
    tempfile.tempdir = cache
    os.environ["TORCHINDUCTOR_CACHE_DIR"] = cache

    def restrict(event, args):
        if event == "os.mkdir" and os.path.abspath(args[0]) == cache and os.path.isdir(cache):
            return
        if event == "open":
            name, _, flags = args
            if isinstance(name, (str, bytes, os.PathLike)):
                key = os.fsdecode(name).replace("\\", "/").lower()
                check(not any(v in key for v in ("/challenge/", "/regression/", "/challenge.json",
                                                   "/regression.json", "/native-stage0-formal-training/")))
                check(not flags & (os.O_CREAT | os.O_TRUNC | os.O_WRONLY | os.O_RDWR | os.O_APPEND))
        elif event in ("os.system", "subprocess.Popen", "socket.connect", "socket.bind",
                       "os.remove", "os.rename", "os.mkdir", "os.rmdir", "os.chmod"):
            raise PermissionError("diagnostic is read-only")

    sys.addaudithook(restrict)
    runpy.run_path(str(worker), run_name="__main__")
    check(not sys.modules["torch"].cuda.is_initialized())
    print("V30_CPU_JOB " + json.dumps(observe()), file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
