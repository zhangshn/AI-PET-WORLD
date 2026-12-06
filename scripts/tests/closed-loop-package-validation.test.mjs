import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import * as validation from '../lib/ai-painter-autonomous-package-validation-v1.mjs';
import * as execution from '../lib/ai-painter-autonomous-closed-loop-v1.mjs';
import { materializeAutonomousClosedLoopPackage } from '../lib/ai-painter-autonomous-package-materializer-v1.mjs';

const project = path.resolve(import.meta.dirname, '../..');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const packageDigest = spec => digest(`${JSON.stringify(spec, null, 2)}\n`);

function loaderFixture(t, options = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'phase-loader-boundary-'));
  const root = path.join(base, 'project # 中文%');
  fs.mkdirSync(root);
  const marker = `phase-loader-${crypto.randomUUID()}`;
  t.after(() => {
    delete globalThis[marker];
    assert(path.resolve(base).startsWith(path.resolve(os.tmpdir()) + path.sep + 'phase-loader-boundary-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const relative = 'adapters # 中文%.mjs';
  const source = `globalThis[${JSON.stringify(marker)}] = (globalThis[${JSON.stringify(marker)}] ?? 0) + 1;\n`
    + (options.throwOnImport ? 'throw new Error("private adapter import failure");\n' : '')
    + validation.PHASES.map(phase => options.nonFunction && phase === 'preflight'
      ? 'export const preflight = 7;'
      : `export function ${phase}() { return ${JSON.stringify(phase)}; }`).join('\n');
  fs.writeFileSync(path.join(root, relative), source);
  const spec = { phaseAdapters: Object.fromEntries(validation.PHASES.map(phase => [phase, {
    kind: 'project_module_export', path: relative, sha256: digest(source), exportName: phase,
  }])) };
  return { base, root, marker, relative, source, spec };
}

test('phase loader boundary: encoded paths, module cache and changed bytes retain exact binding', async t => {
  const f = loaderFixture(t);
  const first = await execution.loadPhaseAdapters(f.spec, { root: f.root });
  for (const phase of validation.PHASES) assert.equal(first[phase](), phase);
  assert.equal(globalThis[f.marker], 1);
  await execution.loadPhaseAdapters(f.spec, { root: f.root });
  assert.equal(globalThis[f.marker], 1);
  fs.appendFileSync(path.join(f.root, f.relative), '\nexport const revision = 2;\n');
  await assert.rejects(execution.loadPhaseAdapters(f.spec, { root: f.root }), /SHA-256 mismatch/);
  assert.equal(globalThis[f.marker], 1);
  const sha256 = digest(fs.readFileSync(path.join(f.root, f.relative)));
  for (const binding of Object.values(f.spec.phaseAdapters)) binding.sha256 = sha256;
  await execution.loadPhaseAdapters(f.spec, { root: f.root });
  assert.equal(globalThis[f.marker], 2);
});

test('phase loader boundary: wrong digest refuses module evaluation', async t => {
  const f = loaderFixture(t);
  f.spec.phaseAdapters.preflight.sha256 = '0'.repeat(64);
  await assert.rejects(execution.loadPhaseAdapters(f.spec, { root: f.root }), /SHA-256 mismatch/);
  assert.equal(globalThis[f.marker], undefined);
});

for (const kind of ['missing export', 'nonfunction export', 'import failure'])
test(`phase loader boundary: ${kind} rejects loading`, async t => {
  const f = loaderFixture(t, { nonFunction: kind === 'nonfunction export', throwOnImport: kind === 'import failure' });
  if (kind === 'missing export') f.spec.phaseAdapters.preflight.exportName = 'absent';
  await assert.rejects(execution.loadPhaseAdapters(f.spec, { root: f.root }),
    kind === 'import failure' ? /private adapter import failure/ : /export is not a function/);
  assert.equal(fs.existsSync(path.join(f.root, '.runtime')), false);
});

for (const kind of ['parent traversal', 'absolute path'])
test(`phase loader boundary: ${kind} rejects before evaluation`, async t => {
  const f = loaderFixture(t);
  const outside = path.join(f.base, 'outside.mjs');
  fs.writeFileSync(outside, f.source);
  f.spec.phaseAdapters.preflight.path = kind === 'absolute path' ? outside : '../outside.mjs';
  await assert.rejects(execution.loadPhaseAdapters(f.spec, { root: f.root }), /absolute paths|escapes project root/);
  assert.equal(globalThis[f.marker], undefined);
});

test('phase loader boundary: directory link cannot load code outside the project', async t => {
  const f = loaderFixture(t), outside = path.join(f.base, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'adapter.mjs'), f.source);
  fs.symlinkSync(outside, path.join(f.root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  f.spec.phaseAdapters.preflight.path = 'linked/adapter.mjs';
  let rejected;
  try { await execution.loadPhaseAdapters(f.spec, { root: f.root }); } catch (error) { rejected = error; }
  assert.equal(globalThis[f.marker], undefined, 'external linked adapter must not be evaluated');
  assert.match(rejected?.message ?? '', /real path|permitted roots|registered/);
});

for (const mode of ['registered with nested escape', 'unregistered mount'])
test(`phase loader boundary: ${mode} respects deployment runtime roots`, t => {
  const f = loaderFixture(t), dataRoot = path.join(f.base, 'configured-storage'), runtime = path.join(dataRoot, 'hot', 'runtime');
  fs.mkdirSync(runtime, { recursive: true });
  fs.writeFileSync(path.join(runtime, 'adapter.mjs'), f.source);
  fs.symlinkSync(runtime, path.join(f.root, '.runtime'), process.platform === 'win32' ? 'junction' : 'dir');
  const outside = path.join(f.base, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'adapter.mjs'), f.source);
  fs.symlinkSync(outside, path.join(runtime, 'nested'), process.platform === 'win32' ? 'junction' : 'dir');
  const moduleUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-package-validation-v1.mjs')).href;
  const code = `import assert from 'node:assert/strict'; import {resolveExistingProjectFile} from ${JSON.stringify(moduleUrl)};
    const root=process.cwd();
    ${mode === 'registered with nested escape'
      ? `assert.equal(resolveExistingProjectFile(root,'.runtime/adapter.mjs'),${JSON.stringify(path.join(f.root, '.runtime', 'adapter.mjs'))});
         assert.throws(()=>resolveExistingProjectFile(root,'.runtime/nested/adapter.mjs'),/real path|permitted roots|registered/);`
      : `assert.throws(()=>resolveExistingProjectFile(root,'.runtime/adapter.mjs'),/real path|permitted roots|registered/);`}`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: f.root,
    env: { ...process.env, AI_PET_WORLD_DATA_ROOT: mode === 'unregistered mount' ? path.join(f.base, 'other-storage') : dataRoot },
    encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(child.error, undefined);
  assert.equal(child.status, 0, child.stderr);
});

test('entrypoint token scan permits only the original rejection declaration', () => {
  const file = 'scripts/check-ai-painter-current-entrypoints.mjs';
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const fn = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'assertNoForbiddenCurrentTokens');
  assert(fn);
  const check = new Function('assert', 'crypto', `return (${fn.getText(source)});`)(assert, crypto);
  const validatorPath = 'scripts/lib/ai-painter-autonomous-package-validation-v1.mjs';
  const validator = fs.readFileSync(validatorPath, 'utf8').replaceAll('\r\n', '\n');
  const tokens = JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-current-entrypoint-registry-v1.json', 'utf8')).forbiddenCurrentSourceTokens;
  check(validator, validatorPath, tokens);
  check(validator.replaceAll('\n', '\r\n'), validatorPath, tokens);
  check('export const value = "normal_state";', 'scripts/private-entry.mjs', tokens);
  assert.throws(() => check(validator, 'scripts/private-entry.mjs', tokens), /forbidden token/);
  const declaration = validator.match(/^export const FORBIDDEN_OWNER_TOKENS = \[[\s\S]*?^\];/mu)[0];
  assert.throws(() => check(validator.replace(declaration, ''), validatorPath, tokens), /declaration missing/);
  assert.throws(() => check(validator + '\n' + declaration, validatorPath, tokens), /duplicated/);
  assert.throws(() => check(validator.replace('"waiting_owner_authorization"', '"allowed_incorrectly"'), validatorPath, tokens), /differs/);
  for (const token of tokens) {
    assert.throws(() => check(validator + `\nconst state = ${JSON.stringify(token)};`, validatorPath, tokens), /forbidden token/);
    assert.throws(() => check(`const state = ${JSON.stringify(token)};\n` + validator, validatorPath, tokens), /forbidden token/);
  }
});

for (const token of validation.FORBIDDEN_OWNER_TOKENS) for (const location of ['package', 'adapter'])
test(`rejection vocabulary remains enforced in ${location}: ${token}`, t => {
  const { root, spec } = fixture(t);
  if (location === 'package') spec.diagnostic = token;
  else {
    const binding = spec.phaseAdapters.preflight;
    const target = path.join(root, binding.path);
    fs.appendFileSync(target, `\nexport const prohibitedState = ${JSON.stringify(token)};\n`);
    const sha256 = digest(fs.readFileSync(target));
    for (const adapter of Object.values(spec.phaseAdapters)) if (adapter.path === binding.path) adapter.sha256 = sha256;
  }
  assert.throws(() => validation.validateClosedLoopPackage(spec, {root, packageSha256:packageDigest(spec)}), /forbidden Owner/);
  assert.equal(fs.existsSync(path.join(root, '.runtime')), false);
});

test('current entrypoint static gate accepts the extracted readonly validator', () => {
  const child = spawnSync(process.execPath, ['scripts/check-ai-painter-current-entrypoints.mjs', '--static-only'], {
    cwd:project, encoding:'utf8', windowsHide:true, timeout:30000,
  });
  assert.equal(child.error, undefined);
  assert.equal(child.status, 0, child.stderr);
});

for (const [phase, closeFails, primaryKind = 'error'] of [
  ['open', true], ['write', false], ['write', true],
  ['sync', false], ['sync', true], ['close', true],
  ['write', true, 'frozen'], ['write', true, 'null'],
  ['write', true, 'undefined'], ['write', true, 'false'],
  ['sync', true, 'undefined'], ['sync', true, 'false'],
  ['write', false, 'null'], ['write', false, 'undefined'],
  ['write', false, 'false'], ['write', false, 'frozen'],
]) test(`package persistence preserves ${phase} failure, close=${closeFails}, primary=${primaryKind}`, t => {
  const { root, spec } = fixture(t);
  const primaryError = Object.assign(new Error(`${phase} storage failure`), { code: 'ENOSPC' });
  const primary = primaryKind === 'undefined' ? undefined : primaryKind === 'false' ? false
    : primaryKind === 'null' ? null : primaryKind === 'frozen' ? Object.freeze(primaryError) : primaryError;
  const closeError = Object.assign(new Error('descriptor close failure'), { code: 'EIO' });
  const candidate = {
    schemaVersion: 'ai-painter-autonomous-closed-loop-candidate-v1',
    packageIdentity: spec.packageIdentity, capabilityVersion: spec.capabilityVersion,
    ownerAuthorizationRequired: false, maxInfrastructureRecoveryAttempts: 0,
    outputRoot: spec.outputRoot, programFiles: { adapter: 'adapters.mjs' },
    inputEvidencePaths: ['input.json'], phaseAdapters: spec.phaseAdapters,
  };
  const packagePath = path.join(root, '.runtime/ai-painter/autonomous-closed-loop-packages', spec.packageIdentity, 'package.json');
  const stagedPath = `${packagePath}.staged`;
  const original = Object.fromEntries(['openSync', 'writeFileSync', 'fsyncSync', 'closeSync'].map(key => [key, fs[key]]));
  let descriptor, closes = 0, thrown = false, actual;
  try {
    fs.openSync = (file, ...args) => {
      if (file !== stagedPath) return original.openSync(file, ...args);
      if (phase === 'open') throw primary;
      descriptor = original.openSync(file, ...args);
      return descriptor;
    };
    fs.writeFileSync = (file, bytes, ...args) => {
      if (file === descriptor && phase === 'write') {
        original.writeFileSync(file, Buffer.from(bytes).subarray(0, 7));
        throw primary;
      }
      return original.writeFileSync(file, bytes, ...args);
    };
    fs.fsyncSync = file => {
      if (file === descriptor && phase === 'sync') throw primary;
      return original.fsyncSync(file);
    };
    fs.closeSync = file => {
      if (file !== descriptor) return original.closeSync(file);
      closes++;
      // Actually close the private descriptor, then simulate the reported close error.
      original.closeSync(file);
      if (closeFails) throw closeError;
    };
    try {
      materializeAutonomousClosedLoopPackage(candidate, { root, recordedAtUtc: '2026-01-01T00:00:00.000Z' });
    } catch (error) { thrown = true; actual = error; }
  } finally {
    for (const [key, value] of Object.entries(original)) fs[key] = value;
  }
  assert.equal(thrown, true);
  if (closeFails && (phase === 'write' || phase === 'sync')) {
    assert(actual instanceof AggregateError);
    assert.equal(actual.cause, primary);
    assert.equal(actual.errors.length, 2);
    assert.equal(actual.errors[0], primary);
    assert.equal(actual.errors[1], closeError);
  } else assert.equal(actual, phase === 'close' ? closeError : primary);
  assert.equal(closes, phase === 'open' ? 0 : 1);
  assert.equal(fs.existsSync(packagePath), false);
  assert.equal(fs.existsSync(path.join(path.dirname(packagePath), 'manifest.json')), false);
  assert.equal(fs.existsSync(stagedPath), phase !== 'open');
  if (phase === 'write') assert.equal(fs.readFileSync(stagedPath).length, 7);
  if (phase === 'sync' || phase === 'close') {
    assert.equal(JSON.parse(fs.readFileSync(stagedPath)).packageIdentity, spec.packageIdentity);
  }
});

test('candidate program lineage rejects an external directory link before publication', t => {
  const { root, spec } = fixture(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'materializer-external-'));
  t.after(() => {
    assert(path.resolve(outside).startsWith(path.resolve(os.tmpdir()) + path.sep + 'materializer-external-'));
    fs.rmSync(outside, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(outside, 'code.mjs'), 'export const privateFixture = true;');
  fs.symlinkSync(outside, path.join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const candidate = {
    schemaVersion: 'ai-painter-autonomous-closed-loop-candidate-v1',
    packageIdentity: spec.packageIdentity, capabilityVersion: spec.capabilityVersion,
    ownerAuthorizationRequired: false, maxInfrastructureRecoveryAttempts: 0,
    outputRoot: spec.outputRoot, programFiles: { code: 'linked/code.mjs' },
    inputEvidencePaths: ['input.json'], phaseAdapters: spec.phaseAdapters,
  };
  assert.throws(() => materializeAutonomousClosedLoopPackage(candidate, { root }), /real path|permitted roots/);
  assert.equal(fs.existsSync(path.join(root, '.runtime/ai-painter/autonomous-closed-loop-packages')), false);
});

function publicationFixture(t) {
  const { root, spec } = fixture(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'publication-outside-'));
  t.after(() => {
    assert(path.resolve(outside).startsWith(path.resolve(os.tmpdir()) + path.sep + 'publication-outside-'));
    fs.rmSync(outside, { recursive: true, force: true });
  });
  const candidate = { schemaVersion: 'ai-painter-autonomous-closed-loop-candidate-v1',
    packageIdentity: spec.packageIdentity, capabilityVersion: spec.capabilityVersion,
    ownerAuthorizationRequired: false, maxInfrastructureRecoveryAttempts: 0,
    outputRoot: spec.outputRoot, programFiles: { code: 'adapters.mjs' },
    inputEvidencePaths: ['input.json'], phaseAdapters: spec.phaseAdapters };
  const options = { root, recordedAtUtc: '2026-01-01T00:00:00.000Z', recoverExistingExact: true };
  const packageRoot = path.join(root, '.runtime/ai-painter/autonomous-closed-loop-packages', spec.packageIdentity);
  const run = extra => materializeAutonomousClosedLoopPackage(candidate, { ...options, ...extra });
  const move = (from, to) => {
    for (const p of [from, to]) assert([root, outside].some(base => path.resolve(p).startsWith(path.resolve(base) + path.sep)));
    fs.renameSync(from, to);
  };
  return { root, outside, candidate, options, packageRoot, run, move };
}
const publicationError = /real path|permitted roots|file identity|linked file|path changed|regular file/;

for (const relative of ['.runtime', '.runtime/ai-painter', '.runtime/ai-painter/autonomous-closed-loop-packages/validation-fixture'])
test('publication boundary: rejects external directory at ' + relative, t => {
  const f = publicationFixture(t), link = path.join(f.root, relative);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(f.outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => f.run(), publicationError);
  assert.deepEqual(fs.readdirSync(f.outside), []);
});

for (const hook of ['afterPackageRootCreated', 'afterPackagePersisted'])
test('publication boundary: rechecks directory after ' + hook, t => {
  const f = publicationFixture(t);
  assert.throws(() => f.run({ _testHooks: { [hook]() {
    f.move(f.packageRoot, f.packageRoot + '.kept');
    fs.symlinkSync(f.outside, f.packageRoot, process.platform === 'win32' ? 'junction' : 'dir');
  } } }), publicationError);
  assert.deepEqual(fs.readdirSync(f.outside), []);
  if (hook === 'afterPackagePersisted') assert(fs.existsSync(path.join(f.packageRoot + '.kept', 'package.json')));
});

for (const name of ['package.json', 'manifest.json']) for (const staged of [false, true])
test('publication boundary: rejects unowned hardlink ' + name + (staged ? '.staged' : ''), t => {
  const f = publicationFixture(t); f.run();
  const target = path.join(f.packageRoot, name), outside = path.join(f.outside, name), bytes = fs.readFileSync(target);
  f.move(target, outside);
  const alias = staged ? target + '.staged' : target;
  fs.linkSync(outside, alias);
  assert.throws(() => f.run(), publicationError);
  assert.deepEqual(fs.readFileSync(outside), bytes);
  assert.equal(fs.existsSync(alias), true);
  if (staged) assert.equal(fs.existsSync(target), false);
});

test('publication boundary: recovers the known two-link pair after interrupted staged cleanup', t => {
  const f = publicationFixture(t), target = path.join(f.packageRoot, 'package.json'), staged = target + '.staged';
  const unlink = fs.unlinkSync, failure = new Error('private interrupted cleanup');
  try {
    fs.unlinkSync = p => { if (p === staged) throw failure; return unlink(p); };
    assert.throws(() => f.run(), e => e === failure);
  } finally { fs.unlinkSync = unlink; }
  assert.equal(fs.lstatSync(target).ino, fs.lstatSync(staged).ino);
  const bytes = fs.readFileSync(target), result = f.run();
  assert.deepEqual(fs.readFileSync(target), bytes);
  assert.equal(result.packageSha256, digest(bytes));
  assert.equal(fs.existsSync(staged), true, 'existing exact-recovery behavior retains its staged evidence');
  assert(fs.existsSync(path.join(f.packageRoot, 'manifest.json')));
});

test('publication boundary: accepts a concurrent independent same-byte winner', t => {
  const f = publicationFixture(t), target = path.join(f.packageRoot, 'package.json'), link = fs.linkSync;
  let injected = false;
  try {
    fs.linkSync = (from, to) => {
      if (to === target && !injected) { injected = true; fs.writeFileSync(to, fs.readFileSync(from), { flag: 'wx' }); throw Object.assign(new Error('private winner'), { code: 'EEXIST' }); }
      return link(from, to);
    };
    assert.equal(f.run().packageSha256, digest(fs.readFileSync(target)));
  } finally { fs.linkSync = link; }
  assert(injected); assert.equal(fs.existsSync(target + '.staged'), false);
});

for (const replacement of ['staged', 'target'])
test('publication boundary: retains replaced ' + replacement + ' after link', t => {
  const f = publicationFixture(t), target = path.join(f.packageRoot, 'package.json'), staged = target + '.staged', link = fs.linkSync;
  const sentinel = Buffer.from('replacement must be retained');
  let injected = false;
  try {
    fs.linkSync = (from, to) => {
      const result = link(from, to);
      if (to === target && !injected) {
        injected = true; const replaced = replacement === 'staged' ? from : to;
        f.move(replaced, path.join(f.outside, replacement + '.kept'));
        fs.writeFileSync(replaced, sentinel, { flag: 'wx' });
      }
      return result;
    };
    assert.throws(() => f.run(), publicationError);
  } finally { fs.linkSync = link; }
  assert(injected); assert.deepEqual(fs.readFileSync(replacement === 'staged' ? staged : target), sentinel);
  assert.equal(fs.existsSync(path.join(f.packageRoot, 'manifest.json')), false);
});

for (const nested of [false, true])
test('publication boundary: configured runtime publication, nested escape=' + nested, t => {
  const f = publicationFixture(t), storage = path.join(f.outside, 'configured'), runtime = path.join(storage, 'hot/runtime');
  fs.mkdirSync(runtime, { recursive: true });
  fs.symlinkSync(runtime, path.join(f.root, '.runtime'), process.platform === 'win32' ? 'junction' : 'dir');
  const escaped = path.join(f.outside, 'escape');
  fs.mkdirSync(escaped);
  if (nested) fs.symlinkSync(escaped, path.join(runtime, 'ai-painter'), process.platform === 'win32' ? 'junction' : 'dir');
  const moduleUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs')).href;
  const code = 'import assert from "node:assert/strict"; import fs from "node:fs"; import {materializeAutonomousClosedLoopPackage as run} from '+JSON.stringify(moduleUrl)+';'
    + 'const candidate='+JSON.stringify(f.candidate)+',options='+JSON.stringify(f.options)+';'
    + (nested ? 'assert.throws(()=>run(candidate,options),/real path|permitted roots/);' : 'const r=run(candidate,options);assert.equal(JSON.parse(fs.readFileSync(options.root+"/"+r.manifestPath)).status,"materialized_not_started");');
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: f.root,
    env: { ...process.env, AI_PET_WORLD_DATA_ROOT: storage }, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(child.error, undefined); assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(fs.readdirSync(escaped), []);
});

for (const mode of ['normal', 'encoded filename', 'wrong digest', 'parent traversal', 'absolute path', 'external directory', 'unregistered runtime', 'registered runtime', 'missing file', 'directory', 'invalid JSON'])
test('package entry boundary: ' + mode, t => {
  const f = publicationFixture(t), materialized = f.run();
  let relative = materialized.packagePath, expected = materialized.packageSha256;
  const env = { ...process.env };
  if (mode === 'encoded filename') {
    const destination = path.join(f.root, 'package # % 中文.json');
    f.move(path.join(f.root, relative), destination); relative = path.basename(destination);
  } else if (mode === 'external directory') {
    f.move(path.join(f.root, relative), path.join(f.outside, 'package.json'));
    fs.symlinkSync(f.outside, path.join(f.root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
    relative = 'linked/package.json';
  } else if (mode.endsWith('runtime')) {
    fs.mkdirSync(path.join(f.outside, 'hot'));
    f.move(path.join(f.root, '.runtime'), path.join(f.outside, 'hot/runtime'));
    fs.symlinkSync(path.join(f.outside, 'hot/runtime'), path.join(f.root, '.runtime'), process.platform === 'win32' ? 'junction' : 'dir');
    env.AI_PET_WORLD_DATA_ROOT = mode === 'registered runtime' ? f.outside : path.join(f.outside, 'unregistered');
  } else if (mode === 'wrong digest') expected = '0'.repeat(64);
  else if (mode === 'parent traversal') relative = '../package.json';
  else if (mode === 'absolute path') relative = path.join(f.root, relative);
  else if (mode === 'missing file') relative = 'absent.json';
  else if (mode === 'directory') relative = '.runtime/ai-painter';
  else if (mode === 'invalid JSON') { relative = 'invalid.json'; fs.writeFileSync(path.join(f.root, relative), '{'); expected = digest('{'); }
  const marker = path.join(f.root, 'private-execution-capture.json');
  const validationUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-package-validation-v1.mjs')).href;
  const executionUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs')).href;
  const replacement = 'import fs from "node:fs"; export {sha256File} from '+JSON.stringify(validationUrl)+';'
    + 'export async function runAutonomousClosedLoop(args){fs.writeFileSync('+JSON.stringify(marker)+',JSON.stringify(args),{flag:"wx"});return{state:"private_fixture",packageIdentity:args.spec.packageIdentity};}';
  const preload = path.join(f.root, 'private-runner-preload.mjs');
  fs.writeFileSync(preload, 'import fs from "node:fs";fs.writeFileSync('+JSON.stringify(preload+'.loaded')+',"ready",{flag:"wx"});import{registerHooks}from"node:module";registerHooks({load(url,context,next){if(url==='+JSON.stringify(executionUrl)+')return{format:"module",source:'+JSON.stringify(replacement)+',shortCircuit:true};return next(url,context);}});');
  const child = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, path.join(project, 'scripts/run-ai-painter-autonomous-closed-loop-package.mjs'), '--package', relative, '--package-sha256', expected],
    { cwd: f.root, env, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(child.error, undefined);
  assert.equal(fs.existsSync(preload + '.loaded'), true, 'private preload must execute before any path result is accepted');
  const accepted = ['normal', 'encoded filename', 'registered runtime'].includes(mode);
  assert.equal(child.status === 0, accepted, child.stderr);
  assert.equal(fs.existsSync(marker), accepted, 'invalid input must not invoke the execution function');
  if (!accepted) {
    const errors = { 'wrong digest': /package SHA-256 mismatch/, 'parent traversal': /package path must be project-relative/, 'absolute path': /package path must be project-relative/,
      'external directory': /real path|permitted roots/, 'unregistered runtime': /real path|permitted roots/, 'missing file': /file does not exist/, 'directory': /EISDIR|file does not exist/, 'invalid JSON': /SyntaxError/ };
    assert.match(child.stderr, errors[mode]);
  }
  if (accepted) {
    const captured = JSON.parse(fs.readFileSync(marker));
    assert.equal(captured.packageSha256, materialized.packageSha256);
    assert.equal(captured.spec.packageIdentity, f.candidate.packageIdentity);
    assert.equal(JSON.parse(child.stdout).status, 'private_fixture');
  }
});


for (const mode of ['normal', 'legacy read only', 'process id', 'creation time', 'start identity', 'identity source', 'detached', 'owner authorization', 'owner response', 'recovery flag', 'recorded time', 'attempt path', 'attempt digest', 'missing attempt binding'])
test('background receipt replay: ' + mode, async t => {
  const { launchAutonomousClosedLoopBackground: launch } = await import('../lib/ai-painter-autonomous-background-launcher-v1.mjs');
  const f = publicationFixture(t), materialized = f.run();
  let calls = 0;
  const options = { root: f.root, packagePath: materialized.packagePath, packageSha256: materialized.packageSha256,
    runnerPath: 'adapters.mjs', recordedAtUtc: '2026-01-01T00:00:00.000Z',
    processLauncher: () => { calls++; return { processId: 51008, processCreationDateUtc: '2026-01-01T00:00:01.000Z',
      processStartIdentity: '51008:2026-01-01T00:00:01.000Z', processIdentitySource: 'private_fixture_only', launchMethod: 'private_fixture_only',
      stdoutPath: null, stderrPath: null, consoleLogsCaptured: false }; } };
  const receipt = await launch(options);
  const launchRoot = path.join(f.root, '.runtime/ai-painter/autonomous-background-launches', materialized.packageIdentity);
  const receiptFile = path.join(launchRoot, 'launch-receipt.json'), attemptFile = path.join(launchRoot, 'spawn-attempt.json');
  const originalAttempt = fs.readFileSync(attemptFile);
  const mutate = {
    'process id': r => { r.processId = -1; }, 'creation time': r => { r.processCreationDateUtc = 'invalid'; },
    'start identity': r => { r.processStartIdentity = 'other-process'; }, 'identity source': r => { r.processIdentitySource = ''; },
    detached: r => { r.detachedFromCodex = false; }, 'owner authorization': r => { r.ownerAuthorizationRequired = true; },
    'owner response': r => { r.ownerResponseRequired = true; }, 'recovery flag': r => { r.recoveredAfterInterruptedSpawn = 'false'; },
    'recorded time': r => { r.recordedAtUtc = '2026-01-02T00:00:00.000Z'; },
    'attempt path': r => { r.spawnAttempt.path = 'other.json'; }, 'attempt digest': r => { r.spawnAttempt.sha256 = '0'.repeat(64); },
    'missing attempt binding': r => { delete r.spawnAttempt; },
  };
  const changed = structuredClone(receipt);
  if (mutate[mode]) mutate[mode](changed);
  if (mode === 'legacy read only') f.move(attemptFile, path.join(f.outside, 'retained-attempt.json'));
  fs.writeFileSync(receiptFile, JSON.stringify(changed));
  const beforeReplay = fs.readFileSync(receiptFile);
  if (mutate[mode]) await assert.rejects(launch(options), /background process|autonomous background.*(policy|binding)/);
  else {
    const replay = await launch(options);
    assert.equal(replay.processId, receipt.processId);
    assert.equal(replay.legacyReceiptReadOnly, mode === 'legacy read only' ? true : undefined);
  }
  assert.equal(calls, 1, 'replay or rejection must not spawn another process');
  assert.deepEqual(fs.readFileSync(receiptFile), beforeReplay, 'invalid receipts must not be silently repaired');
  assert.deepEqual(fs.readFileSync(mode === 'legacy read only' ? path.join(f.outside, 'retained-attempt.json') : attemptFile), originalAttempt);
});

for (const kind of ['generic', 'autonomous'])
for (const mode of ['normal replay', 'external runner', 'external receipt root', 'linked replay directory', 'after prepared', 'after spawn', 'registered runtime', 'unregistered runtime', 'nested runtime escape', 'missing runner', ...(kind === 'autonomous' ? ['external package'] : [])])
test('background path boundary: ' + kind + ' / ' + mode, t => {
  const f = publicationFixture(t), materialized = f.run();
  const moduleUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs')).href;
  const code = 'import assert from "node:assert/strict";import fs from "node:fs";import path from "node:path";'
    + 'import {launchProjectCommandBackground as generic,launchAutonomousClosedLoopBackground as autonomous} from '+JSON.stringify(moduleUrl)+';'
    + 'const root='+JSON.stringify(f.root)+',outside='+JSON.stringify(f.outside)+',m='+JSON.stringify(materialized)+',kind='+JSON.stringify(kind)+',mode='+JSON.stringify(mode)+';'
    + String.raw`
const linkType = process.platform === 'win32' ? 'junction' : 'dir';
const contained = p => [root, outside].some(base => path.resolve(p).startsWith(path.resolve(base) + path.sep));
function move(from, to) { assert(contained(from) && contained(to)); fs.renameSync(from, to); }
let calls = 0;
const receiptRoot = '.runtime/ai-painter/autonomous-background-launches', launchRoot = path.join(root, receiptRoot, m.packageIdentity);
const options = {root, launchIdentity:m.packageIdentity, receiptRoot, packagePath:m.packagePath,packageSha256:m.packageSha256,runnerPath:'adapters.mjs',recordedAtUtc:'2026-01-01T00:00:00.000Z',
processLauncher:()=>{calls++;return{processId:51009,processCreationDateUtc:'2026-01-01T00:00:01.000Z',processStartIdentity:'51009:2026-01-01T00:00:01.000Z',processIdentitySource:'private_fixture',launchMethod:'private_fixture',stdoutPath:null,stderrPath:null,consoleLogsCaptured:false};}};
const invoke = async () => kind === 'generic' ? generic(options) : await autonomous(options);
if (['registered runtime','unregistered runtime','nested runtime escape'].includes(mode)) {
  fs.mkdirSync(path.join(outside,'hot'));move(path.join(root,'.runtime'),path.join(outside,'hot/runtime'));
  fs.symlinkSync(path.join(outside,'hot/runtime'),path.join(root,'.runtime'),linkType);
}
if (mode === 'external runner') {
  fs.writeFileSync(path.join(outside,'runner.mjs'),'throw Error("must not execute");');
  fs.symlinkSync(outside,path.join(root,'linked'),linkType);options.runnerPath='linked/runner.mjs';
}
if (mode === 'external package') {
  fs.copyFileSync(path.join(root,m.packagePath),path.join(outside,'package.json'));
  fs.symlinkSync(outside,path.join(root,'linked'),linkType);options.packagePath='linked/package.json';
}
if (mode === 'external receipt root' || mode === 'nested runtime escape') {
  const dest=path.join(outside,'external-output');fs.mkdirSync(dest);
  fs.mkdirSync(path.dirname(launchRoot),{recursive:true});
  fs.symlinkSync(dest,launchRoot,linkType);
}
if (mode === 'missing runner') options.runnerPath='missing.mjs';
if (mode === 'after prepared' || mode === 'after spawn') {
  const hook=mode==='after prepared'?'afterSpawnAttemptPersisted':'afterProcessSpawnBeforeReceipt';
  options._testHooks={[hook]:()=>{move(launchRoot,path.join(outside,'relocated'));fs.symlinkSync(path.join(outside,'relocated'),launchRoot,linkType);}};
}
if (mode === 'linked replay directory') {
  await invoke();assert.equal(calls,1);
  move(launchRoot,path.join(outside,'replay-directory'));fs.symlinkSync(path.join(outside,'replay-directory'),launchRoot,linkType);
}
const accepted=['normal replay','registered runtime'].includes(mode);
if (accepted) { const first=await invoke(),again=await invoke();assert.equal(first.commandIdentitySha256,again.commandIdentitySha256);assert.equal(calls,1); }
else {
  await assert.rejects(invoke(),mode==='missing runner'?/file is missing|file does not exist/:/real path|permitted roots|namespace.*changed/);
  assert.equal(calls,['after spawn','linked replay directory'].includes(mode)?1:0);
}
if (mode === 'external receipt root' || mode === 'nested runtime escape') assert.deepEqual(fs.readdirSync(path.join(outside,'external-output')),[]);
if (mode === 'after prepared' || mode === 'after spawn') {
  assert(fs.existsSync(path.join(outside,'relocated/spawn-attempt.json')));
  assert.equal(fs.existsSync(path.join(outside,'relocated/launch-receipt.json')),false);
}
if (mode === 'linked replay directory') assert(fs.existsSync(path.join(outside,'replay-directory/launch-receipt.json')) && fs.existsSync(path.join(outside,'replay-directory/spawn-attempt.json')));
process.stdout.write(JSON.stringify({status:'passed',calls,realBackgroundProcesses:0}));
`;
  const child = spawnSync(process.execPath, ['--input-type=module','-e',code], {cwd:f.root,windowsHide:true,encoding:'utf8',timeout:30000,
    env:{...process.env,AI_PET_WORLD_DATA_ROOT:mode==='unregistered runtime'?path.join(f.outside,'unregistered'):f.outside}});
  assert.equal(child.error,undefined);assert.equal(child.status,0,child.stderr);
  assert.equal(JSON.parse(child.stdout).status,'passed');
});

for (const kind of ['generic', 'autonomous'])
for (const primaryKind of ['frozen error', 'null', 'undefined', 'false'])
for (const failRecording of [false, true])
test('background failure recording: ' + kind + ' / ' + primaryKind + ' / ' + failRecording, t => {
  const f = publicationFixture(t), materialized = f.run();
  const moduleUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs')).href;
  const code = 'import assert from "node:assert/strict";import fs from "node:fs";import path from "node:path";'
    + 'import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module";'
    + 'const root='+JSON.stringify(f.root)+',m='+JSON.stringify(materialized)+',kind='+JSON.stringify(kind)+',primaryKind='+JSON.stringify(primaryKind)+',failRecording='+JSON.stringify(failRecording)+';'
    + String.raw`
const primary = primaryKind === 'frozen error' ? Object.freeze(new Error('private launch failure')) : primaryKind === 'null' ? null : primaryKind === 'false' ? false : undefined;
const secondary = Object.freeze(Object.assign(new Error('private recording failure'),{code:'EACCES'}));
let systemCalls = 0, recordingCalls = 0;
cp.execFileSync = (command, args) => { assert.equal(command,'powershell.exe');assert(args.includes('-EncodedCommand'));systemCalls++;throw primary; };
cp.spawn = () => { throw Error('real process launch is forbidden in this fixture'); };
syncBuiltinESMExports();
// Exercise the Windows launch branch on every test host; the system call above
// is replaced before the module loads, so no WMI or native process is started.
Object.defineProperty(process,'platform',{value:'win32'});
const originalWrite=fs.writeFileSync;
fs.writeFileSync=function(file,...args){if(path.basename(String(file))==='launch-observation-error.json'){recordingCalls++;if(failRecording)throw secondary;}return originalWrite.call(this,file,...args);};
`
    + 'const {launchProjectCommandBackground:generic,launchAutonomousClosedLoopBackground:autonomous}=await import('+JSON.stringify(moduleUrl)+');'
    + String.raw`
const options={root,launchIdentity:m.packageIdentity,packagePath:m.packagePath,packageSha256:m.packageSha256,runnerPath:'adapters.mjs',recordedAtUtc:'2026-01-01T00:00:00.000Z'};
let caught,threw=false;
try{if(kind==='generic')generic(options);else await autonomous(options);}catch(error){caught=error;threw=true;}
assert.equal(threw,true);assert.equal(systemCalls,1);
if(failRecording){assert(caught instanceof AggregateError);assert.equal(caught.errors.length,2);assert.equal(caught.errors[0],primary);assert.equal(caught.errors[1],secondary);assert.equal(caught.cause,primary);}
else assert.equal(caught,primary);
assert.equal(recordingCalls,1);
const launchRoot=path.join(root,'.runtime/ai-painter/autonomous-background-launches',m.packageIdentity);
assert.equal(fs.existsSync(path.join(launchRoot,'launch-receipt.json')),false);
const attempt=JSON.parse(fs.readFileSync(path.join(launchRoot,'spawn-attempt.json')));
assert.equal(attempt.repeatedSpawnAllowed,false);
const errorPath=path.join(launchRoot,'launch-observation-error.json');
if(failRecording)assert.equal(fs.existsSync(errorPath),false);
else{const evidence=JSON.parse(fs.readFileSync(errorPath));assert.equal(evidence.error,primaryKind==='frozen error'?'private launch failure':primaryKind);assert.equal(evidence.commandIdentitySha256,attempt.commandIdentitySha256);assert.equal(evidence.nonce,attempt.nonce);assert.equal(evidence.status,'launch_observation_failed_process_state_unknown');assert.equal(evidence.repeatedSpawnAllowed,false);assert.equal(evidence.cleanupConfirmed,false);}
process.stdout.write(JSON.stringify({status:'passed',systemCalls,recordingCalls,realBackgroundProcesses:0}));
`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:f.root,windowsHide:true,encoding:'utf8',timeout:30000});
  assert.equal(child.error,undefined);assert.equal(child.status,0,child.stderr);
  assert.equal(JSON.parse(child.stdout).status,'passed');
});

// These foreground tests exercise log and namespace handling. Windows reads the
// real CIM identity. A private POSIX fixture answers only the same self-PID query.
function foregroundObserverEnvironment(fixture) {
  if (process.platform === 'win32') return process.env;
  const directory = fs.mkdtempSync(path.join(fixture.outside, 'identity-query-'));
  const query = `#!/usr/bin/env node
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const pid = process.ppid;
const expected = "$p=Get-CimInstance Win32_Process -Filter 'ProcessId = " + pid +
  "';if($null -eq $p){throw 'own creation identity unavailable'};$p.CreationDate.ToUniversalTime().ToString('o')";
assert.deepEqual(process.argv.slice(2), ['-NoProfile', '-NonInteractive', '-Command', expected]);
const started = execFileSync('ps', ['-p', String(pid), '-o', 'lstart='], {
  encoding: 'utf8', env: {...process.env, LC_ALL: 'C', TZ: 'UTC'}
}).trim();
process.stdout.write(new Date(started + ' UTC').toISOString());
`;
  fs.writeFileSync(path.join(directory, 'powershell.exe'), query, {mode: 0o700});
  return {...process.env, PATH: directory + path.delimiter + process.env.PATH};
}

for (const mode of ['normal', 'registered runtime', 'before startup', 'during capture', 'during terminal', 'during buffered flush'])
test('background observer root identity: ' + mode, t => {
  const f=publicationFixture(t);
  const launcherUrl=pathToFileURL(path.join(project,'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs')).href;
  const attemptUrl=pathToFileURL(path.join(project,'scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs')).href;
  const code='import assert from "node:assert/strict";import fs from "node:fs";import path from "node:path";import crypto from "node:crypto";import{spawnSync}from"node:child_process";import{pathToFileURL}from"node:url";'
    +'import{prepareBoundedBackgroundObservation as prepare,validateBoundedBackgroundObservation as validate}from '+JSON.stringify(launcherUrl)+';'
    +'import{prepareExactlyOnceBackgroundSpawn as attemptFor,exactSpawnNodeArguments}from '+JSON.stringify(attemptUrl)+';'
    +'const root='+JSON.stringify(f.root)+',outside='+JSON.stringify(f.outside)+',mode='+JSON.stringify(mode)+';'
    +String.raw`
const linkType=process.platform==='win32'?'junction':'dir',moving=!['normal','registered runtime'].includes(mode);
const parent=path.join(root,'.runtime/observer-fixture'),moved=path.join(outside,'relocated'),launchRoot=path.join(parent,'job');
const allowed=p=>[root,outside].some(base=>path.resolve(p).startsWith(path.resolve(base)+path.sep));
function moveParent(){assert(allowed(parent)&&allowed(moved));fs.renameSync(parent,moved);fs.symlinkSync(moved,parent,linkType);}
if(mode==='registered runtime'){fs.mkdirSync(path.join(outside,'hot/runtime'),{recursive:true});fs.symlinkSync(path.join(outside,'hot/runtime'),path.join(root,'.runtime'),linkType);}
fs.mkdirSync(launchRoot,{recursive:true});
const runnerPath='observer-runner.mjs',runner=path.join(root,runnerPath),secret='fictitious-observer-value-000000000000000000';
// Open logs prevent directory rename on Windows. These three running-phase cases
// explicitly inject a changed realpath while preserving the real log handles.
const relocate='const bound='+JSON.stringify(launchRoot)+',changed='+JSON.stringify(path.join(moved,'job'))+';const realpath=fs.realpathSync;fs.realpathSync=function(p,...args){return path.resolve(String(p))===bound?changed:realpath.call(this,p,...args);};';
let source='import fs from "node:fs";import path from "node:path";import assert from "node:assert/strict";';
if(mode==='during buffered flush')source+='process.env.AI_PET_WORLD_OPERATOR_SESSION_SECRET='+JSON.stringify(secret)+';process.stdout.write('+JSON.stringify(secret.slice(0,10))+');'+relocate;
else{source+='process.stdout.write("before\\n");';if(mode==='during capture'||mode==='during terminal')source+=relocate;if(mode==='during capture')source+='process.stdout.write("AFTER_MOVE");';}
fs.writeFileSync(runner,source);
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const attempt=attemptFor({projectRoot:root,attemptPath:path.join(launchRoot,'spawn-attempt.json'),launchIdentity:'observer-root-fixture',runnerPath,runnerSha256:hash(runner),runnerArgs:[],recordedAtUtc:'2026-01-01T00:00:00.000Z'});
const prepared=prepare({root,launchRoot,absoluteRunner:runner,attempt});validate({root,attempt,observation:prepared.observation});
if(mode==='before startup')moveParent();
const child=spawnSync(process.execPath,['--import',pathToFileURL(prepared.bootstrapPath).href,...exactSpawnNodeArguments(attempt,runner)],{cwd:root,windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:65536});
assert.equal(child.error,undefined);
if(moving){
  assert.notEqual(child.status,0,'lost observation location must not exit successfully');
  assert.match(child.stderr,/background observation terminal evidence unavailable/,fs.existsSync(path.join(launchRoot,'background-process-terminal.json'))?fs.readFileSync(path.join(launchRoot,'background-process-terminal.json'),'utf8'):child.stderr);
  const actual=mode==='before startup'?path.join(moved,'job'):launchRoot;
  assert.equal(fs.existsSync(path.join(actual,'background-process-terminal.json')),false);
  const output=fs.existsSync(path.join(actual,'stdout.log'))?fs.readFileSync(path.join(actual,'stdout.log'),'utf8'):'';
  assert(!output.includes('AFTER_MOVE'));
  if(mode==='during buffered flush')assert.equal(output,'','exit flush must not append outside the bound location');
  if(mode==='before startup'){assert.equal(fs.existsSync(path.join(actual,'background-started.json')),false);assert.equal(fs.existsSync(path.join(actual,'stdout.log')),false);}
  assert(fs.existsSync(path.join(actual,'spawn-attempt.json')));assert(fs.existsSync(path.join(actual,'background-observation-binding.json')));
}else{assert.equal(child.status,0,child.stderr);assert.equal(JSON.parse(fs.readFileSync(path.join(launchRoot,'background-process-terminal.json'))).status,'runner_process_exited');validate({root,attempt,observation:prepared.observation});}
assert(!child.stderr.includes(secret));
process.stdout.write(JSON.stringify({status:'passed',mode,foregroundChildExit:child.status,realBackgroundProcesses:0}));
`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:f.root,windowsHide:true,encoding:'utf8',timeout:30000,env:{...foregroundObserverEnvironment(f),AI_PET_WORLD_DATA_ROOT:f.outside}});
  assert.equal(child.error,undefined);assert.equal(child.status,0,child.stderr);
  assert.equal(JSON.parse(child.stdout).status,'passed');
});

for (const mode of ['normal', 'stdout close', 'stderr close', 'both close', 'primary and both close', 'null close', 'identity change'])
test('background observer log finalization: ' + mode, t => {
  const f=publicationFixture(t);
  const launcherUrl=pathToFileURL(path.join(project,'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs')).href;
  const attemptUrl=pathToFileURL(path.join(project,'scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs')).href;
  const code='import assert from "node:assert/strict";import fs from "node:fs";import path from "node:path";import crypto from "node:crypto";import{spawnSync}from"node:child_process";import{pathToFileURL}from"node:url";'
    +'import{prepareBoundedBackgroundObservation as prepare}from '+JSON.stringify(launcherUrl)+';'
    +'import{prepareExactlyOnceBackgroundSpawn as attemptFor,exactSpawnNodeArguments}from '+JSON.stringify(attemptUrl)+';'
    +'const root='+JSON.stringify(f.root)+',mode='+JSON.stringify(mode)+';'
    +String.raw`
const launchRoot=path.join(root,'.runtime/log-finalization'),runner=path.join(root,'observer-runner.mjs'),audit=path.join(root,'close-audit.json');
fs.mkdirSync(launchRoot,{recursive:true});
const runnerSource='import fs from "node:fs";import path from "node:path";const mode='+JSON.stringify(mode)+',launchRoot='+JSON.stringify(launchRoot)+',audit='+JSON.stringify(audit)+';'
  +'const nativeClose=fs.closeSync,nativeWrite=fs.writeFileSync,logIds=Object.fromEntries(["stdout","stderr"].map(c=>[c,fs.statSync(path.join(launchRoot,c+".log"),{bigint:true}).ino]));const closed=[];let atTerminal=null;const save=()=>nativeWrite(audit,JSON.stringify({closed,atTerminal}));'
  +'fs.closeSync=function(fd){const st=fs.fstatSync(fd,{bigint:true}),channel=Object.keys(logIds).find(c=>logIds[c]===st.ino);if(!channel)return nativeClose(fd);closed.push(channel);nativeClose(fd);save();if(mode==="both close"||mode==="primary and both close"||mode===channel+" close"||(mode==="null close"&&channel==="stdout")){if(mode==="null close")throw null;throw Object.assign(new Error("private "+channel+" close failure"),{code:"FIXTURE_CLOSE"});}};'
  +'fs.writeFileSync=function(file,...args){if(path.basename(String(file))==="background-process-terminal.json"){atTerminal=[...closed];save();}return nativeWrite.call(this,file,...args);};'
  +'if(mode==="identity change"){const original=fs.lstatSync;fs.lstatSync=function(p,...args){const s=original.call(this,p,...args);return path.basename(String(p))==="stdout.log"?Object.assign(Object.create(Object.getPrototypeOf(s)),s,{ino:typeof s.ino==="bigint"?-1n:-1}):s;};}'
  +'if(mode==="primary and both close")throw Object.assign(new Error("private primary failure"),{code:"FIXTURE_PRIMARY"});process.stdout.write("private output");';
fs.writeFileSync(runner,runnerSource);
const attempt=attemptFor({projectRoot:root,attemptPath:path.join(launchRoot,'spawn-attempt.json'),launchIdentity:'log-finalization-fixture',runnerPath:'observer-runner.mjs',runnerSha256:crypto.createHash('sha256').update(fs.readFileSync(runner)).digest('hex'),runnerArgs:[],recordedAtUtc:'2026-01-01T00:00:00.000Z'});
const prepared=prepare({root,launchRoot,absoluteRunner:runner,attempt});
const child=spawnSync(process.execPath,['--import',pathToFileURL(prepared.bootstrapPath).href,...exactSpawnNodeArguments(attempt,runner)],{cwd:root,windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:65536});
assert.equal(child.error,undefined);
const terminal=JSON.parse(fs.readFileSync(path.join(launchRoot,'background-process-terminal.json'))),observed=JSON.parse(fs.readFileSync(audit));
assert.deepEqual(observed.closed,['stdout','stderr'],'each log must be attempted once, with no uncertain-handle retry');
assert.deepEqual(observed.atTerminal,['stdout','stderr'],'terminal must follow all close attempts');
assert.equal(child.status,mode==='normal'?0:1,JSON.stringify(terminal));
assert.equal(terminal.exitCode,child.status);
assert.equal(terminal.status,mode==='normal'?'runner_process_exited':'background_runner_failed_closed');
const expected=mode.includes('both')?2:['stdout close','stderr close','null close'].includes(mode)?1:0;
assert.equal(terminal.logCloseErrors.length,expected);
if(mode==='primary and both close'){assert.equal(terminal.error.code,'FIXTURE_PRIMARY');assert.match(terminal.error.message,/private primary failure/);}
else if(mode==='identity change')assert.match(terminal.error.message,/log identity changed/);
else if(expected)assert.equal(terminal.error.message,mode==='null close'?'null':terminal.logCloseErrors[0].message);
if(expected)for(const e of terminal.logCloseErrors)assert(['stdout','stderr'].includes(e.channel));
assert.equal(terminal.cleanupConfirmed,false);assert.equal(terminal.lifecycleCompletionProved,false);assert.equal(terminal.checkpointSaved,false);
process.stdout.write(JSON.stringify({status:'passed',mode,foregroundChildExit:child.status,realBackgroundProcesses:0}));
`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:f.root,windowsHide:true,encoding:'utf8',timeout:30000,env:foregroundObserverEnvironment(f)});
  assert.equal(child.error,undefined);assert.equal(child.status,0,child.stderr);
  assert.equal(JSON.parse(child.stdout).status,'passed');
});

