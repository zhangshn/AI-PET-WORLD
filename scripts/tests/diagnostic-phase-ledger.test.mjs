import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import ts from 'typescript'
import {readDiagnosticPhaseRecord} from '../lib/diagnostic-phase-ledger.mjs'
import {loadPhase as diagnostic} from '../lib/ai-painter-diagnostic-shadow-v1.mjs'
import {loadPhase as endpointGradient} from '../lib/ai-painter-endpoint-gradient-shadow-v1.mjs'
import {loadPhase as pairedSampling} from '../lib/ai-painter-paired-sampling-shadow-v1.mjs'
import {loadPhase as periodicLayer} from '../lib/ai-painter-periodic-layer-shadow-v1.mjs'
import {loadPhase as rgbComposition} from '../lib/ai-painter-rgb-composition-shadow-v1.mjs'
import {loadPhase as trainingResult} from '../lib/ai-painter-training-result-shadow-v1.mjs'

const targets=['diagnostic','endpoint-gradient','paired-sampling','periodic-layer','rgb-composition','training-result']
const phaseReaders={diagnostic,'endpoint-gradient':endpointGradient,'paired-sampling':pairedSampling,'periodic-layer':periodicLayer,'rgb-composition':rgbComposition,'training-result':trainingResult}
const digest=b=>crypto.createHash('sha256').update(b).digest('hex')
const parse=file=>ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
function declaration(tree,name){const node=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert(node);return node.getText(tree).replace('export function','function')}
const helperFile='scripts/lib/diagnostic-phase-ledger.mjs',helper=declaration(parse(helperFile),'readDiagnosticPhaseRecord')
for(const faults of [[],['open'],['prepare'],['query'],['close'],['prepare','close'],['query','close'],['empty'],['duplicate'],['empty','close'],['duplicate','close']]){
  test(`readonly ledger ${faults.join('+')||'success'} preserves query and close failures`,()=>{
    const calls=[],errors=new Map(faults.map(s=>[s,new Error('fixture:'+s)])),root=path.resolve('private-phase-ledger'),row={logical_path:'phase-evidence/preflight-attempt-0.json',sha256:'private'}
    const stage=s=>{calls.push(s);if(errors.has(s))throw errors.get(s)}
    class Database {
      constructor(file,options){assert.equal(file,path.join(root,'execution.sqlite'));assert.deepEqual(options,{readOnly:true});stage('open')}
      prepare(sql){assert.equal(sql,'SELECT logical_path, sha256 FROM artifacts WHERE package_identity=? AND phase=?');stage('prepare');return {all:(identity,phase)=>{assert.equal(identity,'package-a');assert.equal(phase,'preflight');stage('query');return faults.includes('empty')?[]:faults.includes('duplicate')?[row,row]:[row]}}}
      close(){stage('close')}
    }
    const read=new Function('DatabaseSync','path','assert',helper+';return readDiagnosticPhaseRecord')(Database,path,assert)
    let result,failure;try{result=read(root,'package-a','preflight')}catch(error){failure=error}
    if(!faults.length)assert.equal(result,row)
    else{
      assert.equal(result,undefined)
      if(faults.length>1){assert(failure instanceof AggregateError);assert.equal(failure.errors.length,2);assert.equal(failure.cause,failure.errors[0]);assert.equal(failure.errors[1],errors.get('close'));failure=failure.errors[0]}
      if(faults.some(s=>s==='empty'||s==='duplicate'))assert.match(failure.message,/one preflight ledger artifact required/)
      else assert.equal(failure,errors.get(faults[0]))
    }
    const expected=['open'];if(!faults.includes('open')){expected.push('prepare');if(!faults.includes('prepare'))expected.push('query');expected.push('close')}assert.deepEqual(calls,expected)
  })
}

function temporary(t){const parent=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'diagnostic-ledger-test-'));t.after(()=>{assert.equal(path.dirname(root),parent);assert(path.basename(root).startsWith('diagnostic-ledger-test-'));fs.rmSync(root,{recursive:true})});return root}
test('readonly ledger never creates an absent database',t=>{const root=temporary(t);assert.throws(()=>readDiagnosticPhaseRecord(root,'package-a','preflight'));assert.equal(fs.existsSync(path.join(root,'execution.sqlite')),false)})

