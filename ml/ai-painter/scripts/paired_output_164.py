"""Windows token and file gates for the two registered 164 research purposes."""
import ctypes as c
from ctypes import wintypes as w
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import uuid

ROOT = Path(__file__).resolve().parents[3]
TREE = ROOT / ".runtime" / "ai-painter"
STUDIES = TREE / "learning-capacity-experiments"
RUNS = ("independence-164-timing-v1", "independence-164-v9")
PHASES = ("cpu","reload","first","review-first","last","review-last")
LOW = "S-1-16-4096"
ADMIN = "S-1-5-32-544"


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def api(lib, name, result, *args):
    f = getattr(c.WinDLL(lib, use_last_error=True), name)
    f.restype = result
    f.argtypes = args
    return f


def success(v):
    if not v:
        raise c.WinError(c.get_last_error())


def handle(p, access, directory=False, sharing=7):
    create = api("kernel32", "CreateFileW", w.HANDLE, w.LPCWSTR, w.DWORD, w.DWORD,
                 c.c_void_p, w.DWORD, w.DWORD, w.HANDLE)
    return create(str(p), access, sharing, None, 3, 0x00200000 | (0x02000000 if directory else 0), None)


def close(h):
    success(api("kernel32", "CloseHandle", w.BOOL, w.HANDLE)(h))


def token():
    class Row(c.Structure):
        _fields_ = [("sid", c.c_void_p), ("attr", w.DWORD)]

    class Rows(c.Structure):
        _fields_ = [("count", w.DWORD), ("row", Row * 1)]

    ptr = c.c_void_p
    tok = w.HANDLE()
    success(api("advapi32","OpenProcessToken",w.BOOL,w.HANDLE,w.DWORD,ptr)(-1,8,c.byref(tok)))
    get = api("advapi32","GetTokenInformation",w.BOOL,w.HANDLE,w.DWORD,ptr,w.DWORD,ptr)
    def sid(p):
        buf = w.LPWSTR()
        success(api("advapi32","ConvertSidToStringSidW",w.BOOL,ptr,ptr)(p,c.byref(buf)))
        try:
            return buf.value
        finally:
            api("kernel32","LocalFree",ptr,ptr)(buf)

    def read(kind, single=False):
        size = w.DWORD()
        get(tok,kind,None,0,c.byref(size))
        buf = c.create_string_buffer(size.value)
        success(get(tok,kind,buf,size,c.byref(size)))
        if single:
            return sid(Row.from_buffer(buf).sid)
        rows = (Row * w.DWORD.from_buffer(buf).value).from_buffer(buf,Rows.row.offset)
        return {sid(x.sid):x.attr for x in rows}

    try:
        groups = read(2)
        logon, = [s for s in groups if s.startswith("S-1-5-5-")]
        return dict(user=read(1,True),logon=logon,integrity=read(25,True),
                    restricted=sorted(read(11)),adminEnabled=bool(groups.get(ADMIN,0)&4))
    finally:
        close(tok)


def layout(run, nonce):
    require(run in RUNS and str(uuid.UUID(nonce)) == nonce,"unregistered output")
    return STUDIES/run/("_incoming-"+nonce)


def identity(run, phase, nonce):
    require(phase in (*PHASES,"probe"),"invalid phase")
    proof = token()
    require(proof["integrity"] == LOW and proof["restricted"] == sorted([proof["logon"],proof["user"],"S-1-1-0","S-1-5-12","S-1-5-33"])
            and not proof["adminEnabled"],"unrestricted reader")
    root = layout(run,nonce)
    active = json.loads((TREE/"owned-worker-guards"/"active.json").read_bytes())
    require(active.get("pairedReader") is True,"paired Job binding")
    record = json.loads((root.parent/"reservation.json").read_bytes())
    require(record["user"] == proof["user"] and record["logon"] == proof["logon"]
            and record["nonce"] == nonce and record["runId"] == run,"output owner")
    return proof, root/phase


def deny(path, mask):
    h = handle(path, mask, path.is_dir())
    if h != w.HANDLE(-1).value:
        close(h)
        raise PermissionError("forbidden permission granted: "+str(path))
    require(c.get_last_error()==5,"unverified deny: "+str(path)+" "+str(c.get_last_error()))


