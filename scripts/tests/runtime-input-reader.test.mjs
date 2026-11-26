import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import ts from 'typescript'

// Actual implementation, deterministic private IO; no training or registry access.
const shared = new URL('../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs', import.meta.url)
const tree = ts.createSourceFile(shared.pathname, fs.readFileSync(shared, 'utf8'), ts.ScriptTarget.Latest, true)
const factory = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'createRuntimeInputReader')
assert.ok(factory)
const load = new Function('fs', 'path', 'assert', 'Buffer', 'stamp', 'sha',
  `${factory.getText(tree).replace('export function', 'function')};return createRuntimeInputReader`)
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const stamp = s => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':')

const contextDeclaration=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='createQualityContextLoader')
assert.ok(contextDeclaration)
const contextFactory=new Function('assert',contextDeclaration.getText(tree).replace('export function','function')+';return createQualityContextLoader')(assert)
function contextFixture(mode='valid'){
  const root='/private',planBinding={path:'run/quality-plan.json',sha256:'plan'},modelBinding={path:'model.json',sha256:'model'}
  const plan={packageId:'package',outputRoot:'output',capabilityVersion:'capability',modelBinding,programBindings:{adapter:{sha256:'adapter-sha'}}}
  const inputEvidence=[planBinding,modelBinding],phases=['preflight','execute','review'],adapter='adapter.mjs',calls=[]
  const spec={schemaVersion:'ai-painter-autonomous-closed-loop-package-v1',maxInfrastructureRecoveryAttempts:0,
    ownerAuthorizationRequired:false,ownerInStateMachine:false,inputEvidence,programLineage:{adapter:'adapter-sha'},
    phaseAdapters:Object.fromEntries(phases.map(p=>[p,{kind:'project_module_export',path:adapter,sha256:'adapter-sha',exportName:p}]))}
  const context={projectRoot:root,inputEvidence,capabilityVersion:'capability',packageIdentity:'package',outputRoot:'output'}
  const failure=new Error('private read failure')
  if(mode==='no-plan')context.inputEvidence=[modelBinding]
  if(mode==='duplicate-plan')context.inputEvidence=[planBinding,planBinding]
  if(mode==='capability')context.capabilityVersion='wrong'
  if(mode==='package')context.packageIdentity='wrong'
  if(mode==='output')context.outputRoot='wrong'
  if(mode==='schema')spec.schemaVersion='wrong'
  if(mode==='recovery')spec.maxInfrastructureRecoveryAttempts=1
  if(mode==='owner-auth')spec.ownerAuthorizationRequired=true
  if(mode==='owner-state')spec.ownerInStateMachine=true
  if(mode==='inputs')spec.inputEvidence=[]
  if(mode==='lineage')spec.programLineage.adapter='wrong'
  if(mode==='phase-extra')spec.phaseAdapters.extra={}
  if(mode==='phase-missing')delete spec.phaseAdapters.review
  if(mode==='adapter')spec.phaseAdapters.execute.path='wrong'
  if(mode==='adapter-sha')spec.phaseAdapters.execute.sha256='wrong'
  if(mode==='export')spec.phaseAdapters.execute.exportName='wrong'
  const dependencies={PHASES:phases,ADAPTER:adapter,expectedCapability:p=>p.capabilityVersion,
    validatePlan:(r,v)=>{calls.push('validate');if(mode==='plan-invalid')throw failure;assert.equal(r,root);return v},
    verifyFinalAcceptance:()=>{calls.push('acceptance');if(mode==='acceptance-invalid')throw failure},
    bind:(r,p)=>{calls.push('bind');assert.equal(r,root);return {path:p,sha256:'package-sha'}},
    json:(r,b)=>{calls.push('json:'+b.path);assert.equal(r,root);if(b===planBinding)return plan;if(b===modelBinding)return {identity:'model'};return spec},
    read:(r,b)=>{calls.push('read:'+b.path);assert.equal(r,root);if(mode==='input-read')throw failure}}
  return {context,dependencies,plan,spec,calls,failure}
}
test('shared package context verifies all inputs before exposing the model identity',()=>{
  const f=contextFixture(),result=contextFactory(f.dependencies)(f.context)
  assert.equal(result.plan,f.plan);assert.equal(result.spec,f.spec)
  assert.deepEqual(result.input.modelIdentity,{identity:'model'})
  assert.deepEqual(f.calls,['json:run/quality-plan.json','validate','acceptance','bind',
    'json:.runtime/ai-painter/autonomous-closed-loop-packages/package/package.json',
    'read:run/quality-plan.json','read:model.json','json:model.json'])
})
test('shared package context rejects identity, authority, phase and lineage mismatches before returning data',()=>{
  for(const mode of ['no-plan','duplicate-plan','capability','package','output','schema','recovery','owner-auth',
    'owner-state','inputs','lineage','phase-extra','phase-missing','adapter','adapter-sha','export','plan-invalid',
    'acceptance-invalid','input-read']){
    const f=contextFixture(mode)
    assert.throws(()=>contextFactory(f.dependencies)(f.context),undefined,mode)
    assert.notEqual(f.calls.at(-1),'json:model.json',mode)
  }
})
test('shared package context retains the original validation error object',()=>{
  for(const mode of ['plan-invalid','acceptance-invalid','input-read']){
    const f=contextFixture(mode)
    assert.throws(()=>contextFactory(f.dependencies)(f.context),e=>e===f.failure)
  }
})