for(const name of targets){
  const file=`scripts/lib/ai-painter-${name}-shadow-v1.mjs`,tree=parse(file)
  for (const mode of ['ok','phase','ledger','path','envelope-sha','json','artifact-path','artifact-sha','status']) {
    test(`${name}: phase evidence retains ${mode} validation`, t => {
      const root = temporary(t)
      const execution = path.join(root, 'execution')
      const envelopeName = 'phase-evidence/preflight-attempt-0.json'
      const artifactName = 'outputs/preflight.json'
      const artifactPath = path.join(root, artifactName)
      const envelopePath = path.join(execution, envelopeName)
      fs.mkdirSync(path.dirname(envelopePath), {recursive: true})
      fs.mkdirSync(path.dirname(artifactPath))
      const artifact = Buffer.from('{"value":1}')
      const binding = {
        path: mode === 'artifact-path' ? 'outputs/other.json' : artifactName,
        sha256: mode === 'artifact-sha' ? '0'.repeat(64) : digest(artifact),
      }
      const status = mode === 'status' ? 'failed' : 'passed'
      const envelope = mode === 'json' ? Buffer.from('{') : Buffer.from(JSON.stringify({result: {status, artifact: binding}}))
      fs.writeFileSync(envelopePath, envelope)
      fs.writeFileSync(artifactPath, artifact)
      const db = new DatabaseSync(path.join(execution, 'execution.sqlite'))
      try {
        db.exec('CREATE TABLE artifacts(package_identity TEXT, phase TEXT, logical_path TEXT, sha256 TEXT)')
        db.prepare('INSERT INTO artifacts VALUES(?,?,?,?)').run('package-a', 'preflight',
          mode === 'path' ? '../escape.json' : envelopeName, mode === 'envelope-sha' ? '0'.repeat(64) : digest(envelope))
      } finally {
        db.close()
      }

      const queryError = new Error('fixture query failure')
      const prepare = DatabaseSync.prototype.prepare
      const queries = t.mock.method(DatabaseSync.prototype, 'prepare', function(sql) {
        if (mode === 'ledger') throw queryError
        return prepare.call(this, sql)
      })
      const reads = t.mock.method(fs, 'readFileSync')
      const load = () => phaseReaders[name]({projectRoot: root, executionRoot: execution,
        packageIdentity: 'package-a', outputRoot: 'outputs'}, mode === 'phase' ? 'unknown' : 'preflight')
      const rejectsStatus = mode === 'status' && ['endpoint-gradient','rgb-composition'].includes(name)
      const failures = {
        phase: /unknown phase/, ledger: error => error === queryError, path: /escape\.json/,
        'envelope-sha': /phase evidence differs/, json: SyntaxError, 'artifact-path': /other\.json/,
        'artifact-sha': /evidence hash mismatch/, status: /upstream phase did not pass/,
      }
      try {
        if (mode === 'ok' || (mode === 'status' && !rejectsStatus)) assert.deepEqual(load(), {value: 1})
        else assert.throws(load, failures[mode])
        assert.equal(queries.mock.callCount(), mode === 'phase' ? 0 : 1)
        const expectedReads = []
        if (!['phase','ledger','path'].includes(mode)) expectedReads.push(envelopePath)
        if (['ok','artifact-sha'].includes(mode) || (mode === 'status' && !rejectsStatus)) expectedReads.push(artifactPath)
        assert.deepEqual(reads.mock.calls.map(call => call.arguments[0]), expectedReads)
      } finally {
        reads.mock.restore()
        queries.mock.restore()
      }
    })
  }
  test(`${name}: phase helper is included in request source receipts`,()=>{
    assert(tree.statements.filter(ts.isImportDeclaration).some(n=>n.moduleSpecifier.text==='./diagnostic-phase-ledger.mjs'))
    const lists=[];function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='files'&&ts.isArrayLiteralExpression(n.initializer))lists.push(n.initializer);ts.forEachChild(n,visit)}visit(tree)
    assert.equal(lists.length,1);assert.equal(lists[0].elements.filter(e=>ts.isStringLiteral(e)&&e.text===helperFile).length,1)
  })
  test(`${name}: actual SQLite and adapter enforce package, phase, envelope and artifact identity`,t=>{
    const root=temporary(t),execution=path.join(root,'execution');fs.mkdirSync(path.join(execution,'phase-evidence'),{recursive:true});fs.mkdirSync(path.join(root,'outputs'))
    const artifact=Buffer.from('{"value":1}'),artifactPath=path.join(root,'outputs/preflight.json'),envelope=Buffer.from(JSON.stringify({result:{status:'passed',artifact:{path:'outputs/preflight.json',sha256:digest(artifact)}}})),envelopePath=path.join(execution,'phase-evidence/preflight-attempt-0.json')
    fs.writeFileSync(artifactPath,artifact);fs.writeFileSync(envelopePath,envelope)
    const database=new DatabaseSync(path.join(execution,'execution.sqlite'))
    try{database.exec('CREATE TABLE artifacts(package_identity TEXT,phase TEXT,logical_path TEXT,sha256 TEXT)');const insert=database.prepare('INSERT INTO artifacts VALUES(?,?,?,?)');insert.run('package-a','preflight','phase-evidence/preflight-attempt-0.json',digest(envelope));insert.run('package-b','preflight','wrong-path','wrong-hash');insert.run('package-a','review','wrong-path','wrong-hash')}finally{database.close()}
    const loadPhase=phaseReaders[name],context={projectRoot:root,executionRoot:execution,packageIdentity:'package-a',outputRoot:'outputs'}
    assert.deepEqual(loadPhase(context,'preflight'),{value:1});assert.throws(()=>loadPhase({...context,packageIdentity:'missing'},'preflight'),/one preflight ledger artifact required/)
    fs.writeFileSync(envelopePath,'tampered envelope');assert.throws(()=>loadPhase(context,'preflight'),/phase evidence differs/);fs.writeFileSync(envelopePath,envelope)
    fs.writeFileSync(artifactPath,'{"value":2}');assert.throws(()=>loadPhase(context,'preflight'),/evidence hash mismatch/)
  })
}
