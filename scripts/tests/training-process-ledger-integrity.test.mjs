import { createHash } from "node:crypto"
// Journal, SQLite, lock and atomic persistence regressions.
import { isDeepStrictEqual } from 'node:util'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { writeImmutableProjectJson } from '../lib/ai-painter-program-event-store.mjs'
import ts from 'typescript'
import { emptySummary, load, stateFixture } from './helpers/training-process-fixture.mjs'

const event={id:'private-event',timestamp:'2026-11-11T00:00:00Z',action:'private-check',runId:'private-run',kind:'run_completed',status:'success',title:'private event'}

for(const [callbackFails,releaseFails,primary] of [
  [false,false,new Error('unused')], [false,true,new Error('unused')],
  [true,false,new Error('commit failed')], [true,true,new Error('commit failed')],
  [true,true,Object.freeze(new Error('frozen commit failed'))], [true,true,null],
]) test(`program ledger preserves commit error: callback=${callbackFails}, release=${releaseFails}, primary=${String(primary)}`,()=>{
  const file='scripts/lib/ai-painter-program-event-store.mjs'
  const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  const fn=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='withLedgerCommitLock')
  assert(fn)
  const calls=[],identity={source:'test_process_start_identity_v1',value:'private'},value={committed:true},releaseError=new Error('release failed')
  const run=new Function('fs','LEDGER_DIR','randomUUID','currentProcessStartIdentity','acquireLedgerCommitLock','releaseLedgerCommitLock',`return (${fn.getText(source)});`)(
    {mkdirSync:()=>calls.push('mkdir')},'private-ledger',()=> 'private-token',()=>identity,
    (token,started,owner)=>{assert.equal(token,'private-token');assert(Number.isFinite(started));assert.equal(owner,identity);calls.push('acquire')},
    (token,owner)=>{assert.equal(token,'private-token');assert.equal(owner,identity);calls.push('release');if(releaseFails)throw releaseError},
  )
  let threw=false,actual,result
  try{result=run(()=>{calls.push('callback');if(callbackFails)throw primary;return value})}catch(error){threw=true;actual=error}
  assert.deepEqual(calls,['mkdir','acquire','callback','release'])
  assert.equal(threw,callbackFails||releaseFails)
  if(threw)assert.equal(actual,callbackFails?primary:releaseError)
  else assert.equal(result,value)
})

test('program ledger never releases or invokes callback after failed acquisition',()=>{
  const file='scripts/lib/ai-painter-program-event-store.mjs'
  const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  const fn=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='withLedgerCommitLock')
  const failure=new Error('acquisition failed'),calls=[]
  const run=new Function('fs','LEDGER_DIR','randomUUID','currentProcessStartIdentity','acquireLedgerCommitLock','releaseLedgerCommitLock',`return (${fn.getText(source)});`)(
    {mkdirSync:()=>calls.push('mkdir')},'private-ledger',()=> 'private-token',()=>({}),
    ()=>{calls.push('acquire');throw failure},()=>calls.push('release'),
  )
  assert.throws(()=>run(()=>calls.push('callback')),e=>e===failure)
  assert.deepEqual(calls,['mkdir','acquire'])
})

function ledgerFunctionSource(name) {
  const file=['publishFileAtomic','fsyncDirectoryBestEffort'].includes(name)
    ? 'scripts/lib/atomic-file-publication.mjs' : 'scripts/lib/ai-painter-program-event-store.mjs'
  const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  const fn=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name)
  assert(fn)
  return fn.getText(source).replace(/^export\s+/u,'')
}

test('immutable project JSON exposes complete bytes and can retry after a serialization failure', t => {
  const parent = fs.realpathSync(os.tmpdir())
  const root = fs.mkdtempSync(path.join(parent, 'immutable-project-json-'))
  const target = path.join(root, 'result.json')
  t.after(() => {
    assert.equal(fs.realpathSync(root), root)
    assert.equal(path.dirname(root), parent)
    fs.rmSync(root, {recursive: true})
  })
  const circular = {}
  circular.self = circular
  assert.throws(() => writeImmutableProjectJson(target, circular), TypeError)
  assert.equal(fs.existsSync(target), false)
  writeImmutableProjectJson(target, {value: '已记录'})
  const expected = '{\n  "value": "已记录"\n}\n'
  assert.equal(fs.readFileSync(target, 'utf8'), expected)
  assert.throws(() => writeImmutableProjectJson(target, circular), /immutable_output_already_exists:/)
  assert.equal(fs.readFileSync(target, 'utf8'), expected)
})

function loadLedgerPrivate(name,bindings) {
  return new Function(...Object.keys(bindings),`return (${ledgerFunctionSource(name)});`)(...Object.values(bindings))
}

for (const scenario of ['name already in use', 'another file at cleanup', 'another file before publish']) {
  test(`ledger temporary ownership: ${scenario}`, t => {
    const parent = fs.realpathSync(os.tmpdir())
    const root = fs.mkdtempSync(path.join(parent, 'ledger-ownership-'))
    t.after(() => {
      assert.equal(path.dirname(fs.realpathSync(root)), parent)
      assert(path.basename(root).startsWith('ledger-ownership-'))
      fs.rmSync(root, { recursive: true })
    })
    const target = path.join(root, 'events.json'), temp = `${target}.${process.pid}.known.tmp`
    const preserved = path.join(root, 'first-writer.tmp')
    fs.writeFileSync(target, 'committed')
    const replace = () => {
      fs.renameSync(temp, preserved)
      fs.writeFileSync(temp, 'other writer', { flag: 'wx' })
    }
    if (scenario === 'name already in use') fs.writeFileSync(temp, 'other writer')
    const run = loadLedgerPrivate('publishFileAtomic', {
      fs, path, process, randomUUID: () => 'known', fsyncDirectoryBestEffort: () => {},
    })
    const beforePublish = () => {
      replace()
      if (scenario === 'another file at cleanup') throw new Error('interrupted')
    }
    assert.throws(() => run(target, 'replacement', { beforePublish }),
      scenario === 'name already in use' ? { code: 'EEXIST' } :
        scenario === 'another file at cleanup' ? /interrupted/ : /temporary file identity changed/)
    assert.equal(fs.readFileSync(target, 'utf8'), 'committed')
    assert.equal(fs.readFileSync(temp, 'utf8'), 'other writer')
    if (scenario !== 'name already in use') assert.equal(fs.readFileSync(preserved, 'utf8'), 'replacement')
  })
}

