import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import {writeExclusiveEvidence} from '../lib/exclusive-evidence-write.mjs'

const targets = ['decode1-entry-weight-quality', 'ecology-decode1-quality', 'ecology-quality',
  'ecology-failure-capture', 'ecology-terrain-detail-quality', 'object-support-structure-quality']
const helperFile = 'scripts/lib/exclusive-evidence-write.mjs'
const tree = ts.createSourceFile(helperFile, fs.readFileSync(helperFile,'utf8'), ts.ScriptTarget.Latest, true)
const helper = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'writeExclusiveEvidence').getText(tree).replace('export function','function')
function keeperImplementation(file) {
  const source = fs.readFileSync(file, 'utf8')
  if (source.includes('const notify=inside(')) return source
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const binding = parsed.statements.find(n => ts.isImportDeclaration(n)
    && n.moduleSpecifier.text === './cpu-registry-fixture-keeper.mjs')
  assert(binding?.importClause?.namedBindings?.elements.some(n => n.name.text === 'createCpuRegistryFixtureKeeper'))
  const declaration = parsed.statements.filter(ts.isVariableStatement)
    .flatMap(n => [...n.declarationList.declarations]).find(n => n.name.getText(parsed) === 'CpuRegistryFixtureKeeper')
  assert(ts.isCallExpression(declaration?.initializer))
  assert.equal(declaration.initializer.expression.getText(parsed), 'createCpuRegistryFixtureKeeper')
  return fs.readFileSync('scripts/lib/cpu-registry-fixture-keeper.mjs', 'utf8')
}
for (const name of targets) {
  const file = `scripts/lib/ai-painter-${name}-owned-native-v1.mjs`, source = keeperImplementation(file)
  const start = source.indexOf('const notify=inside('), end = source.indexOf('this.#check(slot)', start)
  assert(start >= 0 && end > start)
  // Execute the actual acknowledgement tail after its earlier activation work.
  // Replace only private receiver spelling so its state changes are observable.
  const tail = source.slice(start, end + 'this.#check(slot)'.length).replaceAll('this.#','state.')
  for (const failures of [[], ['open'], ['write'], ['sync'], ['close'], ['sync','close'], ['write','close']]) {
    test(`${name}: ready notification ${failures.join('+') || 'success'} cannot publish false acknowledgement`, () => {
      const calls = [], errors = new Map(failures.map(s => [s,new Error('fixture:'+s)]))
      const root = path.resolve('private-sqlite-ready'), entryRoot = 'cpu-entry', ready = path.join(root,entryRoot,'sqlite-keeper-ack-dispatch.ready')
      const slot = {protocolBindings:[],notifications:[]}, acknowledgement = {private:true}, binding = {path:'cpu-entry/ack.json',sha256:'private-binding'}
      const stage = name => { calls.push(name); if (errors.has(name)) throw errors.get(name) }
      const io = {
        openSync: (p,flags) => { assert.equal(p,ready); assert.equal(flags,'wx'); stage('open'); return 8 },
        writeFileSync: (fd,bytes) => { assert.equal(fd,8); assert(Buffer.isBuffer(bytes)); assert.equal(bytes.length,0); stage('write') },
        fsyncSync: fd => { assert.equal(fd,8); stage('sync') },
        closeSync: fd => { assert.equal(fd,8); stage('close') },
        lstatSync: p => { assert.equal(p,ready); calls.push('identity'); return {dev:1n,ino:2n} },
      }
      const state = {root,context:{entryRoot},receipt:{opened:[]},check: s => { assert.equal(s,slot); calls.push('check') }}
      const shared = new Function('fs',helper+';return writeExclusiveEvidence')(io)
      const run = new Function('state','fs','inside','name','ackLogical','ack','slot','bind','nodeIdentity','Buffer','writeExclusiveEvidence',tail)
      let failure
      try { run(state,io,(r,p)=>path.join(r,p),'dispatch',binding.path,acknowledgement,slot,()=>{calls.push('bind');return binding},s=>`${s.dev}:${s.ino}`,Buffer,shared) } catch (error) { failure = error }
      if (failures.length) {
        if (failures.length === 1) assert.equal(failure,errors.get(failures[0]))
        else { assert(failure instanceof AggregateError); assert.equal(failure.cause,errors.get(failures[0])); assert.deepEqual(failure.errors,failures.map(s=>errors.get(s))) }
        assert.deepEqual(slot,{protocolBindings:[],notifications:[]}); assert.deepEqual(state.receipt.opened,[])
        assert(!calls.includes('bind')); assert(!calls.includes('check'))
      } else {
        assert.equal(failure,undefined); assert.deepEqual(slot.protocolBindings,[binding]); assert.deepEqual(slot.ack,acknowledgement); assert.deepEqual(slot.ackBinding,binding)
        assert.deepEqual(slot.notifications,[{path:entryRoot+'/sqlite-keeper-ack-dispatch.ready',directory:false,identity:'1:2'}])
        assert.deepEqual(state.receipt.opened,[{...acknowledgement,acknowledgement:binding}])
      }
      const expected = ['open']
      if (!failures.includes('open')) { expected.push('write'); if (!failures.includes('write')) expected.push('sync'); expected.push('close') }
      if (!failures.length) expected.push('bind','identity','check')
      assert.deepEqual(calls,expected)
    })
  }
}

test('ready notification uses a real exclusive zero-byte file and preserves an existing notification', t => {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent,'sqlite-ready-test-')), file = path.join(root,'ack.ready')
  t.after(() => { assert.equal(path.dirname(root),parent); assert(path.basename(root).startsWith('sqlite-ready-test-')); fs.rmSync(root,{recursive:true}) })
  writeExclusiveEvidence(file,Buffer.alloc(0)); assert.equal(fs.statSync(file).size,0)
  assert.throws(()=>writeExclusiveEvidence(file,Buffer.alloc(0)), e=>e.code==='EEXIST'); assert.equal(fs.statSync(file).size,0)
})