for (const mode of ['normal', 'short writes', 'zero', 'zero after partial', 'throw after partial', 'invalid count', 'identity after partial'])
test('background observer write count: ' + mode, t => {
  const f=publicationFixture(t);
  const launcherUrl=pathToFileURL(path.join(project,'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs')).href;
  const attemptUrl=pathToFileURL(path.join(project,'scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs')).href;
  const code='import assert from "node:assert/strict";import fs from "node:fs";import path from "node:path";import crypto from "node:crypto";import{spawnSync}from"node:child_process";import{pathToFileURL}from"node:url";'
    +'import{prepareBoundedBackgroundObservation as prepare}from '+JSON.stringify(launcherUrl)+';'
    +'import{prepareExactlyOnceBackgroundSpawn as attemptFor,exactSpawnNodeArguments}from '+JSON.stringify(attemptUrl)+';'
    +'const root='+JSON.stringify(f.root)+',mode='+JSON.stringify(mode)+';'
    +String.raw`
const launchRoot=path.join(root,'.runtime/log-finalization'),runner=path.join(root,'observer-runner.mjs'),audit=path.join(root,'close-audit.json');
fs.mkdirSync(launchRoot,{recursive:true});
const payload='abc树🌳END';
const runnerSource='import fs from "node:fs";import path from "node:path";const mode='+JSON.stringify(mode)+',launchRoot='+JSON.stringify(launchRoot)+',payload='+JSON.stringify(payload)+';'
  +'const native=fs.writeSync,ino=fs.statSync(path.join(launchRoot,"stdout.log"),{bigint:true}).ino;let calls=0;fs.writeSync=function(fd,buffer,offset,length,...rest){if(fd===2||fs.fstatSync(fd,{bigint:true}).ino!==ino)return native.call(this,fd,buffer,offset,length,...rest);calls++;if(mode==="zero"||(mode==="zero after partial"&&calls>1))return 0;if(mode==="invalid count")return length+1;if(mode==="throw after partial"&&calls>1)throw Object.assign(new Error("private write failure"),{code:"FIXTURE_WRITE"});const n=native.call(this,fd,buffer,offset,mode==="normal"?length:Math.min(3,length),...rest);if(mode==="identity after partial"&&calls===1){const original=fs.lstatSync;fs.lstatSync=function(p,...args){const st=original.call(this,p,...args);return path.basename(String(p))==="stdout.log"?Object.assign(Object.create(Object.getPrototypeOf(st)),st,{ino:typeof st.ino==="bigint"?-1n:-1}):st;};}return n;};process.stdout.write(payload);';
fs.writeFileSync(runner,runnerSource);
const attempt=attemptFor({projectRoot:root,attemptPath:path.join(launchRoot,'spawn-attempt.json'),launchIdentity:'log-finalization-fixture',runnerPath:'observer-runner.mjs',runnerSha256:crypto.createHash('sha256').update(fs.readFileSync(runner)).digest('hex'),runnerArgs:[],recordedAtUtc:'2026-01-01T00:00:00.000Z'});
const prepared=prepare({root,launchRoot,absoluteRunner:runner,attempt});
const child=spawnSync(process.execPath,['--import',pathToFileURL(prepared.bootstrapPath).href,...exactSpawnNodeArguments(attempt,runner)],{cwd:root,windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:65536});
assert.equal(child.error,undefined);
const terminal=JSON.parse(fs.readFileSync(path.join(launchRoot,'background-process-terminal.json'))),saved=fs.readFileSync(path.join(launchRoot,'stdout.log'));
const good=['normal','short writes'].includes(mode);
assert.equal(child.status,good?0:1,JSON.stringify(terminal));
assert.equal(terminal.exitCode,child.status);
assert.equal(terminal.status,good?'runner_process_exited':'background_runner_failed_closed');
assert.equal(terminal.writtenBytes.stdout,saved.length,'recorded byte count must equal actual saved bytes');
assert.deepEqual(saved,Buffer.from(payload).subarray(0,good?Buffer.byteLength(payload):['zero','invalid count'].includes(mode)?0:3));
if(!good)assert.match(terminal.error.message,mode==='throw after partial'?/private write failure/:mode==='identity after partial'?/log identity changed/:/log write made no valid progress/);
assert.equal(terminal.cleanupConfirmed,false);assert.equal(terminal.lifecycleCompletionProved,false);
process.stdout.write(JSON.stringify({status:'passed',mode,foregroundChildExit:child.status,realBackgroundProcesses:0}));
`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:f.root,windowsHide:true,encoding:'utf8',timeout:30000,env:foregroundObserverEnvironment(f)});
  assert.equal(child.error,undefined);assert.equal(child.status,0,child.stderr);
  assert.equal(JSON.parse(child.stdout).status,'passed');
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closed-loop-validation-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const contract = path.join(root, validation.CLOSED_LOOP_CONTRACT_PATH);
  fs.mkdirSync(path.dirname(contract), { recursive: true });
  fs.copyFileSync(path.join(project, validation.CLOSED_LOOP_CONTRACT_PATH), contract);
  // Validation must inspect these bytes without executing this module.
  const adapter = 'throw new Error("adapter must not execute during validation");\n';
  fs.writeFileSync(path.join(root, 'adapters.mjs'), adapter);
  fs.writeFileSync(path.join(root, 'input.json'), '{}\n');
  const spec = {
    schemaVersion: 'ai-painter-autonomous-closed-loop-package-v1',
    packageIdentity: 'validation-fixture', capabilityVersion: 'fixture-v1',
    ownerAuthorizationRequired: false, ownerInStateMachine: false,
    maxInfrastructureRecoveryAttempts: 0,
    outputRoot: '.runtime/ai-painter/validation-fixture',
    programLineage: { adapter: digest(adapter) },
    inputEvidence: [{ path: 'input.json', sha256: digest('{}\n') }],
    phaseAdapters: Object.fromEntries(validation.PHASES.map(phase => [phase, {
      kind: 'project_module_export', path: 'adapters.mjs',
      sha256: digest(adapter), exportName: phase,
    }])),
  };
  return { root, spec };
}