for(const kind of ['atomic','lock']) for(const scenario of [
  'success','open','write','sync','close','directory','write+close','sync+close',
  'write+unlink','write+exists','null+close','frozen+close','write-eexist',
  ...(kind==='atomic'?['rename','hook']:['existing-lock']),
]) test(`ledger file cleanup ${kind}: ${scenario}`,t=>{
  const parent=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'ledger-cleanup-'))
  t.after(()=>{
    assert.equal(path.dirname(root),parent);assert.equal(fs.realpathSync(root),root)
    assert(path.basename(root).startsWith('ledger-cleanup-'));assert(!fs.lstatSync(root).isSymbolicLink())
    fs.rmSync(root,{recursive:true})
  })
  const target=path.join(root,kind==='atomic'?'events.json':'commit.lock'),calls=[]
  const primary=scenario==='null+close'?null:Object.freeze(Object.assign(new Error('primary '+scenario),{code:scenario==='write-eexist'?'EEXIST':'EIO'}))
  const cleanupError=new Error('secondary cleanup'),identity={source:'private',value:'process-start'}
  const writeFails=['write','write+close','write+unlink','write+exists','null+close','frozen+close','write-eexist'].includes(scenario)
  let temp,probes=0,closed=0
  if(kind==='atomic'||scenario==='existing-lock')fs.writeFileSync(target,'original')
  const io={
    mkdirSync:fs.mkdirSync,
    fstatSync:fs.fstatSync,
    lstatSync:fs.lstatSync,
    openSync(file,flags){calls.push('open');temp=file;if(scenario==='open')throw primary;return fs.openSync(file,flags)},
    writeFileSync(fd,bytes,encoding){calls.push('write');if(writeFails){fs.writeFileSync(fd,'partial');throw primary}fs.writeFileSync(fd,bytes,encoding)},
    fsyncSync(fd){calls.push('sync');if(['sync','sync+close'].includes(scenario))throw primary;fs.fsyncSync(fd)},
    closeSync(fd){calls.push('close');closed++;fs.closeSync(fd);if(scenario==='close')throw primary;if(scenario.endsWith('+close'))throw cleanupError},
    existsSync(file){calls.push('exists');if(scenario==='write+exists')throw cleanupError;return fs.existsSync(file)},
    unlinkSync(file){calls.push('unlink');if(scenario==='write+unlink')throw cleanupError;fs.unlinkSync(file)},
    renameSync(from,to){calls.push('rename');if(scenario==='rename')throw primary;fs.renameSync(from,to)},
  }
  const directorySync=()=>{calls.push('directory');if(scenario==='directory')throw primary}
  const hook=()=>{calls.push('hook');if(scenario==='hook')throw primary}
  const run=loadLedgerPrivate(kind==='atomic'?'publishFileAtomic':'acquireLedgerCommitLock',{
    fs:io,path,process,randomUUID:()=> 'private',fsyncDirectoryBestEffort:directorySync,invokeProgramEventStoreTestHook:hook,
    LEDGER_DIR:root,LEDGER_LOCK_PATH:target,LOCK_TIMEOUT_MS:0,LOCK_RETRY_MS:0,LOCK_WAIT_ARRAY:new Int32Array(new SharedArrayBuffer(4)),projectPath:v=>v,
    probeLedgerCommitLock:()=>{probes++;return {state:'indeterminate',reason:'private-existing-owner'}},
    archiveDeadLedgerCommitLock:()=>{throw new Error('unexpected takeover')},
  })
  let threw=false,actual
  try{if(kind==='atomic')run(target,'replacement',{beforePublish:hook});else run('private-token',Date.now(),identity)}catch(error){threw=true;actual=error}
  assert.equal(threw,scenario!=='success')
  if(scenario==='existing-lock'){
    assert.match(actual.message,/identity is indeterminate/);assert.equal(probes,1)
    assert.equal(fs.readFileSync(target,'utf8'),'original');assert.equal(closed,0);assert(!calls.includes('unlink'));return
  }
  if(threw)assert.equal(actual,primary,'the original failure must survive cleanup')
  assert.equal(probes,0,'an error after own lock creation must not enter contention handling')
  assert.equal(closed,scenario==='open'?0:1,'never retry a possibly consumed descriptor')
  if(kind==='atomic'){
    assert.equal(fs.readFileSync(target,'utf8'),['success','directory'].includes(scenario)?'replacement':'original')
    if(['write+unlink','write+exists'].includes(scenario))assert.equal(fs.readFileSync(temp,'utf8'),'partial')
    else assert.equal(fs.existsSync(temp),false)
  }else if(scenario==='success'){
    const record=JSON.parse(fs.readFileSync(target,'utf8'))
    assert.equal(record.token,'private-token');assert.deepEqual(record.processStartIdentity,identity)
    assert.equal(record.schemaVersion,'ai-painter-program-event-commit-lock-v2');assert.equal(record.pid,process.pid)
  }else if(['write+unlink','write+exists'].includes(scenario))assert.equal(fs.readFileSync(target,'utf8'),'partial')
  else assert.equal(fs.existsSync(target),false)
})

for(const phase of ['success','open','sync','unsupported']) for(const closeFails of [false,true])
test(`ledger directory cleanup ${phase}, close=${closeFails}`,()=>{
  const primary=Object.freeze(Object.assign(new Error('directory failure'),{code:phase==='unsupported'?'EPERM':'EIO'})),secondary=new Error('close failed')
  let closes=0
  const run=loadLedgerPrivate('fsyncDirectoryBestEffort',{fs:{
    openSync:()=>{if(phase==='open')throw primary;return 42},
    fsyncSync:()=>{if(['sync','unsupported'].includes(phase))throw primary},
    closeSync:fd=>{assert.equal(fd,42);closes++;if(closeFails)throw secondary},
  }})
  let actual,threw=false
  try{run('private')}catch(error){threw=true;actual=error}
  assert.equal(closes,phase==='open'?0:1)
  assert.equal(threw,['open','sync'].includes(phase)||closeFails)
  if(threw)assert.equal(actual,['open','sync'].includes(phase)?primary:secondary)
})

