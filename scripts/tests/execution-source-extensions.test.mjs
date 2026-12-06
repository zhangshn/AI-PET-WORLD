import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {collectActualExecutionSources as supportCollect} from '../lib/ai-painter-execution-source-closure-v1.mjs';
import {collectActualExecutionSources as decodeCollect} from '../lib/ai-painter-decode1-entry-weight-quality-source-closure-v1.mjs';

test('installed Sharp ESM retains upstream engine checks and identical review pixels', async t => {
  const require = createRequire(import.meta.url);
  const upstream = require('sharp');
  const {default: reviewed} = await import('../lib/review-image-runtime.mjs');
  assert.equal(reviewed.versions.sharp, upstream.versions.sharp);
  const raw = {width: 2, height: 2, channels: 4};
  const rgba = Buffer.from([0, 127, 255, 0, 30, 60, 90, 255, 20, 40, 80, 127, 1, 2, 3, 255]);
  const input = await upstream(rgba, {raw}).png().toBuffer();
  for (const transform of [
    pipeline => pipeline.metadata(),
    pipeline => pipeline.removeAlpha().resize(5, 4, {fit: 'fill', kernel: 'nearest'}).raw().toBuffer({resolveWithObject: true}),
    pipeline => pipeline.resize(8, 8, {kernel: 'nearest'}).png().toBuffer(),
  ]) assert.deepEqual(await transform(reviewed(input)), await transform(upstream(input)));

  const {default: runtime} = await import('../../node_modules/sharp/dist/libvips.mjs');
  const installer = require('../../node_modules/sharp/dist/libvips.cjs');
  const version = Object.getOwnPropertyDescriptor(process.versions, 'node');
  t.after(() => Object.defineProperty(process.versions, 'node', version));
  for (const value of ['19.9.9', '20.8.99', '20.9.0-rc.1', '20.9.0', '20.10.0', '24.0.0-rc.1', '24.14.0']) {
    Object.defineProperty(process.versions, 'node', {...version, value});
    assert.deepEqual(runtime.isUnsupportedNodeRuntime(), installer.isUnsupportedNodeRuntime(), value);
  }
});

for (const [name, collect] of [['support', supportCollect], ['decode', decodeCollect]]) {
  for (const [extension, source] of [
    ['jsx', 'import "./child.cjs"; export const view = <section />;'],
    ['mts', 'import "./child.cjs"; export const value: number = 1;'],
    ['cts', 'const child = require("./child.cjs"); const value: number = 1;'],
  ]) {
    test(`${name}: .${extension} binds transitive dependencies and rejects a missing child without evaluation`, () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'execution-extension-'));
      try {
        const entry = 'main.' + extension;
        fs.writeFileSync(path.join(root, entry), source + '\nthrow new Error("entry must never execute");\n');
        fs.writeFileSync(path.join(root, 'child.cjs'), 'require("./leaf.mjs"); throw new Error("child must never execute");\n');
        fs.writeFileSync(path.join(root, 'leaf.mjs'), 'throw new Error("leaf must never execute");\n');
        const input = {root, required: {entry}, bind: relative => ({path: relative,
          sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex')})};
        const result = collect(input);
        assert.deepEqual(Object.values(result).map(row => row.path).sort(), ['child.cjs', 'leaf.mjs', entry].sort());
        fs.writeFileSync(path.join(root, entry), source.replaceAll('./child.cjs', './missing.cjs'));
        assert.throws(() => collect(input), /unresolved static execution dependency/u);
      } finally {
        assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
        assert.match(path.basename(root), /^execution-extension-/u);
        fs.rmSync(root, {recursive: true});
      }
    });
  }
}