test('legacy package API reexports the same validation functions and phase identity', () => {
  for (const key of ['CLOSED_LOOP_CONTRACT_PATH', 'PHASES', 'loadClosedLoopContract',
    'validateClosedLoopPackage', 'sha256File']) assert.equal(execution[key], validation[key]);
});

test('validation checks actual bound bytes and rejects altered inputs and package identity', t => {
  const { root, spec } = fixture(t);
  const options = { root, packageSha256: packageDigest(spec) };
  assert.equal(validation.validateClosedLoopPackage(spec, options), true);
  assert.equal(fs.existsSync(path.join(root, '.runtime')), false);
  assert.throws(() => validation.validateClosedLoopPackage({ ...spec, capabilityVersion: 'changed' }, options), /does not bind/);
  fs.writeFileSync(path.join(root, 'input.json'), '{"changed":true}\n');
  assert.throws(() => validation.validateClosedLoopPackage(spec, options), /evidence SHA-256 mismatch/);
  assert.equal(fs.existsSync(path.join(root, '.runtime')), false);
});

test('package materialization and validation work with execution and SQLite imports forbidden', t => {
  const { root, spec } = fixture(t);
  const moduleUrl = pathToFileURL(path.join(project, 'scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs')).href;
  const source = `
    import { registerHooks } from 'node:module';
    import fs from 'node:fs';
    import assert from 'node:assert/strict';
    const loaded=[];
    registerHooks({resolve(name,context,next) {
      if(name==='node:sqlite'||/ai-painter-autonomous-closed-loop-v1|ai-painter-local-autonomy-governance/.test(name))
        throw Error('Forbidden execution dependency: '+name);
      loaded.push(name);return next(name,context);
    }});
    const {materializeAutonomousClosedLoopPackage}=await import(${JSON.stringify(moduleUrl)});
    const spec=${JSON.stringify(spec)};
    const candidate={schemaVersion:'ai-painter-autonomous-closed-loop-candidate-v1',
      packageIdentity:spec.packageIdentity,capabilityVersion:spec.capabilityVersion,
      ownerAuthorizationRequired:false,maxInfrastructureRecoveryAttempts:0,
      outputRoot:spec.outputRoot,programFiles:{adapter:'adapters.mjs'},inputEvidencePaths:['input.json'],
      phaseAdapters:spec.phaseAdapters};
    const options={root:${JSON.stringify(root)},recordedAtUtc:'2026-01-01T00:00:00.000Z'};
    const first=materializeAutonomousClosedLoopPackage(candidate,options);
    const recovered=materializeAutonomousClosedLoopPackage(candidate,{...options,recoverExistingExact:true});
    assert.deepEqual(recovered,first);
    assert.equal(JSON.parse(fs.readFileSync(options.root+'/'+first.manifestPath)).status,'materialized_not_started');
    assert.equal(fs.existsSync(options.root+'/.runtime/ai-painter/autonomous-closed-loop-executions'),false);
    assert.throws(()=>materializeAutonomousClosedLoopPackage(candidate,options),/already exists/);
    console.log(JSON.stringify({loaded:loaded.length,recovered:true}));
  `;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
    encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  assert.equal(child.error, undefined);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(JSON.parse(child.stdout).recovered, true);
});