for(const scenario of ['new','existing','racing-writer','racing-identical','publish-failure'])
test(`immutable program run preserves original: ${scenario}`,t=>{
  const parent=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'immutable-run-'))
  t.after(()=>{
    assert.equal(path.dirname(root),parent);assert.equal(fs.realpathSync(root),root)
    assert(path.basename(root).startsWith('immutable-run-'));assert(!fs.lstatSync(root).isSymbolicLink())
    fs.rmSync(root,{recursive:true})
  })
  const runPath=path.join(root,'runs','run-id','report.json'),latestPath=path.join(root,'runs','latest.json')
  const record={schemaVersion:'private-run-v1',status:'passed',createdAtUtc:'2026-11-12T00:00:00Z',payload:'candidate'}
  const expected=JSON.stringify(record,null,2)+'\n',original=scenario==='racing-identical'?expected:'original immutable bytes\n',indexed=[]
  fs.mkdirSync(path.dirname(runPath),{recursive:true});fs.writeFileSync(latestPath,'original latest')
  if(scenario==='existing')fs.writeFileSync(runPath,original)
  const failure=Object.freeze(Object.assign(new Error('private publication failed'),{code:'EACCES'}))
  const publish=(operation,from,to)=>{
    if(to===runPath){
      if(scenario==='publish-failure')throw failure
      if(scenario.startsWith('racing-'))fs.writeFileSync(to,original,{flag:'wx'})
    }
    return fs[operation](from,to)
  }
  const io={...fs,renameSync:(from,to)=>publish('renameSync',from,to),linkSync:(from,to)=>publish('linkSync',from,to)}
  const functions=['writeImmutableProgramRun','writeIndexedJson','publishFileAtomic','fsyncDirectoryBestEffort'].map(ledgerFunctionSource)
  const run=new Function('fs','path','ROOT','process','randomUUID','projectPath','indexWrittenArtifact','createHash',`${functions.join('\n')}\nreturn writeImmutableProgramRun;`)(
    io,path,root,process,()=> 'private',v=>path.relative(root,v).replaceAll('\\','/'),(file,id,layer,sha)=>{assert.equal(layer,"hot");assert.equal(sha,createHash("sha256").update(fs.readFileSync(file)).digest("hex"));indexed.push({file,id})},createHash,
  )
  let threw=false,error,result
  try{result=run({root:'runs',runId:'run-id',fileName:'report.json',record,latest:{purpose:'private'}})}catch(caught){threw=true;error=caught}
  assert.equal(threw,scenario!=='new','same-name publication must fail even after the existence precheck')
  assert.deepEqual(fs.readdirSync(path.dirname(runPath)).filter(n=>n.endsWith('.tmp')),[])
  if(scenario==='new'){
    assert.equal(fs.readFileSync(runPath,'utf8'),expected)
    assert.deepEqual(result,{runPath:'runs/run-id/report.json',runRoot:'runs/run-id'})
    const latest=JSON.parse(fs.readFileSync(latestPath,'utf8'))
    assert.equal(latest.runPath,result.runPath);assert.equal(latest.purpose,'private');assert.equal(latest.status,record.status)
    assert.deepEqual(indexed,[{file:runPath,id:'run-id'},{file:latestPath,id:'run-id'}])
  }else{
    assert.equal(fs.readFileSync(latestPath,'utf8'),'original latest');assert.deepEqual(indexed,[])
    if(scenario==='publish-failure'){assert.equal(error,failure);assert.equal(fs.existsSync(runPath),false)}
    else {assert.equal(fs.readFileSync(runPath,'utf8'),original);if(scenario.startsWith('racing-'))assert.equal(error.code,'EEXIST')}
  }
})

test('ledger summary counts supported statuses and preserves the actual last event',()=>{
  const summarize=loadLedgerPrivate('buildLedgerSummary',{})
  assert.deepEqual(summarize([]),emptySummary)
  const events=['running','success','failed','error','blocked','info','success'].map((status,id)=>Object.freeze({...event,id:String(id),status}))
  const actual=summarize(Object.freeze(events))
  assert.deepEqual(actual,{total:7,running:1,success:2,failed:1,error:1,blocked:1,info:1,lastEvent:events.at(-1)})
  assert.equal(actual.lastEvent,events.at(-1))
})

for(const status of ['total','lastEvent','constructor','__proto__','unrecognized','',null,undefined,['success']])
test(`ledger summary ignores unknown status counters: ${JSON.stringify(status)}`,()=>{
  const summarize=loadLedgerPrivate('buildLedgerSummary',{})
  const unknown=Object.freeze({...event,id:'unknown',status}),events=Object.freeze([event,unknown])
  const summary=summarize(events)
  assert.deepEqual(summary,{...emptySummary,total:2,success:1,lastEvent:unknown})
  assert.equal(summary.lastEvent,unknown)
  assert.equal(unknown.status,status)
  assert.equal(Object.getPrototypeOf(summary),Object.prototype)
})

function loadCatalog(Database,filename='private-catalog') {
  return load('src/server/ai-pet-world-storage-catalog.ts',id=>{
    if(id==='node:path')return path
    if(id==='node:fs/promises')return {}
    if(id==='@/server/ai-pet-world-storage')return {aiPetWorldCatalogPath:filename}
    if(id==='node:module')return {createRequire:()=>name=>{assert.equal(name,'node:sqlite');return {DatabaseSync:Database}}}
    throw Error('unexpected dependency '+id)
  })
}

test('invalid training event identities do not open a catalog connection',()=>{
  let opened=0,closed=0
  const catalog=loadCatalog(class {constructor(){opened++};exec(){};close(){closed++}})
  for(const invalid of [{},{id:1,timestamp:event.timestamp},{id:event.id,timestamp:null}])assert.equal(catalog.indexTrainingProcessEvent(invalid),false)
  assert.equal(opened,0);assert.equal(closed,0)
})

test('catalog closes a database whose initialization pragma fails',()=>{
  let closes=0
  const catalog=loadCatalog(class {
    exec(){throw Error('private initialization failure')}
    close(){closes++}
  })
  assert.equal(catalog.readIndexedTrainingProcessLedger(),null)
  assert.equal(closes,1)
})