for (const [name, collect] of [['support', supportCollect], ['decode', decodeCollect]]) {
  test(name + ': binds the version data actually used by the installed Windows image provider', {skip:process.platform !== 'win32'}, () => {
    const root = path.resolve(import.meta.dirname, '../..');
    const bind = relative => ({path: relative,
      sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex')});
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/sharp/package.json'), 'utf8'));
    const entries = manifest.version.startsWith('0.34.') ? ['node_modules/sharp/lib/utility.js']
      : ['node_modules/sharp/dist/utility.mjs', 'node_modules/sharp/dist/utility.cjs'];
    for (const entry of entries) {
      const runtimeRequire = createRequire(path.join(root, entry));
      const observed = runtimeRequire.resolve('@img/sharp-' + process.platform + '-' + process.arch + '/versions');
      const logical = path.relative(root, observed).split(path.sep).join('/');
      const bindings = Object.values(collect({root, required:{entry}, bind}));
      assert.deepEqual(bindings.find(x => x.path === logical), bind(logical));
    }
  });
}

test('optional Windows native builds bind only real files and reject invalid provider data', {skip:process.platform !== 'win32'}, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'execution-sharp-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^execution-sharp-/u);
    fs.rmSync(root, {recursive:true});
  });
  const pkg = 'node_modules/sharp', manifest = pkg + '/package.json', entry = pkg + '/dist/sharp.mjs';
  const put = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(root,file)), {recursive:true});
    fs.writeFileSync(path.join(root,file), content);
  };
  const bind = file => ({path:file, sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')});
  const sources = () => Object.values(supportCollect({root, required:{entry}, bind})).map(x => x.path).sort();
  const buildRoot = pkg + '/src/build/Release/';
  const localBuild = buildRoot + 'sharp-win32-' + process.arch + '-0.35.1.node';
  const wasmBuild = buildRoot + 'sharp-wasm32-0.35.1.node';
  put(entry, ['try { require(`../src/build/Release/sharp-${runtimePlatform}-${version}.node`); } catch {}',
    'try { require(`../src/build/Release/sharp-wasm32-${version}.node`); } catch {}'].join('\n'));
  put(manifest, JSON.stringify({name:'sharp',version:'0.35.1'}));
  assert.deepEqual(sources(), [entry, manifest].sort());
  put(localBuild, 'identity fixture only');
  put(wasmBuild, 'identity fixture only');
  assert.deepEqual(sources(), [entry, manifest, localBuild, wasmBuild].sort());
  put(manifest, JSON.stringify({name:'sharp',version:'../invalid'}));
  assert.throws(sources, /provider version/);
  put(entry, 'require(`../other/${runtimePlatform}.node`)');
  assert.throws(sources, /unrecognized Sharp runtime dependency/);
});


test('CommonJS image provider binds real local/native fallbacks and fails on an unknown loader', {skip:process.platform !== 'win32'}, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'execution-sharp-cjs-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^execution-sharp-cjs-/u);
    fs.rmSync(root, {recursive:true});
  });
  const entry = 'node_modules/sharp/lib/sharp.js';
  const native = 'node_modules/sharp/src/build/Release/sharp-win32-' + process.arch + '.node';
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(root,file)), {recursive:true});
    fs.writeFileSync(path.join(root,file), text);
  };
  const bind = file => ({path:file, sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')});
  const loader = 'const paths = [`../src/build/Release/sharp-${runtimePlatform}.node`, "../src/build/Release/sharp-wasm32.node", `@img/sharp-${runtimePlatform}/sharp.node`, "@img/sharp-wasm32/sharp.node"]; for (const path of paths) {try {require(path);break;} catch {}}';
  put(entry, loader);
  const sources = () => Object.values(supportCollect({root, required:{entry}, bind})).map(row => row.path).sort();
  assert.deepEqual(sources(), [entry]);
  put(native, 'bound bytes only; never evaluated');
  assert.deepEqual(sources(), [entry, native].sort());
  put(entry, loader.replace('runtimePlatform', 'unregisteredPlatform'));
  assert.throws(sources, /unknown image platform expression/);
  put(entry, loader.replace('Release/sharp-wasm32.node', 'other/sharp-wasm32.node'));
  assert.throws(sources, /unknown CommonJS image runtime dependency/);
});
