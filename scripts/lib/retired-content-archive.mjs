import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isProtectedPath} from '../../src/server/local-backup/backup-contract.mjs';
import {projectRoot,physicalRuntimeRoot,coldRunsRoot,migrationsRoot,isInside} from './ai-pet-world-storage.mjs';
import {openStorageCatalog,indexArtifact,closeStorageCatalog} from './ai-pet-world-storage-catalog.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const signature=s=>[String(s.dev),String(s.ino),String(s.size),String(s.mtimeNs),String(s.ctimeNs),String(s.nlink)];
function physicalDirectory(directory){
 directory=path.resolve(directory);
 if(process.platform==='win32')assert.equal(path.parse(directory).root.toLowerCase(),'d:\\','archive operations stay on the registered D volume');
 for(let current=directory;;current=path.dirname(current)){
  const s=fs.lstatSync(current);assert(s.isDirectory()&&!s.isSymbolicLink(),'unredirected archive directory required: '+current);
  assert.equal(fs.realpathSync(current).toLowerCase(),current.toLowerCase(),'archive directory mapping changed');
  if(path.dirname(current)===current)break;
 }
 return directory;
}
function ensureDirectory(directory,root){
 assert(isInside(directory,root),'archive directory outside declared root');physicalDirectory(root);
 const parts=path.relative(root,directory).split(path.sep).filter(Boolean);let current=root;
 for(const part of parts){current=path.join(current,part);if(!fs.existsSync(current))fs.mkdirSync(current);physicalDirectory(current)}
 return directory;
}
function requireOrdinaryArchivePath(value) {
 const parts = value.replaceAll('\\', '/').toLowerCase().split('/');
 const protectedComponent = parts.some(part => part === '.git' || part.startsWith('.env') || isProtectedPath(part));
 const browserProfile = parts.some((part, index) =>
  part === 'ai-console-validation' && /^edge-profile(?:-|$)/u.test(parts[index + 1] ?? ''));
 assert(!protectedComponent && !browserProfile, 'protected content requires separate storage');
}
function logicalFile(logical,fixtureDependencyPaths=[]){
 assert(typeof logical==='string'&&!/[\\:\x00-\x1f\x7f]/u.test(logical)&&logical.split('/').every(p=>p&&p!=='.'&&p!=='..'),'explicit safe logical archive path required');
 assert(/^(?:\.runtime|data|scripts|src|ml|docs|\.test-output|\.next|tmp|tools|services)\//u.test(logical),'archive source namespace not registered');
 const runtime=logical.startsWith('.runtime/'),segments=logical.split('/');
 requireOrdinaryArchivePath(logical);
 assert(!segments.some(p=>p.toLowerCase()==='.git'||p.toLowerCase()==='.venv'),'protected configuration cannot be archived');
 assert(!segments.includes('node_modules')||(runtime&&fixtureDependencyPaths.includes(logical)),'live dependencies cannot be archived');
 const base=runtime?physicalRuntimeRoot:projectRoot;
 const relative=runtime?logical.slice(9):logical;
 physicalDirectory(base);const resolved=path.resolve(base,...relative.split('/'));assert(isInside(resolved,base)&&resolved!==base,'archive source outside root');
 physicalDirectory(path.dirname(resolved));return resolved;
}
function stableFile(file,expected){
 physicalDirectory(path.dirname(file));const before=fs.lstatSync(file,{bigint:true});assert(before.isFile()&&!before.isSymbolicLink()&&before.nlink===1n,'single-link regular archive file required');
 const fd=fs.openSync(file,'r');let bytes=0;const hash=createHash('sha256');
 try{
  assert(equal(signature(before),signature(fs.fstatSync(fd,{bigint:true}))),'archive file changed before reading');
  const buffer=Buffer.alloc(1024*1024);for(;;){const n=fs.readSync(fd,buffer,0,buffer.length,null);if(!n)break;hash.update(buffer.subarray(0,n));bytes+=n}
  assert(equal(signature(before),signature(fs.fstatSync(fd,{bigint:true})))&&equal(signature(before),signature(fs.lstatSync(file,{bigint:true}))),'archive file changed while reading');
 }finally{fs.closeSync(fd)}
 assert.equal(BigInt(bytes),before.size,'archive file length changed');const sha256=hash.digest('hex');
 if(expected){assert.equal(bytes,expected.bytes,'archive byte mismatch');assert.equal(sha256,expected.sha256,'archive SHA mismatch')}
 return {bytes,sha256,modifiedAtUtc:new Date(Number(before.mtimeMs)).toISOString(),revision:signature(before)};
}
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function writeNew(file,value){const raw=Buffer.from(JSON.stringify(value,null,2)+'\n');fs.writeFileSync(file,raw,{flag:'wx'});return {path:file,bytes:raw.length,sha256:sha(raw)}}
function archiveIdentity(id){assert(/^[a-z][a-z0-9-]{0,119}$/u.test(id),'explicit archive migration identity required');return id}
export function prepareRetiredArchive({migrationId,logicalFiles,classification,protectedLogicalPaths,budget,fixtureDependencyPaths=[]}){
 archiveIdentity(migrationId);assert(Array.isArray(logicalFiles)&&logicalFiles.length>0&&new Set(logicalFiles).size===logicalFiles.length,'nonempty unique archive selection required');
 assert(classification&&typeof classification.reason==='string'&&classification.reason.length>0&&Array.isArray(classification.evidence)&&classification.evidence.length>0,'retirement evidence required');
 assert(classification.evidence.length<=64&&typeof classification.artifactType==='string'&&/^retired_[a-z_]{1,80}$/u.test(classification.artifactType),'bounded retired artifact classification required');
 for(const binding of classification.evidence){assert(typeof binding.path==='string'&&!path.basename(binding.path).startsWith('.env')&&Number.isSafeInteger(binding.bytes)&&binding.bytes<=4*1024*1024,'bounded non-secret retirement proof required');requireOrdinaryArchivePath(binding.path);stableFile(path.resolve(binding.path),binding)}
 assert(Array.isArray(protectedLogicalPaths),'current dependency protection set required');
 assert(Array.isArray(fixtureDependencyPaths)&&fixtureDependencyPaths.length<=32&&fixtureDependencyPaths.every(p=>logicalFiles.includes(p)&&p.startsWith('.runtime/')&&p.includes('/node_modules/')),'explicit retired fixture dependency files required');
 for(const key of ['maximumFiles','maximumBytes','minimumFreeBytes','maximumWallSeconds'])assert(Number.isSafeInteger(budget?.[key])&&budget[key]>0,'explicit archive resource limits required');
 assert(logicalFiles.length<=budget.maximumFiles,'archive file budget');physicalDirectory(coldRunsRoot);physicalDirectory(migrationsRoot);
 const destination=path.join(coldRunsRoot,migrationId),evidence=path.join(migrationsRoot,migrationId);assert(!fs.existsSync(destination)&&!fs.existsSync(evidence),'archive migration must not overwrite an existing identity');
 const began=Date.now(),files=[];let total=0;
 for(const logical of logicalFiles){
  assert((Date.now()-began)/1000<budget.maximumWallSeconds,'archive preparation deadline');
  assert(!protectedLogicalPaths.some(p=>logical===p||logical.startsWith(p.replace(/\/$/u,'')+'/')),'current dependency selected for retirement: '+logical);
  const source=logicalFile(logical,fixtureDependencyPaths),info=stableFile(source);if(fixtureDependencyPaths.includes(logical))assert(info.bytes<=4096,'only small declared test stubs can bypass dependency-tree protection');total+=info.bytes;assert(total<=budget.maximumBytes,'archive byte budget');
  files.push({logicalPath:logical,sourcePath:source,...info,copyPath:path.join(destination,'verified-copy',...logical.split('/')),archivePath:path.join(destination,'originals',...logical.split('/'))});
 }
 const free=fs.statfsSync(coldRunsRoot);assert(free.bavail*free.bsize>=total*2+budget.minimumFreeBytes,'insufficient archive and rollback capacity');
 fs.mkdirSync(destination);fs.mkdirSync(evidence);ensureDirectory(path.join(destination,'verified-copy'),destination);ensureDirectory(path.join(destination,'originals'),destination);
 const plan={schemaVersion:'retired-content-cold-archive-v1',migrationId,taskId:'retired-content-isolation-20261204',createdAtUtc:new Date().toISOString(),sourceRoot:projectRoot,physicalRuntimeRoot,destinationRoot:path.join(destination,'originals'),copyRoot:path.join(destination,'verified-copy'),evidenceRoot:evidence,classification,protectedLogicalPaths,budget,fixtureDependencyPaths,files,sourceFileCount:files.length,sourceBytes:total,restoration:'Explicit restore to each recorded logical source path only when absent, after exact archive size/SHA readback; current capability and scheduling qualification are never restored by copying bytes.'};
 return {plan,binding:writeNew(path.join(evidence,'archive-plan.json'),plan)};
}
function loadPlan(binding){
 assert(binding&&/^[a-f0-9]{64}$/u.test(binding.sha256),'bound archive plan required');assert(isInside(binding.path,migrationsRoot),'archive plan outside registered migration evidence');
 physicalDirectory(path.dirname(binding.path));const raw=fs.readFileSync(binding.path);assert.equal(sha(raw),binding.sha256,'archive plan changed');const plan=JSON.parse(raw);
 archiveIdentity(plan.migrationId);assert.equal(plan.sourceRoot,projectRoot);assert.equal(plan.physicalRuntimeRoot,physicalRuntimeRoot);
 assert.equal(plan.evidenceRoot,path.join(migrationsRoot,plan.migrationId));assert.equal(plan.destinationRoot,path.join(coldRunsRoot,plan.migrationId,'originals'));assert.equal(plan.copyRoot,path.join(coldRunsRoot,plan.migrationId,'verified-copy'));
 for(const f of plan.files){assert.equal(f.sourcePath,logicalFile(f.logicalPath,plan.fixtureDependencyPaths??[]));assert.equal(f.archivePath,path.join(plan.destinationRoot,...f.logicalPath.split('/')));assert.equal(f.copyPath,path.join(plan.copyRoot,...f.logicalPath.split('/')))}
 return plan;
}
export function copyRetiredArchive(binding){
 const plan=loadPlan(binding),began=Date.now(),db=openStorageCatalog(),at=new Date().toISOString();
 try{
  assert(!db.prepare('SELECT 1 FROM migration_runs WHERE migration_id=?').get(plan.migrationId),'archive copy is not an implicit retry');
  db.prepare('INSERT INTO migration_runs(migration_id,status,source_root,destination_root,started_at_utc,source_file_count,source_bytes,detail_json) VALUES(?,?,?,?,?,?,?,?)').run(plan.migrationId,'copying',projectRoot,plan.destinationRoot,at,plan.sourceFileCount,plan.sourceBytes,JSON.stringify({kind:plan.schemaVersion,planBinding:binding}));
  const insert=db.prepare('INSERT INTO migration_file_checks(migration_id,logical_path,source_bytes,source_modified_ms,source_sha256,destination_bytes,destination_modified_ms,destination_sha256,verified,error) VALUES(?,?,?,?,?,?,?,?,?,?)');
  for(const f of plan.files){
   assert((Date.now()-began)/1000<plan.budget.maximumWallSeconds,'archive copy deadline');stableFile(f.sourcePath,f);ensureDirectory(path.dirname(f.copyPath),plan.copyRoot);assert(!fs.existsSync(f.copyPath),'archive copy already exists');
   fs.copyFileSync(f.sourcePath,f.copyPath,fs.constants.COPYFILE_EXCL);const copied=stableFile(f.copyPath,f);stableFile(f.sourcePath,f);
   insert.run(plan.migrationId,f.logicalPath,f.bytes,Math.trunc(Date.parse(f.modifiedAtUtc)),f.sha256,copied.bytes,Math.trunc(Date.parse(copied.modifiedAtUtc)),copied.sha256,1,null);
  }
  const receipt=writeNew(path.join(plan.evidenceRoot,'copy-readback.json'),{schemaVersion:plan.schemaVersion,migrationId:plan.migrationId,status:'verified_pending_activation',planBinding:binding,fileCount:plan.sourceFileCount,bytes:plan.sourceBytes,checkedAtUtc:new Date().toISOString(),originalsRemainInPlace:true});
  db.prepare('UPDATE migration_runs SET status=?,destination_file_count=?,destination_bytes=?,verified_file_count=?,mismatch_count=0,manifest_sha256=?,detail_json=? WHERE migration_id=?').run('verified_pending_activation',plan.sourceFileCount,plan.sourceBytes,plan.sourceFileCount,binding.sha256,JSON.stringify({kind:plan.schemaVersion,planBinding:binding,copyReadback:receipt}),plan.migrationId);return receipt;
 }catch(error){db.prepare('UPDATE migration_runs SET status=? WHERE migration_id=?').run('failed_copy_originals_retained',plan.migrationId);throw error}finally{closeStorageCatalog()}
}
export function activateRetiredArchive(binding,{entryVerification}){
 const plan=loadPlan(binding),db=openStorageCatalog(),began=Date.now();
 try{
  const run=db.prepare('SELECT * FROM migration_runs WHERE migration_id=?').get(plan.migrationId);assert.equal(run?.status,'verified_pending_activation','verified archive copy required');
  assert(entryVerification&&typeof entryVerification.path==='string','normal entry verification evidence required');requireOrdinaryArchivePath(entryVerification.path);const ev=stableFile(entryVerification.path,entryVerification),verified=json(entryVerification.path);assert.equal(verified.exitCode,0,'normal entry verification failed');assert.equal(ev.sha256,entryVerification.sha256);
  for(const f of plan.files){stableFile(f.sourcePath,f);stableFile(f.copyPath,f);assert(!fs.existsSync(f.archivePath),'archived original must not be overwritten')}
  db.prepare('UPDATE migration_runs SET status=? WHERE migration_id=?').run('activating_originals_preserved',plan.migrationId);
  const journal=path.join(plan.evidenceRoot,'original-movements.jsonl');fs.writeFileSync(journal,'',{flag:'wx'});
  for(const f of plan.files){
   assert((Date.now()-began)/1000<plan.budget.maximumWallSeconds,'archive activation deadline');assert.equal(logicalFile(f.logicalPath,plan.fixtureDependencyPaths??[]),f.sourcePath);stableFile(f.sourcePath,f);ensureDirectory(path.dirname(f.archivePath),plan.destinationRoot);assert(!fs.existsSync(f.archivePath));
   fs.renameSync(f.sourcePath,f.archivePath);stableFile(f.archivePath,f);assert(!fs.existsSync(f.sourcePath),'original source was recreated during archive activation');
   fs.appendFileSync(journal,JSON.stringify({logicalPath:f.logicalPath,originalMovedTo:f.archivePath,bytes:f.bytes,sha256:f.sha256,atUtc:new Date().toISOString()})+'\n');
  }
  db.exec('BEGIN IMMEDIATE');
  try{
   for(const f of plan.files)indexArtifact({logicalPath:f.logicalPath,physicalUri:f.archivePath,storageLayer:'cold',runId:plan.migrationId,artifactType:plan.classification.artifactType,byteSize:f.bytes,modifiedAtUtc:f.modifiedAtUtc,sha256:f.sha256,migrationId:plan.migrationId});
   const receipt=writeNew(path.join(plan.evidenceRoot,'activation-readback.json'),{schemaVersion:plan.schemaVersion,migrationId:plan.migrationId,status:'verified_archived',planBinding:binding,entryVerification,fileCount:plan.sourceFileCount,bytes:plan.sourceBytes,checkedAtUtc:new Date().toISOString(),sourceOriginalsMovedNotDeleted:true,restoreMethod:plan.restoration});
   db.prepare('UPDATE migration_runs SET status=?,finished_at_utc=?,detail_json=? WHERE migration_id=?').run('verified_archived',new Date().toISOString(),JSON.stringify({...JSON.parse(run.detail_json),activation:receipt,entryVerification}),plan.migrationId);db.exec('COMMIT');
   // Only verified temporary copies are removed. The original files are now the
   // canonical cold artifacts; no source or archived original is unlinked.
   for(const f of plan.files){stableFile(f.archivePath,f);stableFile(f.copyPath,f);physicalDirectory(path.dirname(f.copyPath));assert(isInside(f.copyPath,plan.copyRoot)&&!isInside(f.copyPath,plan.destinationRoot));fs.unlinkSync(f.copyPath)}
   return receipt;
  }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
 }catch(error){db.prepare('UPDATE migration_runs SET status=? WHERE migration_id=?').run('failed_activation_originals_preserved',plan.migrationId);throw error}finally{closeStorageCatalog()}
}
export function verifyRetiredArchive(binding){
 const plan=loadPlan(binding),db=openStorageCatalog();try{
  const run=db.prepare('SELECT * FROM migration_runs WHERE migration_id=?').get(plan.migrationId);assert.equal(run?.status,'verified_archived');let bytes=0;
  for(const f of plan.files){const value=stableFile(f.archivePath,f),row=db.prepare('SELECT * FROM artifacts WHERE logical_path=?').get(f.logicalPath);assert.equal(row?.physical_uri,f.archivePath);assert.equal(row?.sha256,f.sha256);assert.equal(row?.storage_layer,'cold');assert(!fs.existsSync(f.sourcePath));bytes+=value.bytes}
  return {migrationId:plan.migrationId,files:plan.files.length,bytes,readBackVerified:true,workspaceOriginalsAbsent:true,archiveRoot:plan.destinationRoot,checkedAtUtc:new Date().toISOString()};
 }finally{closeStorageCatalog()}
}

export function restoreRetiredArchive(binding,{logicalPaths}){
 const plan=loadPlan(binding);assert(Array.isArray(logicalPaths)&&logicalPaths.length>0&&new Set(logicalPaths).size===logicalPaths.length,'explicit unique restore selection required');
 const selected=logicalPaths.map(logical=>{const item=plan.files.find(f=>f.logicalPath===logical);assert(item,'restore path absent from immutable archive plan');return item});
 const began=Date.now();assert(selected.length<=plan.budget.maximumFiles,'restore file budget');
 for(const f of selected){stableFile(f.archivePath,f);assert(!fs.existsSync(f.sourcePath),'restore never overwrites an existing original path')}
 const restored=[];
 for(const f of selected){
  assert((Date.now()-began)/1000<plan.budget.maximumWallSeconds,'archive restore deadline');assert.equal(logicalFile(f.logicalPath,plan.fixtureDependencyPaths??[]),f.sourcePath);stableFile(f.archivePath,f);
  fs.copyFileSync(f.archivePath,f.sourcePath,fs.constants.COPYFILE_EXCL);stableFile(f.sourcePath,f);stableFile(f.archivePath,f);
  const record={logicalPath:f.logicalPath,sourcePath:f.sourcePath,archivePath:f.archivePath,bytes:f.bytes,sha256:f.sha256,checkedAtUtc:new Date().toISOString(),qualificationRestored:false};
  fs.appendFileSync(path.join(plan.evidenceRoot,'explicit-restores.jsonl'),JSON.stringify(record)+'\n');restored.push(record);
 }
 return {migrationId:plan.migrationId,restored,archiveOriginalsRetained:true,qualificationRestored:false};
}

export function cancelRetiredArchiveCopy(binding,{reason}){
 assert(typeof reason==='string'&&reason.length>0&&reason.length<=4000,'explicit copy cancellation reason required');
 const plan=loadPlan(binding),db=openStorageCatalog();try{
  const run=db.prepare('SELECT status FROM migration_runs WHERE migration_id=?').get(plan.migrationId);assert.equal(run?.status,'verified_pending_activation','only an unactivated verified copy can be cancelled');
  for(const f of plan.files){stableFile(f.sourcePath,f);stableFile(f.copyPath,f);assert(!fs.existsSync(f.archivePath),'original already moved; explicit recovery required')}
  for(const f of plan.files){stableFile(f.sourcePath,f);stableFile(f.copyPath,f);physicalDirectory(path.dirname(f.copyPath));assert(isInside(f.copyPath,plan.copyRoot));fs.unlinkSync(f.copyPath)}
  const receipt=writeNew(path.join(plan.evidenceRoot,'copy-cancellation.json'),{migrationId:plan.migrationId,planBinding:binding,reason,checkedAtUtc:new Date().toISOString(),status:'cancelled_copy_originals_retained',files:plan.files.length,bytes:plan.sourceBytes,originalsRemainInPlace:true});
  db.prepare('UPDATE migration_runs SET status=?,finished_at_utc=? WHERE migration_id=?').run('cancelled_copy_originals_retained',new Date().toISOString(),plan.migrationId);return receipt;
 }finally{closeStorageCatalog()}
}