test('catalog reads counts and latest events from one snapshot during a concurrent insert',t=>{
  const parent=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'training-ledger-snapshot-')),filename=path.join(root,'catalog.sqlite')
  let writer,readers=[]
  t.after(()=>{
    for(const reader of readers)if(reader.isOpen)reader.close()
    if(writer?.isOpen)writer.close()
    assert.equal(path.dirname(root),parent);assert(path.basename(root).startsWith('training-ledger-snapshot-'));assert.equal(fs.realpathSync(root),root);assert(!fs.lstatSync(root).isSymbolicLink());fs.rmSync(root,{recursive:true})
  })
  writer=new DatabaseSync(filename)
  writer.exec('PRAGMA journal_mode=WAL; CREATE TABLE program_events(status TEXT, timestamp_utc TEXT, event_json TEXT)')
  const insert=value=>writer.prepare('INSERT INTO program_events VALUES (?,?,?)').run(value.status,value.timestamp,JSON.stringify(value))
  insert(event)
  let inserted=false,closes=0
  const second={...event,id:'concurrent-event',timestamp:'2026-11-11T00:00:01Z',status:'failed'}
  const catalog=loadCatalog(class {
    constructor(file,options){assert.equal(options.readOnly,true);this.db=new DatabaseSync(file,options);readers.push(this.db)}
    exec(sql){this.db.exec(sql)}
    close(){this.db.close();closes++}
    prepare(sql){const statement=this.db.prepare(sql);return {
      all:(...args)=>{const rows=statement.all(...args);if(sql.includes('GROUP BY')&&!inserted){inserted=true;insert(second)}return rows},
      get:(...args)=>statement.get(...args),
    }}
  },filename)
  const result=catalog.readIndexedTrainingProcessLedger()
  assert.equal(inserted,true);assert.equal(writer.prepare('SELECT COUNT(*) AS count FROM program_events').get().count,2)
  assert.equal(result.summary.total,1);assert.equal(result.summary.success,1);assert.equal(result.summary.failed,0)
  assert.deepEqual(result.events,[event]);assert.deepEqual(result.summary.lastEvent,event);assert.equal(result.updatedAt,event.timestamp)
  assert.equal(closes,1)
})

test('catalog closes the readonly connection and preserves a query error',()=>{
  const failure=Error('private query failure');let closes=0
  const catalog=loadCatalog(class {exec(){};prepare(){throw failure};close(){closes++}})
  assert.throws(()=>catalog.readIndexedTrainingProcessLedger(),error=>error===failure);assert.equal(closes,1)
})

test('training ledger retains genuine empty/missing and valid journal observations',async()=>{
  for(const journal of [undefined,'','\n',JSON.stringify(event)+'\n']){
    const {state}=stateFixture({journal}),result=await state.readTrainingProcessLedger()
    assert.equal(result.integrityStatus,'complete')
    assert.equal(result.integrityError,null)
    assert.equal(result.summary.total,journal?.includes('private-event')?1:0)
  }
})

test('zero-event journal query retains summary and integrity checks without returning all events',async()=>{
  const {state}=stateFixture({journal:JSON.stringify(event)+'\n'}),result=await state.readTrainingProcessLedger(0)
  assert.deepEqual(result.events,[])
  assert.equal(result.summary.total,1);assert.deepEqual(result.summary.lastEvent,event)
  assert.equal(result.updatedAt,event.timestamp);assert.equal(result.integrityStatus,'complete')
  const broken=stateFixture({journal:JSON.stringify(event)+'\n{truncated'})
  assert.equal((await broken.state.readTrainingProcessLedger(0)).integrityStatus,'degraded')
})

test('indexed and journal event limits agree while retaining complete summaries',async()=>{
  const rows=Array.from({length:3},(_,i)=>({...event,id:'event-'+i,timestamp:`2026-11-11T00:00:0${i}Z`}))
  let opened=0,closed=0
  const catalog=loadCatalog(class {
    constructor(){opened++;this.db=new DatabaseSync(':memory:');this.db.exec('CREATE TABLE program_events(status TEXT,timestamp_utc TEXT,event_json TEXT)');const insert=this.db.prepare('INSERT INTO program_events VALUES(?,?,?)');for(const row of rows)insert.run(row.status,row.timestamp,JSON.stringify(row))}
    exec(sql){this.db.exec(sql)}
    prepare(sql){return this.db.prepare(sql)}
    close(){this.db.close();closed++}
  })
  for(const limit of [0,1,2,3,80,Number.MAX_SAFE_INTEGER]){
    const indexed=catalog.readIndexedTrainingProcessLedger(limit)
    const {state}=stateFixture({journal:rows.map(row=>JSON.stringify(row)).join('\n')}),fallback=await state.readTrainingProcessLedger(limit)
    assert.deepEqual(fallback,indexed,'limit='+limit)
    assert.equal(indexed.summary.total,3);assert.deepEqual(indexed.summary.lastEvent,rows[2])
    assert.equal(indexed.events.length,Math.min(limit,3))
  }
  assert.equal(opened,6);assert.equal(closed,6)
})

test('invalid event limits reject before opening SQLite instead of selecting unlimited or partial rows',async()=>{
  let opened=0
  const catalog=loadCatalog(class {constructor(){opened++};exec(){};close(){}})
  const {state,reads}=stateFixture({journal:JSON.stringify(event),indexedReader:catalog.readIndexedTrainingProcessLedger})
  for(const limit of [-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'2',null]){
    assert.throws(()=>catalog.readIndexedTrainingProcessLedger(limit),error=>error instanceof RangeError&&error.message==='training_ledger_limit_invalid')
    await assert.rejects(()=>state.readTrainingProcessLedger(limit),error=>error instanceof RangeError&&error.message==='training_ledger_limit_invalid')
  }
  assert.equal(opened,0);assert(!reads.some(file=>file.endsWith('events.jsonl')))
})

function memoryWriter({failurePhase=null,indexResult=true}={}) {
  const files=new Map(),operations=[],indexedEvents=[],failure=Object.assign(Error('private write failure'),{code:'EIO'})
  const {state}=stateFixture({uuid:()=> 'private-write-identity',recordEvent:value=>{operations.push('index');indexedEvents.push(value);return indexResult},fsOperations:{
    mkdir:async()=>{},
    open:async(file,mode)=>{
      const handle={file,closed:false,synced:false}
      operations.push(['open',file,mode])
      if(mode==='wx')assert(!files.has(file))
      files.set(file,files.get(file)??Buffer.alloc(0))
      return {
        write:async bytes=>{files.set(file,Buffer.concat([files.get(file),bytes.subarray(0,2)]));return {bytesWritten:2,buffer:bytes}},
        writeFile:async bytes=>{
          operations.push(['writeFile',file])
          if(failurePhase==='writeFile')throw failure
          files.set(file,Buffer.concat([files.get(file),bytes]))
        },
        sync:async()=>{if(failurePhase==='sync')throw failure;handle.synced=true;operations.push(['sync',file])},
        close:async()=>{handle.closed=true;operations.push(['close',file])},
      }
    },
    readFile:async file=>{if(!files.has(file))throw Object.assign(Error('absent'),{code:'ENOENT'});return files.get(file).toString('utf8')},
    rename:async(from,to)=>{operations.push(['rename',from,to]);files.set(to,files.get(from));files.delete(from)},
    rm:async file=>{operations.push(['rm',file]);files.delete(file)},
  }})
  return {state,files,operations,indexedEvents,failure}
}