function fixture({ fault = '', closeFailure = false, bytes = Buffer.from('private input'), logical = 'assets/data.bin' } = {}) {
  const root = path.resolve('private-project'), runtime = path.resolve('private-runtime')
  const target = logical.startsWith('.runtime/') ? path.join(runtime, logical.slice(9)) : path.join(root, logical)
  const primary = new Error(`fixture:${fault}`), secondary = new Error('fixture:close')
  const calls = [], bindings = []
  let statReads = 0, handleStats = 0, roots = 0
  const stat = { dev: 1n, ino: 2n, size: fault === 'oversize' ? 67108865n : BigInt(bytes.length),
    mtimeNs: 3n, ctimeNs: 4n, isFile: () => fault !== 'directory', isSymbolicLink: () => fault === 'symlink' }
  const io = {
    existsSync: () => fault !== 'symlink',
    lstatSync(p, options) {
      calls.push(['path-stat', p])
      if (!options?.bigint) return { isSymbolicLink: () => fault === 'redirect' }
      assert.equal(p, target)
      statReads++
      return fault === 'replaced' && statReads === 2 ? { ...stat, ino: 99n } : stat
    },
    openSync(p, mode) { calls.push(['open', p]); assert.equal(p, target); assert.equal(mode, 'r'); if (fault === 'open') throw primary; return 17 },
    fstatSync(fd) {
      assert.equal(fd, 17); calls.push(['handle-stat']); handleStats++
      if (fault === 'stat') throw primary
      return fault === 'handle' || fault === 'changed' && handleStats === 2 ? { ...stat, ino: 99n } : stat
    },
    readSync(fd, buffer, offset, length, position) {
      assert.equal(fd, 17); assert.equal(position, null); calls.push(['read', offset, length])
      if (fault === 'read') throw primary
      if (fault === 'short') return 0
      const count = Math.min(3, length)
      bytes.copy(buffer, offset, offset, offset + count)
      return count
    },
    closeSync(fd) { assert.equal(fd, 17); calls.push(['close']); if (closeFailure) throw secondary },
  }
  const reader = load(io, path, assert,
    { alloc: size => { calls.push(['allocate', size]); if (fault === 'allocate') throw primary; return Buffer.alloc(size) } }, stamp, sha)({
    binding(value) {
      bindings.push(value)
      if (fault === 'binding') throw primary
      assert.deepEqual(Object.keys(value).sort(), ['path', 'sha256'])
      assert.equal(typeof value.path, 'string')
      assert.ok(value.path && !path.isAbsolute(value.path) && !/[\\:]/.test(value.path)
        && value.path.split('/').every(part => part && part !== '.' && part !== '..'))
      assert.match(value.sha256, /^[a-f0-9]{64}$/)
    },
    stable(value) {
      assert.equal(value, root); roots++
      if (fault === 'root' || fault === 'root-after-read' && roots === 3) throw primary
      return { projectPhysical: root, physical: runtime }
    },
  })
  return { ...reader, root, target, calls, bindings, primary, secondary,
    bound: { path: logical, sha256: fault === 'hash' ? 'f'.repeat(64) : sha(bytes) }, bytes }
}

