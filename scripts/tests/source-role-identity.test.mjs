import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {requiredProgramRoles as supportRoles} from '../lib/ai-painter-execution-source-closure-v1.mjs';
import {requiredProgramRoles as decodeRoles} from '../lib/ai-painter-decode1-entry-weight-quality-source-closure-v1.mjs';
import {collectActualExecutionSources, sourceCollectionReport} from '../lib/ai-painter-decode1-entry-weight-quality-source-closure-v1.mjs';

const localPython = path.resolve(process.platform === 'win32'
  ? 'ml/ai-painter/.venv/Scripts/python.exe' : 'ml/ai-painter/.venv/bin/python');
function pythonExecutable() {
  if (fs.existsSync(localPython)) return localPython;
  const result = spawnSync(process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3'),
    ['-I', '-c', 'import sys; print(sys.executable)'], {windowsHide: true, encoding: 'utf8', timeout: 10000});
  assert.equal(result.status, 0, result.stderr ?? result.error?.message);
  return result.stdout.trim();
}
const python = pythonExecutable();
const capturePath = 'ml/ai-painter/src/ai_painter/complete_world/object_support_structure_failure_capture_v1.py';
const sameCallCapability = 'stage4_mvp256_dry_decode1_entry_weight_quality24_same_call_v1';
const digest = raw => crypto.createHash('sha256').update(raw).digest('hex');

test('current capture import placement retains the reviewed exclusion and actual source identity', () => {
  const root = process.cwd();
  const bind = name => ({path: name, sha256: digest(fs.readFileSync(path.join(root, name)))});
  const sources = collectActualExecutionSources({root, required: {capture: capturePath}, python, bind,
    capabilityVersion: sameCallCapability});
  assert.deepEqual(sources.capture, bind(capturePath));
  const report = sourceCollectionReport();
  const row = report.deferredImportEvidence.find(item => item.path === capturePath);
  assert.deepEqual(row.registration.excludeScopes, ['_joint_program_limit']);
  assert.equal(row.registration.sha256, sources.capture.sha256);
});

test('capture import review rejects even a one-byte unreviewed source change', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-source-identity-'));
  try {
    fs.mkdirSync(path.dirname(path.join(root, capturePath)), {recursive: true});
    fs.writeFileSync(path.join(root, capturePath), Buffer.concat([fs.readFileSync(capturePath), Buffer.from('\n')]));
    const bind = name => ({path: name, sha256: digest(fs.readFileSync(path.join(root, name)))});
    assert.throws(() => collectActualExecutionSources({root, required: {capture: capturePath}, python, bind,
      capabilityVersion: sameCallCapability}), /reviewed late import source changed/u);
  } finally {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^capture-source-identity-/u);
    fs.rmSync(root, {recursive: true});
  }
});

for (const [name, query, moduleName] of [
  ['support', supportRoles, 'object_support_structure_quality_auth_v1'],
  ['decode', decodeRoles, 'decode1_entry_weight_quality_auth_v1'],
]) {
  test(`${name} role query binds the source actually queried, before and after cache use`, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'role-source-identity-'));
    const authPath = `ml/ai-painter/scripts/${moduleName}.py`;
    try {
      fs.mkdirSync(path.dirname(path.join(root, authPath)), {recursive: true});
      fs.writeFileSync(path.join(root, authPath), 'def required_program_roles(capability):\n return {"fixtureRole": "fixture/entry.py"}\n');
      // Different bytes/path must not be used as proof for the fixed Python module.
      fs.writeFileSync(path.join(root, 'unrelated.py'), '# not the module that returns roles\n');
      const input = {root, python, capabilityVersion: 'isolated_fixture', authPath};
      assert.throws(() => query({...input, authPath: 'unrelated.py'}), /role query auth path differs from executed module/u);
      assert.deepEqual(query(input), {fixtureRole: 'fixture/entry.py'});
      assert.deepEqual(query(input), {fixtureRole: 'fixture/entry.py'});
      fs.copyFileSync(path.join(root, authPath), path.join(root, 'same-bytes.py'));
      assert.throws(() => query({...input, authPath: 'same-bytes.py'}), /role query auth path differs from executed module/u);
    } finally {
      assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
      assert.match(path.basename(root), /^role-source-identity-/u);
      fs.rmSync(root, {recursive: true});
    }
  });
}

import {collectActualExecutionSources as collectSupport, sourceCollectionReport as supportReport}
  from '../lib/ai-painter-execution-source-closure-v1.mjs';

for (const [name, collect, report] of [
  ['support', collectSupport, supportReport], ['decode', collectActualExecutionSources, sourceCollectionReport],
]) {
  const failures = [
    ['undefined options', () => undefined],
    ['null options', () => null],
    ['relative root', input => ({...input, root: '.'})],
    ['missing required roles', input => ({...input, required: null})],
    ['array required roles', input => ({...input, required: []})],
    ['missing binder', input => ({...input, bind: null})],
    ['missing source', input => ({...input, required: {entry: 'missing.mjs'}})],
    ['parse failure', input => ({...input, required: {entry: 'invalid.mjs'}})],
    ...(name === 'decode' ? [['unregistered route', input => ({...input, capabilityVersion: 'unknown_route'})]] : [
      ['missing registered policy', input => ({...input, required: {
        finalRgbTrainingProfile: 'ml/ai-painter/scripts/painter_stage4_final_rgb_base_weight_training_profile_v1.py',
        executionPolicy: 'data/ai-painter/system-governance/ai-painter-final-rgb-base-weight-quality-execution-policy-v3.json',
      }})],
    ]),
  ];
  for (const [failure, invalid] of failures) {
    test(name + ' source report is cleared after ' + failure + ' and recovers on success', () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'source-report-reset-'));
      try {
        fs.writeFileSync(path.join(root, 'entry.mjs'), 'throw Error("must never evaluate collected source");');
        fs.writeFileSync(path.join(root, 'invalid.mjs'), 'export {');
        const input = {root, required: {entry: 'entry.mjs'}, bind: name => ({path: name,
          sha256: digest(fs.readFileSync(path.join(root, name)))})};
        const expected = collect(input), success = report();
        assert.equal(success.sourceCount, 1);
        const detached = report(); detached.sourceCount = 900; detached.sourceEdges.length = 0;
        assert.deepEqual(report(), success, 'report callers cannot mutate stored evidence');
        assert.throws(() => collect(invalid(input)), 'invalid input must still fail');
        assert.equal(report(), null, 'failed attempt must not expose preceding success');
        assert.deepEqual(collect(input), expected);
        assert.deepEqual(report(), success, 'next successful attempt publishes its actual report');
      } finally {
        assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
        assert.match(path.basename(root), /^source-report-reset-/u);
        fs.rmSync(root, {recursive: true});
      }
    });
  }
}