test('training event identity and time belong to the writer, not extra caller properties',async()=>{
  const f=memoryWriter()
  const written=await f.state.appendTrainingProcessEvent({...event,id:'caller-forged',timestamp:'1900-01-01T00:00:00Z'})
  assert.equal(written.id,'private-write-identity')
  assert.notEqual(written.timestamp,'1900-01-01T00:00:00Z')
  assert(Number.isFinite(Date.parse(written.timestamp)))
  assert.deepEqual(f.indexedEvents,[written])
  assert.deepEqual(JSON.parse(f.files.get(f.state.trainingProcessLedgerPath).toString()),written)
})

test('invalid training event payloads never enter the journal, index or latest projection',async()=>{
  for(const invalid of [{status:'invalid'},{runId:null},{kind:42},{title:[]}]){
    const f=memoryWriter(),prior=Buffer.from('prior latest')
    f.files.set(f.state.trainingProcessLedgerLatestPath,prior)
    assert.equal(await f.state.appendTrainingProcessEvent({...event,...invalid}),null)
    assert.equal(f.files.has(f.state.trainingProcessLedgerPath),false)
    assert.deepEqual(f.indexedEvents,[])
    assert.deepEqual(f.files.get(f.state.trainingProcessLedgerLatestPath),prior)
    const marker=JSON.parse(f.files.get(f.state.trainingProcessLedgerDegradedPath).toString())
    assert.equal(marker.error,'training_ledger_event_invalid')
  }
})

test('training journal and index use the same validated serialized event',async()=>{
  const bad=memoryWriter()
  assert.equal(await bad.state.appendTrainingProcessEvent({...event,toJSON(){return {...event,id:'serialized-forgery'}}}),null)
  assert.equal(bad.files.has(bad.state.trainingProcessLedgerPath),false)
  assert.deepEqual(bad.indexedEvents,[])
  const good=memoryWriter()
  const written=await good.state.appendTrainingProcessEvent({...event,toJSON(){return {...event,id:this.id,timestamp:this.timestamp,title:'serialized-title'}}})
  assert(written);assert.equal(written.title,'serialized-title')
  assert.equal('toJSON' in written,false)
  assert.deepEqual(good.indexedEvents,[written])
  assert.deepEqual(JSON.parse(good.files.get(good.state.trainingProcessLedgerPath).toString()),written)
})

test('atomic training state stores the complete JSON before sync, close and rename despite short-write handles',async()=>{
  const f=memoryWriter(),value={status:'idle',action:null,currentStep:null,startedAt:null,finishedAt:null,error:null}
  await f.state.writeTrainingControlState(value)
  assert.deepEqual(JSON.parse(f.files.get(f.state.trainingControlStatePath).toString()),value)
  assert.deepEqual(f.operations.filter(Array.isArray).map(row=>row[0]),['open','writeFile','sync','close','rename'])
})

test('training event journal is complete before indexing and latest projection',async()=>{
  const f=memoryWriter(),{id,timestamp,...input}=event;void id;void timestamp
  const written=await f.state.appendTrainingProcessEvent(input)
  assert(written)
  assert.deepEqual(JSON.parse(f.files.get(f.state.trainingProcessLedgerPath).toString()),written)
  const index=f.operations.indexOf('index')
  assert(index>0)
  assert.deepEqual(f.operations[index-1],['close',f.state.trainingProcessLedgerPath])
  const latest=JSON.parse(f.files.get(f.state.trainingProcessLedgerLatestPath).toString())
  assert.equal(latest.summary.total,1)
  assert.equal(latest.integrityStatus,'complete')
})

test('rejected training event indexing preserves the journal and prior projection and records degradation',async()=>{
  const f=memoryWriter({indexResult:false}),prior=Buffer.from('prior projection'),{id,timestamp,...input}=event;void id;void timestamp
  f.files.set(f.state.trainingProcessLedgerLatestPath,prior)
  assert.equal(await f.state.appendTrainingProcessEvent(input),null)
  const written=JSON.parse(f.files.get(f.state.trainingProcessLedgerPath).toString())
  assert.equal(written.id,'private-write-identity');assert.equal(written.title,event.title)
  assert.deepEqual(f.files.get(f.state.trainingProcessLedgerLatestPath),prior)
  const marker=[...f.files.entries()].find(([file])=>file.endsWith('degraded.json'))
  assert(marker)
  const degraded=JSON.parse(marker[1].toString())
  assert.equal(degraded.eventId,written.id);assert.equal(degraded.error,'training_ledger_index_unavailable')
  const observed=await f.state.readTrainingProcessLedger()
  assert.equal(observed.integrityStatus,'degraded');assert.equal(observed.summary.total,1)
})

test('training state write and sync failures preserve the original target and close the temporary handle',async()=>{
  for(const failurePhase of ['writeFile','sync']){
    const f=memoryWriter({failurePhase}),original=Buffer.from('original state')
    f.files.set(f.state.trainingControlStatePath,original)
    await assert.rejects(f.state.writeTrainingControlState({status:'idle'}),error=>error===f.failure)
    assert.deepEqual(f.files.get(f.state.trainingControlStatePath),original)
    assert(f.operations.some(row=>Array.isArray(row)&&row[0]==='close'))
    assert(!f.operations.some(row=>Array.isArray(row)&&['rename','rm'].includes(row[0])))
    assert.equal(f.files.size,2,'failed temporary evidence remains available')
  }
})

test('malformed or unreadable training journal is degraded instead of a complete empty ledger',async()=>{
  for(const journal of ['{broken',JSON.stringify(event)+'\n{truncated', 'null\n','[]\n','{"status":"not-a-status"}\n',Object.assign(Error('private permission failure'),{code:'EACCES'})]){
    const {state}=stateFixture({journal}),result=await state.readTrainingProcessLedger()
    assert.equal(result.integrityStatus,'degraded')
    assert.match(result.integrityError,/^training_ledger_/)
    assert.deepEqual(result.events,[])
  }
})

test('unreadable or invalid degraded markers cannot erase a known integrity problem',async()=>{
  for(const marker of ['{broken','null','[]','{}',Object.assign(Error('private IO failure'),{code:'EIO'})]){
    const {state}=stateFixture({journal:JSON.stringify(event),marker}),result=await state.readTrainingProcessLedger()
    assert.equal(result.integrityStatus,'degraded')
    assert.match(result.integrityError,/^training_ledger_/)
    assert.equal(result.summary.total,1)
  }
})