for (const logical of ['assets/data.bin', '.runtime/run/input.bin']) {
  for (const bytes of [Buffer.alloc(0), Buffer.from('partial reads must reproduce complete bytes')]) {
    test(`bounded reader preserves ${logical}, bytes=${bytes.length}`, () => {
      const f = fixture({ logical, bytes })
      assert.deepEqual(f.read(f.root, f.bound), bytes)
      assert.equal(f.calls.filter(c => c[0] === 'close').length, 1)
      assert.equal(f.calls.find(c => c[0] === 'open')[1], f.target)
      assert.equal(f.bindings[0], f.bound, 'caller binding object reaches its own validator unchanged')
    })
  }
}

for (const fault of ['binding', 'root', 'redirect', 'directory', 'symlink', 'oversize', 'open',
  'stat', 'handle', 'allocate', 'read', 'short', 'changed', 'replaced', 'hash', 'root-after-read']) {
  test(`reader rejects ${fault} without returning unverified bytes`, () => {
    const f = fixture({ fault })
    assert.throws(() => f.read(f.root, f.bound))
    const opened = f.calls.some(c => c[0] === 'open') && fault !== 'open'
    assert.equal(f.calls.filter(c => c[0] === 'close').length, opened ? 1 : 0)
  })
}

for (const fault of ['stat', 'allocate', 'read', 'short', 'changed']) {
  test(`reader retains ${fault} and close errors in order`, () => {
    const f = fixture({ fault, closeFailure: true })
    assert.throws(() => f.read(f.root, f.bound), error => {
      assert(error instanceof AggregateError)
      assert.equal(error.errors.length, 2)
      assert.equal(error.cause, error.errors[0])
      assert.equal(error.errors[1], f.secondary)
      if (['stat', 'allocate', 'read'].includes(fault)) assert.equal(error.errors[0], f.primary)
      else assert(error.errors[0] instanceof assert.AssertionError)
      return true
    })
    assert.equal(f.calls.filter(c => c[0] === 'close').length, 1)
  })
}

test('a close-only failure retains the original error object', () => {
  const f = fixture({ closeFailure: true })
  assert.throws(() => f.read(f.root, f.bound), error => error === f.secondary)
})

for (const logical of ['../escape', 'assets/../escape', '/absolute', 'C:\\escape', 'assets//file']) {
  test(`caller binding rules reject path ${logical} before filesystem access`, () => {
    const f = fixture()
    assert.throws(() => f.inside(f.root, logical))
    assert.equal(f.calls.length, 0)
  })
}

for (const name of ['decode1-entry-weight-quality', 'ecology-decode1-quality', 'ecology-quality',
  'ecology-failure-capture', 'ecology-terrain-detail-quality', 'object-support-structure-quality']) {
  test(`${name} retains its validators and public reader arguments`, () => {
    const file = new URL(`../lib/ai-painter-${name}-package-chain-v1.mjs`, import.meta.url)
    const source = fs.readFileSync(file, 'utf8'), ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true)
    const instance = ast.statements.filter(ts.isVariableStatement).flatMap(n => [...n.declarationList.declarations])
      .find(n => n.name.getText(ast) === 'inputReader')
    assert.equal(instance.initializer.getText(ast), 'io.createRuntimeInputReader({binding,stable})')
    for (const method of ['inside', 'read']) {
      const entry = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === method)
      const calls = [], marker = {}, input = {}, root = 'private-root'
      const invoke = new Function('inputReader', `${entry.getText(ast).replace('export function', 'function')};return ${method}`)({
        [method]: (...args) => { calls.push(args); return marker },
      })
      assert.equal(invoke(root, input), marker)
      assert.deepEqual(calls, [[root, input]])
    }
  })
}
