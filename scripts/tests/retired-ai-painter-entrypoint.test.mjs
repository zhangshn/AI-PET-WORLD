import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {catalogPath} from '../lib/ai-pet-world-storage.mjs';
import {verifyRetiredCommandExposure} from '../lib/ai-painter-current-entrypoint-command.mjs';
import {verifyStage4CoreRetiredBoundary} from '../check-ai-painter-stage4-core.mjs';

const registryPath = 'data/ai-painter/system-governance/ai-painter-current-entrypoint-registry-v1.json';
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));

test('the active source tree excludes executables recorded as retired in the local archive', {
  skip: !fs.existsSync(catalogPath) && 'local archive catalog unavailable',
}, () => {
  const catalog = new DatabaseSync(catalogPath, {readOnly: true});
  try {
    const files = catalog.prepare(`
      SELECT a.logical_path AS file
      FROM artifacts a JOIN migration_runs m ON m.migration_id = a.migration_id
      WHERE a.storage_layer = 'cold' AND m.status = 'verified_archived'
        AND (a.logical_path GLOB 'src/*' OR a.logical_path GLOB 'scripts/*'
          OR a.logical_path GLOB 'ml/*' OR a.logical_path GLOB 'services/*')
    `).all();
    for (const {file} of files) {
      assert(!path.isAbsolute(file) && !file.split(/[/\\]/u).includes('..'), file);
      assert.equal(fs.lstatSync(file, {throwIfNoEntry: false}), undefined, file);
    }
  } finally {
    catalog.close();
  }
});

test('the condition guide rejects a pack bound to another task before writing', t => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'condition-guide-binding-'));
  t.after(() => fs.rmSync(scratch, {recursive: true, force: true}));
  const write = (name, value) => fs.writeFileSync(path.join(scratch, name), JSON.stringify(value));
  write('task.json', {taskId: 'B', taskSha256: 'b'.repeat(64), worldId: 'world', dictionaryVersionId: 'current'});
  write('pack.json', {taskId: 'A', taskSha256: 'a'.repeat(64), worldId: 'world', dictionaryVersionId: 'current'});
  const result = spawnSync(process.execPath, [path.resolve('scripts/build-current-world-condition-guide.mjs'),
    '--task', 'task.json', '--condition-pack', 'pack.json'], {cwd: scratch, encoding: 'utf8'});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /condition pack differs from the fixed task/u);
  assert.deepEqual(fs.readdirSync(scratch).sort(), ['pack.json', 'task.json']);
});

test('world visual entry points expose only the source-bound builders', async () => {
  const facts = await import('../build-current-world-visual-fact-manifest.mjs');
  const task = await import('../build-current-world-visual-generation-task-package.mjs');
  assert.deepEqual(Object.keys(facts), ['buildWorldVisualFactManifestFromNaturalFacts']);
  assert.deepEqual(Object.keys(task), ['buildInitialNaturalWorldVisualTask']);
  const scripts = read('package.json').scripts;
  for (const name of ['run:complete-game-world', 'migrate:current-world-connectivity',
    'write:world-visual-dictionary-agent-review', 'audit:ai-assisted-autoencoder-version-comparison']) {
    assert.equal(Object.hasOwn(scripts, name), false, name);
  }
});

test('Stage4 nested check inventory cannot dispatch retired entrypoints', () => {
  assert.equal(verifyStage4CoreRetiredBoundary(process.cwd()), true);
  const registry = read(registryPath), entries = read(registry.retiredEntrypointIndex.path).retiredEntrypoints;
  for (const entry of entries) assert.throws(() => verifyStage4CoreRetiredBoundary(process.cwd(), [
    ['private-retired-regression', process.execPath, [entry.entryFile]],
  ]), /undeclared retired source reference/u);
});

test('new aliases cannot bypass retirement through literal source references', () => {
  const registry = read(registryPath), entries = read(registry.retiredEntrypointIndex.path).retiredEntrypoints;
  const scripts = read('package.json').scripts;
  assert.equal(verifyRetiredCommandExposure(scripts, entries).length, 0);
  const target = entries.find(entry => entry.entryFile.includes('controlled-smoke')).entryFile;
  for (const command of [
    `node ${target}`, `node "${target}"`, `node '${target}'`,
    `node ${target.replaceAll('/', '\\')}`, `node ${target.toUpperCase()}`,
    `node ${target} --force`, `echo ready && node ${target}`,
    `cd scripts && node ${target.split('/').at(-1)}`, `node F:\\ai-pet-world\\${target.replaceAll('/', '\\')}`,
    `node -e "import('./${target}')"`,
  ]) {
    assert.throws(() => verifyRetiredCommandExposure({...scripts, 'run:accidental-old-alias': command}, entries), /undeclared retired source reference/u);
  }
  const gate = 'check:ai-painter-contract-semantic-alignment';
  const historical = 'node scripts/check-ai-painter-stage4-bounded-candidate-planner.mjs';
  for (const replacement of [historical, historical + ' --force', historical + ' ; node other.mjs', historical + ' && ' + historical]) {
    assert.throws(() => verifyRetiredCommandExposure({...scripts, [gate]: scripts[gate] + ' && ' + replacement}, entries), /undeclared retired source reference/u);
  }
  assert.equal(scripts[gate].split(' && ').filter(command => command === 'node --test scripts/tests/stage4-historical-contracts.test.mjs').length, 1, 'historical CPU coverage must remain in the composite gate');
});

test('the 42 retired npm names, hooks and original entry files are absent', () => {
  const registry = read(registryPath);
  const entries = read(registry.retiredEntrypointIndex.path).retiredEntrypoints;
  assert.equal(entries.length, 42);
  const scripts = read('package.json').scripts;
  for (const entry of entries) {
    assert.equal(fs.lstatSync(entry.entryFile, {throwIfNoEntry: false}), undefined);
    for (const name of [entry.packageScript, 'pre' + entry.packageScript, 'post' + entry.packageScript]) {
      assert.throws(() => verifyRetiredCommandExposure({...scripts, [name]: 'node --version'}, entries),
        /retired npm entry still present/u);
    }
  }
});