test('indexed integrity failures survive the training ledger adapter',async()=>{
  const indexed={schemaVersion:'ai-painter-training-process-ledger-v1',updatedAt:event.timestamp,events:[event],summary:{...emptySummary,total:2,success:2,lastEvent:event},integrityStatus:'degraded',integrityError:'training_ledger_index_event_invalid'}
  const {state,reads}=stateFixture({indexed}),result=await state.readTrainingProcessLedger()
  assert.equal(result.integrityStatus,'degraded')
  assert.equal(result.integrityError,'training_ledger_index_event_invalid')
  assert.equal(result.summary.total,2)
  assert.deepEqual(result.events,[event])
  assert(!reads.some(file=>file.endsWith('events.jsonl')))
})

for(const limit of [0,80])for(const [label,lastEvent]of [
  ['malformed',{}],['invalid status',{...event,status:'not-a-status'}],['missing',null],
])test(`indexed summary rejects ${label} latest event with limit ${limit}`,async()=>{
  const indexed={schemaVersion:'ai-painter-training-process-ledger-v1',updatedAt:event.timestamp,
    events:limit===0?[]:[event],summary:{...emptySummary,total:2,success:2,lastEvent},
    integrityStatus:'complete',integrityError:null}
  const original=structuredClone(indexed),{state,reads}=stateFixture({indexed})
  const result=await state.readTrainingProcessLedger(limit)
  assert.equal(result.integrityStatus,'degraded')
  assert.equal(result.integrityError,'training_ledger_event_invalid')
  assert.equal(result.summary.lastEvent,null)
  assert.equal(result.summary.total,2)
  assert.equal(result.updatedAt,event.timestamp)
  assert.deepEqual(result.events,limit===0?[]:[event])
  assert.deepEqual(indexed,original,'projection must not mutate indexed evidence')
  assert(!reads.some(file=>file.endsWith('events.jsonl')),'invalid indexed evidence is not replaced by journal fallback')
})

test('invalid indexed latest event does not hide an existing degradation reason',async()=>{
  const indexed={schemaVersion:'ai-painter-training-process-ledger-v1',updatedAt:event.timestamp,
    events:[],summary:{...emptySummary,total:1,success:1,lastEvent:{}},
    integrityStatus:'degraded',integrityError:'training_ledger_index_event_invalid'}
  const {state}=stateFixture({indexed}),result=await state.readTrainingProcessLedger(0)
  assert.equal(result.integrityStatus,'degraded')
  assert.equal(result.integrityError,indexed.integrityError)
  assert.equal(result.summary.lastEvent,null)
})

test('catalog retains valid rows, reports invalid JSON or statuses and closes its readonly database',()=>{
  for(const [invalid,status] of [[null,'success'],['{broken','success'],['null','success'],['[]','success'],[null,'toString'],[null,'unexpected']]){
    let closes=0
    const second={...event,id:'second-event'},payload=invalid??JSON.stringify(second)
    const catalog=load('src/server/ai-pet-world-storage-catalog.ts',id=>{
      if(id==='node:path')return path
      if(id==='node:fs/promises')return {}
      if(id==='@/server/ai-pet-world-storage')return {aiPetWorldCatalogPath:'private-catalog'}
      if(id==='node:module')return {createRequire:()=>name=>{
        assert.equal(name,'node:sqlite')
        return {DatabaseSync:class {
          constructor(file,options){assert.equal(file,path.toNamespacedPath('private-catalog'));assert.equal(options.readOnly,true)}
          exec(sql){assert(['PRAGMA busy_timeout=5000','BEGIN','COMMIT'].includes(sql))}
          close(){closes++}
          prepare(sql){return {
            all:()=>sql.includes('GROUP BY')?[{status,count:2}]:[{event_json:JSON.stringify(event)},{event_json:payload}],
            get:()=>sql.includes('COUNT(*)')?{count:2}:{timestamp_utc:event.timestamp,event_json:payload},
          }}
        }}
      }}
      throw Error('unexpected dependency '+id)
    })
    const result=catalog.readIndexedTrainingProcessLedger()
    assert.equal(result.integrityStatus,invalid||status!=='success'?'degraded':'complete')
    assert.equal(result.integrityError,invalid?'training_ledger_index_event_invalid':status!=='success'?'training_ledger_index_status_invalid':null)
    assert.deepEqual(result.events,invalid?[event]:[event,second])
    assert.equal(result.summary.total,2)
    assert.deepEqual(result.summary.lastEvent,invalid?null:second)
    assert.equal(Object.hasOwn(result.summary,'toString'),false)
    assert.equal(closes,1)
  }
})

for (const phase of ['write', 'sync', 'close', 'directory']) for (const replacement of ['none', 'file', 'directory']) {
  test(`ledger failed lock cleanup retains current owner: ${phase}/${replacement}`, t => {
    const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'ledger-lock-owner-'))
    t.after(() => {
      assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('ledger-lock-owner-'))
      assert.equal(fs.realpathSync(root), root); assert(!fs.lstatSync(root).isSymbolicLink())
      fs.rmSync(root, { recursive: true })
    })
    const file = path.join(root, 'commit.lock'), original = path.join(root, 'original.lock')
    const primary = Object.freeze(Object.assign(new Error('private initialization failed'), { code: 'EIO' }))
    let closes = 0, deletes = 0, probes = 0, originalBytes
    const io = {
      ...fs,
      writeFileSync(fd, bytes, encoding) { fs.writeFileSync(fd, phase === 'write' ? 'partial-original' : bytes, encoding); if (phase === 'write') throw primary },
      fsyncSync(fd) { if (phase === 'sync') throw primary; fs.fsyncSync(fd) },
      closeSync(fd) {
        closes++; fs.closeSync(fd)
        if (replacement !== 'none') {
          originalBytes = fs.readFileSync(file)
          fs.renameSync(file, original)
          if (replacement === 'file') fs.writeFileSync(file, originalBytes, { flag: 'wx' })
          else fs.mkdirSync(file)
        }
        if (phase === 'close') throw primary
      },
      unlinkSync(target) { deletes++; fs.unlinkSync(target) },
    }
    const run = loadLedgerPrivate('acquireLedgerCommitLock', {
      fs: io, process, LEDGER_DIR: root, LEDGER_LOCK_PATH: file,
      fsyncDirectoryBestEffort() { if (phase === 'directory') throw primary },
      probeLedgerCommitLock() { probes++; throw new Error('unexpected lock takeover') },
      archiveDeadLedgerCommitLock() { throw new Error('unexpected lock archive') },
      LOCK_TIMEOUT_MS: 0, LOCK_RETRY_MS: 0, LOCK_WAIT_ARRAY: new Int32Array(new SharedArrayBuffer(4)), projectPath: value => value,
    })
    assert.throws(() => run('private-token', Date.now(), { source: 'private', value: 'identity' }), error => error === primary)
    assert.equal(closes, 1); assert.equal(probes, 0)
    assert.equal(deletes, replacement === 'none' ? 1 : 0)
    if (replacement === 'none') assert(!fs.existsSync(file))
    else {
      assert.deepEqual(fs.readFileSync(original), originalBytes)
      if (replacement === 'file') assert.deepEqual(fs.readFileSync(file), originalBytes)
      else assert(fs.statSync(file).isDirectory())
    }
  })
}

