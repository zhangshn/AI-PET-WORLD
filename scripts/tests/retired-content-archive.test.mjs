import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const moduleUrl=pathToFileURL(path.resolve('scripts/lib/retired-content-archive.mjs')).href;
const historyUrl=pathToFileURL(path.resolve('src/server/ai-console/training-history-safe-bytes.mjs')).href;
const worker=String.raw`
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const api=await import(process.argv[1]),kind=process.argv[2],project=process.cwd(),store=process.env.AI_PET_WORLD_DATA_ROOT;
const hot=path.join(store,'hot/runtime'),cold=path.join(store,'cold/runs');for(const p of [hot,cold,path.join(store,'migrations')])fs.mkdirSync(p,{recursive:true});fs.symlinkSync(hot,path.join(project,'.runtime'),'junction');
const logical=kind==='fixture-dependency'?'.runtime/old-test-run/node_modules/next/dist/bin/next':'.runtime/old-test-run/input.json',source=path.join(hot,...logical.slice(9).split('/'));fs.mkdirSync(path.dirname(source),{recursive:true});fs.writeFileSync(source,'immutable old input');
const ref=p=>({path:p,bytes:fs.statSync(p).size,sha256:createHash('sha256').update(fs.readFileSync(p)).digest('hex')});
const budget={maximumFiles:4,maximumBytes:1048576,minimumFreeBytes:1048576,maximumWallSeconds:60};const args={migrationId:'retired-test-'+kind,logicalFiles:[logical],classification:{artifactType:'retired_test_fixture',reason:'Private archive-protocol fixture only',evidence:[ref(source)]},protectedLogicalPaths:[],budget};
if(kind==='no-catalog'){fs.unlinkSync(source);const history=await import(process.argv[3]);await assert.rejects(history.bytes(project,logical,1024),{code:'ENOENT'});
}else if(kind==='protected-storage'){
 const excluded=['.runtime/ai-console-validation/edge-profile-secondary/Default/Preferences','data/example.KEY','data/old/.Env/anything','data/test/Cookies'];
 for(const item of excluded){
  assert.throws(()=>api.prepareRetiredArchive({...args,logicalFiles:[item]}),/protected content/);
  const evidence=path.join(project,...item.split('/'));
  assert.throws(()=>api.prepareRetiredArchive({...args,classification:{...args.classification,evidence:[{path:evidence,bytes:1,sha256:'0'.repeat(64)}]}}),/protected content/);
 }
 assert(!fs.existsSync(path.join(cold,args.migrationId)));assert(fs.existsSync(source));
}else if(kind==='protected'){
 assert.throws(()=>api.prepareRetiredArchive({...args,protectedLogicalPaths:[logical]}),/current dependency/);assert(fs.existsSync(source));assert(!fs.existsSync(path.join(cold,args.migrationId)));
}else if(kind==='symlink'){
 const outside=path.join(project,'unrelated');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'input.json'),'must remain');fs.unlinkSync(source);fs.rmdirSync(path.dirname(source));fs.symlinkSync(outside,path.dirname(source),'junction');assert.throws(()=>api.prepareRetiredArchive(args),/unredirected archive directory/);assert.equal(fs.readFileSync(path.join(outside,'input.json'),'utf8'),'must remain');
}else{
 if(kind==='fixture-dependency'){assert.throws(()=>api.prepareRetiredArchive(args),/live dependencies/);args.fixtureDependencyPaths=[logical]}
 const prepared=api.prepareRetiredArchive(args);assert(fs.existsSync(source));api.copyRetiredArchive(prepared.binding);assert(fs.existsSync(source));
 const verification=path.join(project,'entry-verification.json');fs.writeFileSync(verification,JSON.stringify({exitCode:0,command:'private fixture; no production claim'}));
 if(kind==='cancel'){const receipt=api.cancelRetiredArchiveCopy(prepared.binding,{reason:'A parent-asset binding requires retention'});assert(fs.existsSync(source));assert(!fs.existsSync(prepared.plan.files[0].copyPath));assert(!fs.existsSync(prepared.plan.files[0].archivePath));assert(fs.existsSync(receipt.path));assert.throws(()=>api.activateRetiredArchive(prepared.binding,{entryVerification:ref(verification)}),/verified archive copy required/);
 }else if(kind==='changed'){
  fs.writeFileSync(source,'changed after copy');assert.throws(()=>api.activateRetiredArchive(prepared.binding,{entryVerification:ref(verification)}),/mismatch/);assert.equal(fs.readFileSync(source,'utf8'),'changed after copy');assert(fs.existsSync(prepared.plan.files[0].copyPath));
 }else{
  api.activateRetiredArchive(prepared.binding,{entryVerification:ref(verification)});const checked=api.verifyRetiredArchive(prepared.binding);assert.equal(checked.files,1);assert.equal(checked.bytes,19);assert.equal(checked.workspaceOriginalsAbsent,true);assert(!fs.existsSync(source));assert.equal(fs.readFileSync(prepared.plan.files[0].archivePath,'utf8'),'immutable old input');
  const history=await import(process.argv[3]);const archived=prepared.plan.files[0];
  let released=null;
  if(kind==='locked-catalog'){
   const {spawn}=await import('node:child_process');const ready=path.join(project,'catalogue-locked');
   const lockCode="import fs from 'node:fs';import{DatabaseSync}from'node:sqlite';const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA journal_mode=DELETE;BEGIN EXCLUSIVE');fs.writeFileSync(process.argv[2],'locked');setTimeout(()=>{db.exec('COMMIT');db.close()},200);";
   const holder=spawn(process.execPath,['--input-type=module','-e',lockCode,path.join(store,'catalog/ai-pet-world-catalog.sqlite'),ready],{cwd:project,windowsHide:true,stdio:'ignore'});released=new Promise(resolve=>holder.once('exit',resolve));
   const began=Date.now();while(!fs.existsSync(ready)){assert(Date.now()-began<3000,'lock fixture startup deadline');await new Promise(resolve=>setTimeout(resolve,5))}
  }
  assert.equal((await history.bytes(project,logical,1024,archived.sha256)).value.toString(),'immutable old input');
  if(released)assert.equal(await released,0);
  if(kind==='tampered-cold'){
   fs.writeFileSync(archived.archivePath,'tampered cold input');await assert.rejects(history.bytes(project,logical,1024),/history_archive_sha_mismatch/);
  }else if(kind==='mapping'){
   const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(path.join(store,'catalog/ai-pet-world-catalog.sqlite'));
   db.prepare('UPDATE artifacts SET physical_uri=? WHERE logical_path=?').run(path.join(project,'unrelated.txt'),logical);db.close();
   await assert.rejects(history.bytes(project,logical,1024),/history_archive_file_conflict/);
  }else{
   const other=path.join(project,'other');fs.mkdirSync(path.join(other,'.runtime'),{recursive:true});await assert.rejects(history.bytes(other,logical,1024),{code:'ENOENT'});
  }
  // Restoration is explicit and exclusive, and does not reactivate old code.
  if(kind==='complete'){const restored=api.restoreRetiredArchive(prepared.binding,{logicalPaths:[logical]});assert.equal(restored.qualificationRestored,false);assert.equal(restored.archiveOriginalsRetained,true);assert.equal(ref(source).sha256,archived.sha256);assert.throws(()=>api.restoreRetiredArchive(prepared.binding,{logicalPaths:[logical]}),/never overwrites/);fs.writeFileSync(source,'changed hot copy');await assert.rejects(history.bytes(project,logical,1024,archived.sha256),/history_sha_mismatch/);}
 }
}
console.log('verified',kind);
`;
for(const kind of ['complete','protected','protected-storage','symlink','changed','cancel','no-catalog','locked-catalog','fixture-dependency','tampered-cold','mapping'])test('cold archive protocol: '+kind,{skip:process.platform!=='win32'},t=>{
 // The production archive contract accepts only the registered D: volume on Windows.
 const systemTemp = fs.realpathSync.native(os.tmpdir());
 const tempRoot = path.parse(systemTemp).root.toLowerCase() === 'd:\\'
  ? systemTemp : path.resolve('.test-output');
 assert.equal(path.parse(tempRoot).root.toLowerCase(), 'd:\\', 'archive tests need a D: workspace or temporary root');
 fs.mkdirSync(tempRoot, {recursive:true});
 assert.equal(fs.realpathSync.native(tempRoot).toLowerCase(), tempRoot.toLowerCase());
 const base=fs.mkdtempSync(path.join(tempRoot,'retired-content-archive-')),project=path.join(base,'project');fs.mkdirSync(project);
 t.after(()=>{assert.equal(path.dirname(fs.realpathSync.native(base)),fs.realpathSync.native(tempRoot));assert.match(path.basename(base),/^retired-content-archive-/u);fs.rmSync(base,{recursive:true})});
 const result=spawnSync(process.execPath,['--input-type=module','-e',worker,moduleUrl,kind,historyUrl],{cwd:project,env:{...process.env,AI_PET_WORLD_DATA_ROOT:path.join(base,'storage')},windowsHide:true,encoding:'utf8',timeout:60000});
 assert.equal(result.status,0,result.stdout+'\n'+result.stderr);assert.match(result.stdout,new RegExp('verified '+kind));
});
