import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

// Exercise the actual checker with private in-memory filesystem observations.
// This never changes process.env, real directory links or the current registry.
const file = new URL('../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs', import.meta.url)
const tree = ts.createSourceFile(file.pathname, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const declaration = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'createRuntimeRootValidator')
assert.ok(declaration)
const loadFactory = new Function('fs', 'path', 'assert', 'process',
  `${declaration.getText(tree).replace('export function', 'function')};return createRuntimeRootValidator`)

function fixture() {
  const root = path.resolve('private-project'), physical = path.resolve('private-storage')
  const logical = path.join(root, '.runtime'), env = { AI_PET_WORLD_DATA_ROOT: 'initial' }
  const state = { projectIno: 1n, logicalIno: 2n, targetIno: 3n,
    projectLink: false, targetLink: false, redirected: true,
    projectDirectory: true, targetDirectory: true, linkTarget: physical, logicalPhysical: physical }
  const calls = []
  const io = {
    lstatSync(p) {
      calls.push(p)
      assert([root, logical, physical].includes(p))
      return p === root ? { dev: 1n, ino: state.projectIno,
        isDirectory: () => state.projectDirectory, isSymbolicLink: () => state.projectLink }
        : p === physical ? { dev: 2n, ino: state.targetIno,
          isDirectory: () => state.targetDirectory, isSymbolicLink: () => state.targetLink }
          : { dev: 1n, ino: state.logicalIno, isSymbolicLink: () => state.redirected }
    },
    realpathSync(p) { assert([root, logical, physical].includes(p)); return p === logical ? state.logicalPhysical : p },
    readlinkSync(p) { assert.equal(p, logical); return state.linkTarget },
  }
  const factory = loadFactory(io, path, assert, { env })
  return { root, physical, state, env, calls, factory, check: factory(root, physical) }
}

test('unchanged project, logical link and physical root retain the same identity', () => {
  const f = fixture(), first = f.check(f.root)
  assert.deepEqual(f.check(f.root), first)
  assert.deepEqual(first, { project: '1:1', projectPhysical: f.root, link: '1:2',
    redirected: true, linkTarget: f.physical, target: '2:3', physical: f.physical })
})

for (const [field, value] of [['projectIno', 9n], ['logicalIno', 9n], ['targetIno', 9n],
  ['redirected', false], ['linkTarget', 'changed-target']]) {
  test(`observed ${field} replacement is rejected`, () => {
    const f = fixture()
    f.check(f.root)
    f.state[field] = value
    assert.throws(() => f.check(f.root), /project\/logical\/physical root identity changed/)
  })
}

for (const [field, value] of [['projectLink', true], ['targetLink', true],
  ['projectDirectory', false], ['targetDirectory', false], ['logicalPhysical', 'outside']]) {
  test(`invalid initial ${field} is rejected without poisoning a valid retry`, () => {
    const f = fixture(), old = f.state[field]
    f.state[field] = value
    assert.throws(() => f.check(f.root))
    f.state[field] = old
    assert.equal(f.check(f.root).target, '2:3')
  })
}

test('wrong project and changed configuration fail before filesystem reads', () => {
  const f = fixture()
  assert.throws(() => f.check(path.resolve('different-project')), /configured project root required/)
  assert.equal(f.calls.length, 0)
  f.env.AI_PET_WORLD_DATA_ROOT = 'changed'
  assert.throws(() => f.check(f.root), /storage configuration changed/)
  assert.equal(f.calls.length, 0)
})

test('adapters retain independent observed identities and creation-time environment snapshots', () => {
  const f = fixture()
  f.check(f.root)
  const second = f.factory(f.root, f.physical)
  f.state.targetIno = 99n
  assert.throws(() => f.check(f.root), /root identity changed/)
  assert.equal(second(f.root).target, '2:99', 'unobserved second instance must not inherit first observations')
  f.env.AI_PET_WORLD_DATA_ROOT = 'new-configuration'
  const third = f.factory(f.root, f.physical)
  assert.throws(() => second(f.root), /storage configuration changed/)
  assert.equal(third(f.root).target, '2:99')
})

for (const name of ['decode1-entry-weight-quality', 'ecology-decode1-quality', 'ecology-quality',
  'ecology-failure-capture', 'ecology-terrain-detail-quality', 'object-support-structure-quality']) {
  test(`${name} creates its own validator using configured roots`, () => {
    const source = fs.readFileSync(new URL(`../lib/ai-painter-${name}-package-chain-v1.mjs`, import.meta.url), 'utf8')
    const ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true)
    const stable = ast.statements.filter(ts.isVariableStatement).flatMap(n => [...n.declarationList.declarations])
      .find(n => n.name.getText(ast) === 'stable')
    assert.ok(stable)
    assert.equal(stable.initializer.getText(ast), 'io.createRuntimeRootValidator(projectRoot,physicalRuntimeRoot)')
    assert.equal(ast.statements.some(n => ts.isFunctionDeclaration(n) && n.name?.text === 'stable'), false)
  })
}