for (const scenario of ['identity-unavailable', 'lstat-unavailable', 'symbolic-link', 'different-device']) {
  test(`ledger cleanup requires verified plain file identity: ${scenario}`, () => {
    const primary = new Error('private write failure'), cleanup = new Error('private identity failure')
    let closed = 0, deleted = 0
    const io = {
      openSync: () => 0,
      fstatSync() { if (scenario === 'identity-unavailable') throw primary; return { ino: 1, dev: 1 } },
      writeFileSync() { throw primary },
      closeSync(fd) { assert.equal(fd, 0); closed++ },
      existsSync: () => true,
      lstatSync() { if (scenario === 'lstat-unavailable') throw cleanup; return { ino: 1, dev: scenario === 'different-device' ? 2 : 1, isFile: () => true, isSymbolicLink: () => scenario === 'symbolic-link' } },
      unlinkSync() { deleted++ },
    }
    const run = loadLedgerPrivate('acquireLedgerCommitLock', { fs: io, process, LEDGER_LOCK_PATH: 'private.lock' })
    assert.throws(() => run('private', Date.now(), {}), error => error === primary)
    assert.equal(closed, 1); assert.equal(deleted, 0)
  })
}

for (const scenario of ['unchanged', 'replacement', 'changed-record', 'missing', 'directory', 'missing-identity', 'missing-record', 'malformed',
  'read-denied', 'read-io', 'stat-denied', 'stat-io', 'rename-denied', 'rename-io', 'symlink', 'active-probe', 'missing-probe']) {
  test(`stale ledger lock archive rechecks its snapshot: ${scenario}`, t => {
    const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'ledger-stale-owner-'))
    t.after(() => {
      assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('ledger-stale-owner-'))
      assert.equal(fs.realpathSync(root), root); assert(!fs.lstatSync(root).isSymbolicLink())
      fs.rmSync(root, { recursive: true })
    })
    const file = path.join(root, 'commit.lock'), held = path.join(root, 'held.lock'), archive = path.join(root, 'archive')
    for (const target of [file, held, archive]) assert.equal(path.dirname(path.resolve(target)), root)
    const record = { token: 'original-token', pid: 123, processStartIdentity: { value: 'original-process' }, createdAtUtc: '2026-01-01T00:00:00Z' }
    const bytes = JSON.stringify(record)
    fs.writeFileSync(file, bytes, { flag: 'wx' })
    const probe = { state: 'dead', reason: 'private-dead-process', stat: fs.statSync(file, { bigint: true }), record }
    if (scenario === 'replacement' || scenario === 'directory') {
      fs.renameSync(file, held)
      if (scenario === 'replacement') fs.writeFileSync(file, bytes, { flag: 'wx' })
      else fs.mkdirSync(file)
    }
    if (scenario === 'changed-record') fs.writeFileSync(file, JSON.stringify({ ...record, token: 'new-owner' }))
    if (scenario === 'missing') fs.unlinkSync(file)
    if (scenario === 'malformed') fs.writeFileSync(file, '{unfinished')
    if (scenario === 'missing-identity') delete probe.stat
    if (scenario === 'missing-record') delete probe.record
    if (scenario === 'active-probe') probe.state = 'active'
    if (scenario === 'missing-probe') probe.lockMissing = true
    const failure = Object.assign(new Error('private '+scenario), { code: scenario.endsWith('denied') ? 'EACCES' : 'EIO' })
    let moves = 0
    const io = {
      ...fs,
      lstatSync(target, options) {
        if (scenario.startsWith('stat-')) throw failure
        const stat = fs.lstatSync(target, options)
        if (scenario === 'symlink') stat.isSymbolicLink = () => true
        return stat
      },
      readFileSync(target, encoding) { if (scenario.startsWith('read-')) throw failure; return fs.readFileSync(target, encoding) },
      renameSync(from, to) { if (scenario.startsWith('rename-')) throw failure; moves++; fs.renameSync(from, to) },
    }
    const run = loadLedgerPrivate('archiveDeadLedgerCommitLock', {
      fs: io, path, LEDGER_LOCK_PATH: file, LEDGER_DIR: root, LEDGER_LOCK_ARCHIVE_DIR: archive,
      randomUUID: () => 'private-uuid', fsyncDirectoryBestEffort() {}, isDeepStrictEqual,
    })
    if (scenario.endsWith('-io')) assert.throws(() => run(probe), error => error === failure)
    else if (['active-probe', 'missing-probe'].includes(scenario)) assert.throws(() => run(probe), /only a dead bound process lock/)
    else assert.equal(run(probe), scenario === 'unchanged')
    assert.equal(moves, scenario === 'unchanged' ? 1 : 0)
    const archivedFiles = fs.existsSync(archive) ? fs.readdirSync(archive) : []
    assert.equal(archivedFiles.length, scenario === 'unchanged' ? 1 : 0)
    if (scenario === 'unchanged') assert.equal(fs.readFileSync(path.join(archive, archivedFiles[0]), 'utf8'), bytes)
    else if (scenario !== 'missing') {
      assert(fs.existsSync(file))
      if (scenario === 'replacement') assert.equal(fs.readFileSync(file, 'utf8'), bytes)
      if (scenario === 'changed-record') assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).token, 'new-owner')
    }
  })
}