for (const [name, query, moduleName] of [
  ['support', supportRoles, 'object_support_structure_quality_auth_v1'],
  ['decode', decodeRoles, 'decode1_entry_weight_quality_auth_v1'],
]) {
  for (const change of ['imported module', 'policy data', 'missing dependency']) {
    test(name + ' role query refreshes unchanged auth after ' + change, () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'source-role-refresh-'));
      const authPath = 'ml/ai-painter/scripts/' + moduleName + '.py';
      try {
        const directory = path.dirname(path.join(root, authPath));
        fs.mkdirSync(directory, {recursive: true});
        const auth = 'from role_provider import roles\ndef required_program_roles(capability):\n return roles()\n';
        const provider = path.join(directory, 'role_provider.py'), policy = path.join(directory, 'roles.json');
        const before = {entry: 'before.mjs'}, after = {entry: 'after.mjs'};
        const providerSource = change === 'policy data'
          ? 'import json\nfrom pathlib import Path\ndef roles():\n return json.loads(Path(__file__).with_name("roles.json").read_text())\n'
          : 'def roles():\n return {"entry": "before.mjs"}\n';
        fs.writeFileSync(path.join(root, authPath), auth);
        fs.writeFileSync(provider, providerSource);
        fs.writeFileSync(policy, JSON.stringify(before));
        const input = {root, python, capabilityVersion: 'isolated_fixture', authPath};
        assert.deepEqual(query(input), before);
        if (change === 'policy data') fs.writeFileSync(policy, JSON.stringify(after));
        else if (change === 'imported module') fs.writeFileSync(provider, 'def roles():\n return {"entry": "after.mjs"}\n');
        else {
          // Remove only this private dependency, then prove a stale result cannot hide failure.
          fs.unlinkSync(provider);
          assert.throws(() => query(input), /registered read-only role query failed/u);
          fs.writeFileSync(provider, 'def roles():\n return {"entry": "after.mjs"}\n');
        }
        assert.deepEqual(query(input), after);
        assert.equal(fs.readFileSync(path.join(root, authPath), 'utf8'), auth);
        assert.deepEqual(query(input), after, 'repeated queries remain valid');
      } finally {
        assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
        assert.match(path.basename(root), /^source-role-refresh-/u);
        fs.rmSync(root, {recursive: true});
      }
    });
  }
}

test('decode reports the complete deficit only after verifying all counted sources', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'decode-source-deficit-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^decode-source-deficit-/u);
    fs.rmSync(root, {recursive: true});
  });
  const paths = Array.from({length: 257}, (_, index) => index + '.json');
  for (const name of paths) fs.writeFileSync(path.join(root, name), '{}');
  const bind = name => ({path: name, sha256: digest(fs.readFileSync(path.join(root, name)))});
  const collect = (names, binder = bind) => collectActualExecutionSources({
    root, required: {}, dynamicPaths: names, bind: binder,
  });
  assert.equal(Object.keys(collect(paths.slice(0, 256))).length, 256);
  assert.throws(() => collect(paths), error => {
    assert.equal(error.boundSourceCount, 257);
    assert.equal(error.maximumEntries, 256);
    assert.equal(error.deficit, 1);
    assert.equal(error.collectedBytes, 514);
    assert.deepEqual(error.sourcePaths, paths);
    return true;
  });
  assert.equal(sourceCollectionReport(), null);
  assert.throws(() => collect(paths, name => {
    if (name === paths.at(-1)) fs.writeFileSync(path.join(root, paths[0]), '[]');
    return bind(name);
  }), /source changed before closure commit/u);
  assert.equal(sourceCollectionReport(), null);
});

test('decode rejects a final source read that finishes after the collection deadline', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'decode-source-deadline-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^decode-source-deadline-/u);
    fs.rmSync(root, {recursive: true});
  });
  const entry = path.join(root, 'entry.json');
  fs.writeFileSync(entry, '{}');
  const sha256 = digest(fs.readFileSync(entry));
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  const read = fs.readFileSync;
  let reads = 0;
  t.mock.method(fs, 'readFileSync', function (file, ...options) {
    const bytes = read.call(this, file, ...options);
    if (file === entry && ++reads === 2) now += 15000;
    return bytes;
  });
  assert.throws(() => collectActualExecutionSources({
    root, required: {entry: 'entry.json'}, bind: name => ({path: name, sha256}),
  }), /read-only source collection deadline/u);
  assert.equal(reads, 2);
  assert.equal(sourceCollectionReport(), null);
});
