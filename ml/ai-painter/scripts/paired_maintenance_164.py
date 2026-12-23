"""Windows handle operations for the controller's single 1648-F case."""
import ctypes as c
from ctypes import wintypes as w
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
from paired_output_164 import api, close, handle, require, success, token, TREE

CASE = "9cd071e6-7649-42f7-af64-83fb42bbfd59"
HASH = "d467da229069d5ea1cfa44f95b51f0302b21b12e62115ad05a07d1375d77fe70"


def query(pid):
    h = api("kernel32","OpenProcess",w.HANDLE,w.DWORD,w.BOOL,w.DWORD)(0x101000,False,pid)
    if not h:
        error = c.get_last_error()
        if error != 87:
            raise c.WinError(error)
        return dict(pid=pid,status="no_process",win32=error)
    try:
        created,exited,kernel,user = (c.c_ulonglong() for _ in range(4))
        success(api("kernel32","GetProcessTimes",w.BOOL,w.HANDLE,*([c.c_void_p]*4))(
            h,*[c.byref(v) for v in (created,exited,kernel,user)]))
        wait = api("kernel32","WaitForSingleObject",w.DWORD,w.HANDLE,w.DWORD)(h,0)
        require(wait in (0,258),"indeterminate process wait")
        return dict(pid=pid,status="terminated" if wait==0 else "present",created=created.value)
    finally:
        close(h)


def archive_handle(src, dst, expected):
    # READ | DELETE, share read only. No gap between checking and renaming.
    h=handle(src,0x80010000,False,1)
    if h==w.HANDLE(-1).value:
        raise c.WinError(c.get_last_error())
    with os.fdopen(msvcrt.open_osfhandle(h,os.O_RDONLY|os.O_BINARY),"rb") as fp:
        st=os.fstat(fp.fileno())
        require(st.st_nlink==1 and st.st_size<=16384 and not src.lstat().st_file_attributes&1024,"alias")
        raw=fp.read()
        require(hashlib.sha256(raw).hexdigest()==expected,"guard changed")
        name=str(dst).encode("utf-16le")

        class Rename(c.Structure):
            _fields_=[("replace",w.DWORD),("root",w.HANDLE),("size",w.DWORD),("name",c.c_char*len(name))]

        data=Rename()
        data.size=len(name)
        c.memmove(c.addressof(data)+Rename.name.offset,name,len(name))
        success(api("kernel32","SetFileInformationByHandle",w.BOOL,w.HANDLE,c.c_int,c.c_void_p,w.DWORD)(
            h,3,c.byref(data),c.sizeof(data)))
    require(dst.read_bytes()==raw,"archived bytes differ")


def apply():
    base=(TREE/"owned-worker-guards").resolve(strict=True)
    txn=base/("reboot-recovery-"+CASE)
    require(txn.resolve(strict=True)==txn and base==TREE.resolve(strict=True)/"owned-worker-guards","redirected transaction")
    claim=json.loads((base/"reboot-recovery.claim.json").read_bytes())
    other=json.loads((TREE/"current-execution-registry"/"writer.claim.json").read_bytes())
    status=json.loads((txn/"exit.json").read_bytes())
    who=token()
    require(claim["processId"]==os.getppid()==other["processId"] and claim["token"]==other["token"]
            and who["user"]==claim["operator"] and not who["restricted"]
            and who["integrity"] in ("S-1-16-8192","S-1-16-12288"),"wrong maintenance caller")
    require(status["caseId"]==CASE==claim["recoveryCaseId"] and status["guardSha256"]==HASH
            and status["currentExecutionEnded"] is True and status["historicalCleanupCertified"] is False
            and (txn/"invalidated.json").is_file(),"unverified maintenance transaction")
    require(all(query(pid)["status"]!="present" for pid in (14356,23952)),"original PID now occupied")
    parent=handle(txn,128,True,3)
    if parent==w.HANDLE(-1).value:
        raise c.WinError(c.get_last_error())
    try:
        archive_handle(base/"active.json",txn/"guard.json",HASH)
    finally:
        close(parent)


if __name__=="__main__":
    if sys.argv[1:]==["observe"]:
        print(json.dumps(dict(caller=token(),processes=[query(i) for i in (14356,23952)])))
    elif sys.argv[1:]==["archive"]:
        apply()
    else:
        raise ValueError("invalid maintenance operation")