for (const kind of ['atomic', 'journal']) for (const phase of ['success', 'open', 'write', 'sync', 'close', 'write+close', 'sync+close', 'null+close', 'frozen+close'])
test(`training persistence ${kind} handles ${phase} before publishing`, async () => {
  const primary = phase === 'null+close' ? null : Object.freeze(new Error(`primary ${phase}`))
  const secondary = new Error('secondary close failure')
  const files = new Map(), calls = [], indexed = []
  let serial = 0, target
  const failWrite = ['write', 'write+close', 'null+close', 'frozen+close'].includes(phase)
  const {state} = stateFixture({uuid: () => `close-fixture-${++serial}`, recordEvent: value => { indexed.push(value); return true }, fsOperations: {
    mkdir: async () => {},
    open: async (file, mode) => {
      const affected = kind === 'journal' ? file === state.trainingProcessLedgerPath : file.startsWith(target + '.')
      if (affected) { calls.push('open'); if (phase === 'open') throw primary }
      if (mode === 'wx') assert(!files.has(file))
      files.set(file, files.get(file) ?? Buffer.alloc(0))
      return {
        writeFile: async bytes => {
          if (affected) { calls.push('write'); if (failWrite) { files.set(file, Buffer.from('partial')); throw primary } }
          files.set(file, Buffer.concat([files.get(file), bytes]))
        },
        sync: async () => { if (affected) { calls.push('sync'); if (['sync', 'sync+close'].includes(phase)) throw primary } },
        close: async () => { if (affected) { calls.push('close'); if (phase === 'close') throw primary; if (phase.endsWith('+close')) throw secondary } },
      }
    },
    rename: async (from, to) => { if (to === target) calls.push('rename'); files.set(to, files.get(from)); files.delete(from) },
    rm: async file => { calls.push('remove'); files.delete(file) },
    readFile: async file => { if (!files.has(file)) throw Object.assign(new Error('absent'), {code:'ENOENT'}); return files.get(file).toString('utf8') },
  }})
  target = kind === 'atomic' ? state.trainingControlStatePath : state.trainingProcessLedgerLatestPath
  const original = Buffer.from('original state'), value = {private:'candidate'}
  files.set(target, original)
  if (kind === 'atomic') {
    if (phase === 'success') await state.writeJsonAtomic(target, value)
    else await assert.rejects(state.writeJsonAtomic(target, value), error => {
      if (phase.endsWith('+close')) { assert(error instanceof AggregateError); assert.deepEqual(error.errors, [primary, secondary]); assert.equal(error.cause, primary) }
      else assert.equal(error, primary)
      return true
    })
    if (phase === 'success') assert.deepEqual(JSON.parse(files.get(target).toString()), value)
    else {
      assert.deepEqual(files.get(target), original)
      if (phase !== 'open') assert([...files.keys()].some(file => file.startsWith(target + '.') && file.endsWith('.tmp')), 'failed temp evidence remains')
    }
  } else {
    const result = await state.appendTrainingProcessEvent(event)
    if (phase === 'success') { assert(result); assert.equal(indexed.length, 1); assert.equal(JSON.parse(files.get(target)).summary.total, 1) }
    else {
      assert.equal(result, null); assert.deepEqual(indexed, []); assert.deepEqual(files.get(target), original)
      const marker = JSON.parse(files.get(state.trainingProcessLedgerDegradedPath))
      assert.equal(marker.status, 'degraded')
      assert(marker.error.includes(primary === null ? 'null' : primary.message))
      if (phase.endsWith('+close')) assert(marker.error.includes(secondary.message))
      if (phase !== 'open') assert(files.has(state.trainingProcessLedgerPath), 'failed journal remains')
    }
  }
  assert.equal(calls.filter(value => value === 'close').length, phase === 'open' ? 0 : 1)
  assert.equal(calls.includes('rename'), phase === 'success')
  assert(!calls.includes('remove'))
})

for(const replacement of [false,true])test(`ledger cleanup distinguishes exact file IDs beyond Number precision: replacement=${replacement}`,()=>{
  const originalId=9007199254740992n,currentId=originalId+(replacement?1n:0n),primary=new Error('private write failed')
  assert.equal(Number(originalId),Number(currentId),'fixture deliberately rounds distinct IDs to the same Number')
  let deleted=0,closed=0
  const stat=(ino,options)=>({ino:options?.bigint?ino:Number(ino),dev:options?.bigint?1n:1,isFile:()=>true,isSymbolicLink:()=>false})
  const run=loadLedgerPrivate('acquireLedgerCommitLock',{fs:{openSync:()=>0,fstatSync:(_fd,options)=>stat(originalId,options),writeFileSync(){throw primary},closeSync(){closed++},existsSync:()=>true,lstatSync:(_file,options)=>stat(currentId,options),unlinkSync(){deleted++}},process,LEDGER_LOCK_PATH:'private.lock'})
  assert.throws(()=>run('private',Date.now(),{}),e=>e===primary);assert.equal(closed,1);assert.equal(deleted,replacement?0:1)
})

for(const replacement of [false,true])test(`ledger dead-owner archive retains exact file IDs: replacement=${replacement}`,()=>{
  const originalId=9007199254740992n,currentId=originalId+(replacement?1n:0n),record={token:'same-token',createdAtUtc:'2020-01-01T00:00:00Z'}
  assert.equal(Number(originalId),Number(currentId))
  const stat=(ino,options)=>({ino:options?.bigint?ino:Number(ino),dev:options?.bigint?1n:1,mtimeMs:options?.bigint?1n:1,isFile:()=>true,isSymbolicLink:()=>false})
  const probe=loadLedgerPrivate('probeLedgerCommitLock',{fs:{statSync:(_file,options)=>stat(originalId,options),readFileSync:()=>JSON.stringify(record)},LEDGER_LOCK_PATH:'private.lock',isValidLedgerLockRecord:()=>true,probeBoundProcessStartIdentity:()=>({state:'dead',reason:'private'}),MALFORMED_LOCK_GRACE_MS:1000,DEAD_PROCESS_CONFIRMATION_GRACE_MS:1000})()
  let renamed=0
  const run=loadLedgerPrivate('archiveDeadLedgerCommitLock',{fs:{lstatSync:(_file,options)=>stat(currentId,options),readFileSync:()=>JSON.stringify(record),mkdirSync(){},renameSync(){renamed++}},path,LEDGER_LOCK_PATH:'private.lock',LEDGER_LOCK_ARCHIVE_DIR:'private-archive',LEDGER_DIR:'private',randomUUID:()=> 'private',fsyncDirectoryBestEffort(){},isDeepStrictEqual})
  assert.equal(run(probe),!replacement);assert.equal(renamed,replacement?0:1);assert.equal(typeof probe.stat.ino,'bigint')
})

test('exact ledger stat preserves recent malformed-lock grace without BigInt arithmetic errors',()=>{
  let requested
  const run=loadLedgerPrivate('probeLedgerCommitLock',{fs:{statSync(_file,options){requested=options;return{mtimeMs:options?.bigint?BigInt(Date.now()):Date.now()}},readFileSync(){throw new SyntaxError('partial fixture')}},LEDGER_LOCK_PATH:'private.lock',MALFORMED_LOCK_GRACE_MS:10000})
  assert.equal(run().reason,'lock_initialization_in_progress');assert.equal(requested.bigint,true)
})