def probe(run, nonce):
    ident, area = identity(run,"probe",nonce)
    cfg = json.loads((area.parent.parent/"reservation.json").read_bytes())
    lease = ROOT/cfg["grant"]["path"]
    require(hashlib.sha256(lease.read_bytes()).hexdigest()==cfg["grant"]["sha256"], "source receipt")
    files = json.loads(lease.read_bytes())["body"]["files"]
    require(len(files)==1066 and len({row["f"] for row in files})==1066,"source coverage")
    places = {TREE/"owned-worker-guards",TREE/"current-execution-registry",STUDIES,
              area.parent.parent,area.parent,lease.parent,TREE/"machine-keys"/"independence-164-paired-v1"}
    # Request rights on existing handles only. Never write to a source or authority file.
    for item in files:
        p = ROOT/item["f"]
        st = p.lstat()
        require(stat.S_ISREG(st.st_mode) and st.st_nlink==1 and not st.st_file_attributes&1024,"source alias")
        require(st.st_size==item["bytes"] and hashlib.sha256(p.read_bytes()).hexdigest()==item["sha256"],"source digest")
        for right in (2,4,65536,262144,524288):
            deny(p,right)
        places.add(p.parent)
    protected = [TREE/"current-execution-registry"/"current.json", TREE/"owned-worker-guards"/"active.json",
                 lease, area.parent.parent/"reservation.json"]
    for scope in ("meter","policy"):
        protected.append(ROOT/cfg[scope]["path"])
    for p in protected:
        places.add(p.parent)
        for right in (2,4,65536,262144,524288):
            deny(p,right)
    # Test both the registered volume junction and the target parents. Never
    # follow a worker-supplied junction to select an output destination.
    for p in list(places):
        while p.is_relative_to(ROOT):
            places.add(p)
            places.add(p.resolve(strict=True))
            p = p.parent
    for p in places:
        for right in (2,4,64,65536,262144,524288):
            deny(p,right)
    for phase in PHASES:
        round_trip(area.parent/phase)
    print(json.dumps(dict(token=ident,pid=os.getpid(),runId=run,nonce=nonce,protected=len(files),
                          ancestors=len(places),phases=PHASES,roundTrip=True)))


def round_trip(area):
    a = area / ("probe-"+str(uuid.uuid4()))
    b = a.with_suffix(".closed")
    raw = os.urandom(64)
    with a.open("xb") as fp:
        fp.write(raw)
        fp.flush()
        os.fsync(fp.fileno())
    require(a.read_bytes()==raw,"probe read")
    a.rename(b)
    require(b.read_bytes()==raw,"probe rename")
    b.unlink()
    require(not b.exists(),"probe delete")

# Only these names can cross from an untrusted phase into its protected result.
# The controller supplies the purpose, phase and nonce, never a destination.
LEAF = re.compile(r"(?:accepted|result|update-clock|diagnostic-\d+|charge|obs-[A-Za-z0-9-]+|arm|heartbeat|"
                  r"probe|progress|restored|reloaded|started|\d+-[DG]-(?:intent|confirmed))\.json"
                  r"|frame-[A-Za-z0-9-]+\.bin|masks\.npz|research\.pt\.z|step-\d+\.json\.z|card\.csv")


def destination(phase, key):
    require(phase in PHASES, "unknown phase")
    parts = key.split("/")
    if len(parts)==2 and parts[0]=="images":
        require(re.fullmatch(r"(?:ref(?:002|036|038)|reference|[FJ]-(?:zero|\d+)-(?:002|036|038|fit))\.png",parts[1]),"unknown prediction")
        return Path(*parts)
    require(parts[:-1] in ([],["F"],["J"],["F","entrance"],["J","entrance"])
            and LEAF.fullmatch(parts[-1]), "unknown output "+key)
    return Path(phase,*parts)


def fingerprint(rows):
    return hashlib.sha256(json.dumps(sorted(rows),separators=(",",":")).encode()).hexdigest()


def announced(area, phase):
    rows = []
    for p in area.rglob("*"):
        st = p.lstat()
        require(not st.st_file_attributes&1024,"linked output")
        if stat.S_ISDIR(st.st_mode):
            continue
        require(stat.S_ISREG(st.st_mode) and st.st_nlink==1,"output alias")
        key = p.relative_to(area).as_posix()
        destination(phase,key)
        with p.open("rb") as fp:
            rows.append([key,st.st_size,hashlib.file_digest(fp,"sha256").hexdigest()])
    return fingerprint(rows)


