"""Stage0 V31 single-process CPU observer. Adapted from the installed painting guard."""
import ctypes as C
import hashlib
import json
import os
from pathlib import Path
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


def room(physical,commit,cap,reserve):
    return commit > 3*1024**3 and physical >= 13*1024**3 + cap + reserve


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
    limit.basic.affinity = 1 << ((process_mask.value & -process_mask.value).bit_length()-1)
    limit.basic.process_time = 120 * 10_000_000
    limit.job_memory = 3072 * 1024**2
    sig = [W.HANDLE, W.INT, W.LPVOID, W.DWORD]
    win("SetInformationJobObject", W.BOOL, sig, job, 9, C.byref(limit), C.sizeof(limit))
    win("AssignProcessToJobObject", W.BOOL, [W.HANDLE, W.HANDLE], job, process)

    # Commit charge and resident RAM are distinct on Windows. Enforce both.
    cap = 896 * 1024**2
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
    reserve = int(os.environ["V31_LOAD_RESERVE"])
    check(reserve >= 0)
    # Resource drift after the controller sampled the host. No tensor load while waiting.
    for tick in range(5):
        if room(memory[2],memory[4],cap,reserve):
            break
        if tick == 4:
            print(json.dumps(dict(guard="observation memory",available=memory[2],freeCommit=memory[4],
                                  required=13*1024**3 + cap + reserve,cap=cap)),file=sys.stderr,flush=True)
            raise SystemExit(76)
        time.sleep(1.0)
        memory[0] = C.sizeof(memory)
        win("GlobalMemoryStatusEx", W.BOOL, [W.LPVOID], memory)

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
    check(len(sys.argv)==3 and sys.flags.isolated and sys.dont_write_bytecode)
    root=Path(__file__).resolve().parents[3]
    check(Path.cwd()==root and os.environ['CUDA_VISIBLE_DEVICES']=='')
    sys.path.insert(0,str(root/'ml/ai-painter/scripts'))
    from native_stage0_joint_worker import read, signed, sha, run, ORDER, V32, bind_inheritance
    path=Path(sys.argv[1])
    check(sha(path.read_bytes())==sys.argv[2])
    t=signed(path)
    check(t['phase']=='observe' and t['pairs']==0 and not t['gpu'] and t['start'] in range(24,1153,24))
    check(t['order']['sha256']==ORDER and t['runner']==os.getppid())
    read(t['order'])
    cfg=json.loads(read(signed(t['order']['path'])['request']['source']))
    folder=Path(cfg['root'])/'observation'/t['id']
    check(folder==path.parent and folder.as_posix()==t['dir'] and t['runId']==cfg['runId'])
    check(t['issued']<=time.time()*1000<t['deadline']<=t['issued']+300000)
    for key in ['parent','program','budget','observer']:
        read(t[key])
    check(Path(t['observer']['path']).resolve()==Path(__file__).resolve())
    budget=signed(t['budget']['path'])
    check(budget['order']==ORDER and budget['reserve']==t['reserve'] and budget['id']==t['id'])
    check(budget['reserve']['cpu']==120 and budget['reserve']['updates']==0)
    program=signed(t['program']['path'])
    for file in program['files']:
        read(file)
    check(program['order']==ORDER and os.environ['V31_LOAD_RESERVE']==str(t['loadReserve']))
    if V32:
        bind_inheritance(t,program,cfg)
        check(t['cores']==t['reserve']['cores']==1 and t['loadReserve']>=4*1024**3)
        check(t['observer'] in program['files'])
        check(t['deadline']<=budget['until'] and budget['capacity']<=cfg['limits']['maximumMiB']*2**20)
        read(t['admission'])
        adm=signed(t['admission']['path'])
        check(adm['program']==t['program'] and adm['order']==ORDER and adm['trainingGranted'] is True)
    with (folder/'claimed').open('xb') as f:
        f.write(str(os.getpid()).encode())
    measure=contain()
    parent=win('OpenProcess', W.HANDLE,[W.DWORD,W.BOOL,W.DWORD],0x00100000,False,t['runner'])
    wait=K.WaitForSingleObject
    wait.argtypes=[W.HANDLE,W.DWORD]
    wait.restype=W.DWORD
    def safety():
        while time.time()*1000<t['deadline']:
            if wait(parent,0) != 258:
                os._exit(74)
            if (Path(cfg['root'])/'cancel').exists():
                os._exit(75)
            mem=(C.c_ulonglong*8)()
            mem[0]=C.sizeof(mem)
            win('GlobalMemoryStatusEx',W.BOOL,[W.LPVOID],mem)
            if mem[2]<13*1024**3:
                os._exit(76)
            time.sleep(.25)
        os._exit(77)
    threading.Thread(target=safety,daemon=True).start()
    sys.path[:0]=[str(root/'ml/ai-painter'/p) for p in ('src','.venv/Lib/site-packages')]
    run(t,folder,cfg,program,measure,None)
    check(not sys.modules['torch'].cuda.is_initialized())
    end=measure()
    check(end['cpuSeconds']<120 and end['committedPeak']<=end['limit'])
    print(json.dumps(end),flush=True)


if __name__=='__main__':
    main()
