// Paired research only. Compiled alongside the pinned Job owner in its existing build.
using System;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;

public static partial class EndpointCpuOwnedJob {
 [StructLayout(LayoutKind.Sequential)]
 struct TokenSid {public IntPtr sid; public uint attributes;}
 [DllImport("advapi32.dll", SetLastError=true)] static extern bool CreateRestrictedToken(IntPtr existing,uint flags,uint disabledCount,ref TokenSid disabled,uint deletedCount,IntPtr deleted,uint restrictedCount,[In] TokenSid[] restricted,out IntPtr token);
 [DllImport("advapi32.dll", SetLastError=true)] static extern bool SetTokenInformation(IntPtr token,int type,ref TokenSid info,int bytes);
 [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CreateProcessAsUser(IntPtr token,string app,StringBuilder cmd,IntPtr ps,IntPtr ts,bool inherit,uint flags,IntPtr environment,string directory,ref Startup startup,out ProcessInfo info);

 [DllImport("advapi32.dll", SetLastError=true)]
 static extern bool GetTokenInformation(IntPtr h,int type,IntPtr info,int bytes,out int needed);
 static string Login(IntPtr h){
   // WindowsIdentity.Groups omits SE_GROUP_LOGON_ID. TokenLogonSid returns TOKEN_GROUPS.
   int bytes;GetTokenInformation(h,28,IntPtr.Zero,0,out bytes);
   if(bytes<8||bytes>65536)throw new InvalidOperationException("missing logon SID");
   IntPtr buffer=Marshal.AllocHGlobal(bytes);
   try {
     Check(GetTokenInformation(h,28,buffer,bytes,out bytes),"token_logon");
     if(Marshal.ReadInt32(buffer)!=1)throw new InvalidOperationException("ambiguous login");
     var sid=new SecurityIdentifier(Marshal.ReadIntPtr(buffer,IntPtr.Size));
     if(!sid.Value.StartsWith("S-1-5-5-",StringComparison.Ordinal))throw new InvalidOperationException("invalid logon");
     return sid.Value;
   } finally {Marshal.FreeHGlobal(buffer);}
 }

 // Live initialization frames are tied to this owner and its exact command.
 static void Stage(string binding,IntPtr job,ProcessInfo pi,bool assigned,Exception error) {
   try {
     uint? active=null;
     string cleanupError=null;
     if(job!=IntPtr.Zero)try{active=Stats(job).active;}catch(Exception ex){cleanupError=ex.Message;}
     var row=new {bindingBase64=binding,ownerPid=GetCurrentProcessId(),rootPid=pi.pid,
       jobCreated=job!=IntPtr.Zero,childCreated=pi.process!=IntPtr.Zero,assigned=assigned,
       active=active,cleanupError=cleanupError,failure=error==null?null:error.Message};
     string json=new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(row);
     lock(outputLock){Console.Out.WriteLine("I:"+B64(json));Console.Out.Flush();}
   } catch(Exception ex){Console.Error.WriteLine("stage observation failed: "+ex.Message);}
 }
 static TokenSid Sid(string value,uint attributes) {
   SecurityIdentifier sid=new SecurityIdentifier(value);
   byte[] raw=new byte[sid.BinaryLength];sid.GetBinaryForm(raw,0);
   IntPtr block=Marshal.AllocHGlobal(raw.Length);Marshal.Copy(raw,0,block,raw.Length);
   return new TokenSid {sid=block,attributes=attributes};
 }
 static bool StartRestricted(string app,StringBuilder command,IntPtr ps,IntPtr ts,bool inherit,uint flags,IntPtr env,string directory,ref Startup startup,out ProcessInfo info) {
   using(var who=WindowsIdentity.GetCurrent()){
     string logon=Login(who.Token);
     TokenSid admins=Sid("S-1-5-32-544",0),low=Sid("S-1-16-4096",32);
     TokenSid[] restriction={Sid(logon,0),Sid(who.User.Value,0),Sid("S-1-5-12",0),Sid("S-1-5-33",0),Sid("S-1-1-0",0)};
     IntPtr token=IntPtr.Zero;
     try{
       // DISABLE_MAX_PRIVILEGE | WRITE_RESTRICTED. No administrator grants.
       Check(CreateRestrictedToken(who.Token,9,1,ref admins,0,IntPtr.Zero,(uint)restriction.Length,restriction,out token),"restrict_token");
       Check(SetTokenInformation(token,25,ref low,Marshal.SizeOf(typeof(TokenSid))+12),"low_integrity");
       Check(CreateProcessAsUser(token,app,command,ps,ts,inherit,flags,env,directory,ref startup,out info),"restricted_suspended");
       return true;
     } finally {
       if(token!=IntPtr.Zero)CloseHandle(token);
       Marshal.FreeHGlobal(admins.sid);foreach(TokenSid entry in restriction)Marshal.FreeHGlobal(entry.sid);Marshal.FreeHGlobal(low.sid);
     }
   }
 }
}