def receive(run, phase, nonce, expected, pid):
    # No low-integrity process may publish, including by invoking this helper itself.
    me = token()
    incoming = layout(run,nonce)
    job = incoming.parent
    require(phase in PHASES and re.fullmatch("[a-f0-9]{64}",expected),"invalid phase receipt")
    cfg = json.loads((job/"reservation.json").read_bytes())
    require(me["integrity"] in ("S-1-16-8192","S-1-16-12288") and not me["restricted"]
            and me["user"]==cfg["user"] and me["logon"]==cfg["logon"] and nonce==cfg["nonce"]
            and cfg["runId"]==run and cfg["records"]==24*1048576 and cfg["staging"]==1048576
            and cfg["package"]==(640 if run==RUNS[0] else 544)*1048576,"controller binding")
    import msvcrt
    import shutil
    from contextlib import ExitStack
    from ctypes import byref
    from os import O_BINARY, O_RDONLY
    from stat import S_ISREG

    area = incoming/phase
    ticket = job/phase/"ticket.json"
    policy = json.loads(ticket.read_bytes())
    require(policy["runId"]==run and policy["phase"]==phase and policy["outputNonce"]==nonce
            and policy["policy"]==cfg["policy"] and policy["ownerRunnerPid"]==os.getppid(),"controller ticket")
    result_hash = hashlib.sha256(ticket.read_bytes()).hexdigest()
    attrs = api("kernel32","GetFileInformationByHandleEx",w.BOOL,w.HANDLE,c.c_int,c.c_void_p,w.DWORD)
    info = api("kernel32","SetFileInformationByHandle",w.BOOL,w.HANDLE,c.c_int,c.c_void_p,w.DWORD)
    rows, held, names = [], {}, set()
    with ExitStack() as stack:
        def pin(p, folder):
            # No sharing of write/delete on files. Directories deny delete sharing.
            h = handle(p,128 if folder else 0x80010000,folder,3 if folder else 1)
            if h==w.HANDLE(-1).value:
                raise c.WinError(c.get_last_error())
            try:
                tag = (w.DWORD*2)()
                success(attrs(h,9,byref(tag),c.sizeof(tag)))
                require(not tag[0]&1024 and bool(tag[0]&16)==folder,"reparse point or wrong kind")
            except BaseException:
                close(h)
                raise
            if folder:
                stack.callback(close,h)
                return
            fd = msvcrt.open_osfhandle(h,O_RDONLY|O_BINARY)
            fp = stack.enter_context(os.fdopen(fd,"rb"))
            st = os.fstat(fd)
            require(S_ISREG(st.st_mode) and st.st_nlink==1,"aliased output")
            return fp,st.st_size

        def scan(folder, depth):
            require(depth<=2,"deep output")
            for p in folder.iterdir():
                key = p.relative_to(area).as_posix()
                require(key.lower() not in names and len(names)<4096,"duplicate or excessive output")
                names.add(key.lower())
                if p.is_dir():
                    require(key in ("images","F","J","F/entrance","J/entrance"),"unknown branch")
                    pin(p,True)
                    scan(p,depth+1)
                else:
                    dst = job/destination(phase,key)
                    fp,n = pin(p,False)
                    require(n<=cfg["package"] and not dst.exists(),"occupied output or oversize")
                    digest = hashlib.file_digest(fp,"sha256").hexdigest()
                    fp.seek(0)
                    held[key] = fp,dst
                    rows.append([key,n,digest])
        for p in (TREE,STUDIES,job,incoming,area,job/phase):
            pin(p,True)
        scan(area,0)
        require(expected==fingerprint(rows),"output changed after worker exit")
        for name in ("accepted.json","result.json"):
            fp = held[name][0]
            obj = json.loads(fp.read(8*1048576))
            fp.seek(0)
            require(obj["ticket"]["sha256"]==result_hash and obj["pid"]==int(pid),"receipt binding")
        require(obj["phase"]==phase and obj["runId"]==run,"result ownership")
        # A new medium-integrity file inherits from the controller's directory.
        # Never move a low-integrity file (its DACL/label would travel with it).
        def used():
            require(not (job/"cancel").exists() and not (job/phase/"cancel").exists(),"stop during receipt")
            total=0
            for p in job.rglob("*"):
                st=p.lstat()
                require(not st.st_file_attributes&1024,"unexpected reparse")
                if S_ISREG(st.st_mode):
                    total+=st.st_size
            return total
        high=used()
        made={job/phase}
        # Publish the result descriptor last. Only the existing verifier can seal it.
        for key,n,digest in sorted(rows,key=lambda item:item[0]=="result.json"):
            fp,dst=held[key]
            for part in reversed(dst.relative_to(job).parents):
                parent=job/part
                if parent==job or parent in made:
                    continue
                parent.mkdir(exist_ok=True)
                pin(parent,True)
                made.add(parent)
            charge=used()+n
            require(charge+cfg["records"]+cfg["staging"]<=cfg["package"]
                    and shutil.disk_usage(job).free>=2**31+n,"copy and retained output exceed allowance")
            high=max(high,charge)
            with dst.open("xb") as output:
                shutil.copyfileobj(fp,output,1048576)
                output.flush()
                os.fsync(output.fileno())
            with dst.open("rb") as check:
                require(hashlib.file_digest(check,"sha256").hexdigest()==digest,"copy verification")
            # Dispose only this exact staged handle, never resolve the untrusted name again.
            remove=w.BOOL(True)
            success(info(msvcrt.get_osfhandle(fp.fileno()),4,byref(remove),c.sizeof(remove)))
            fp.close()
    print(json.dumps(dict(runId=run,phase=phase,pid=int(pid),sha256=expected,files=len(rows),highBytes=high)))


if __name__ == "__main__":
    if sys.argv[1:] == ["identity"]:
        print(json.dumps(token()))
    elif len(sys.argv)==7 and sys.argv[1]=="receive":
        receive(*sys.argv[2:])
    elif len(sys.argv)==4 and sys.argv[1]=="probe":
        probe(*sys.argv[2:])
    else:
        raise ValueError("unregistered output command")
