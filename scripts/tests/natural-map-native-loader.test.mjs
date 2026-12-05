import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import test from 'node:test'

test('console native map graph resolves its shared identity helper before the guarded Store read',async t=>{
  const fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'natural-map-native-loader-'))
  const scripts = path.join(fixture, 'scripts')
  t.after(async () => {
    await fs.unlink(scripts).catch(error => { if (error.code !== 'ENOENT') throw error })
    await fs.rm(fixture, {recursive:true, force:true})
  })
  await fs.symlink(path.resolve('scripts'), scripts, process.platform === 'win32' ? 'junction' : 'dir')
  await fs.mkdir(path.join(fixture, '.runtime'))
  const owner = path.join(fixture, 'data', 'world-runtime', 'mvp-natural-owner-001')
  await fs.mkdir(owner, {recursive:true})
  await fs.writeFile(path.join(owner, 'mvp-natural-world-001.json'), '{}')
  const script=`
    import fs from 'node:fs';
    import assert from 'node:assert/strict';
    import {syncBuiltinESMExports} from 'node:module';
    const original=fs.openSync, failures=[];
    let intercepted=0;
    fs.openSync=function(file,...args){
      if(String(file).replaceAll('\\\\','/').endsWith('/data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json')){
        intercepted++;throw Object.assign(Error('guarded_store_read'),{code:'guarded_store_read'});
      }
      return original.call(this,file,...args);
    };
    syncBuiltinESMExports();
    console.error=(...args)=>failures.push(args.at(-1));
    const {naturalMapReview}=await import('./src/server/local-backup/natural-map-review.mjs');
    process.chdir(process.env.NATURAL_MAP_LOADER_FIXTURE);
    await assert.rejects(naturalMapReview({kind:'summary'}),{code:'natural_map_source_unavailable'});
    assert.equal(intercepted,1,'must reach original reader rather than fail while loading modules');
    assert.equal(failures.length,1);assert.equal(failures[0].code,'guarded_store_read');
    const frame=await import('./src/world/game-map-frame/natural-current-frame.mjs');
    assert.equal(typeof frame.assembleNaturalCurrentFrame,'function');
    // The scoped resolver must be removed even when later reading fails.
    await assert.rejects(import('./src/world/runtime-core/source-fact-identity'),{code:'ERR_MODULE_NOT_FOUND'});
  `
  const result=spawnSync(process.execPath,['--input-type=module','--eval',script],{
    cwd:process.cwd(),env:{...process.env,NATURAL_MAP_LOADER_FIXTURE:fixture},encoding:'utf8',timeout:20000,windowsHide:true,
  })
  assert.equal(result.error,undefined)
  assert.equal(result.status,0,result.stdout+result.stderr)
})

test('direct native frame import works in a fresh process without the console loader',()=>{
  const result=spawnSync(process.execPath,['--input-type=module','--eval',`
    import assert from 'node:assert/strict';
    const frame=await import('./src/world/game-map-frame/natural-current-frame.mjs');
    assert.equal(typeof frame.assembleNaturalCurrentFrame,'function');
    await assert.rejects(import('./src/world/runtime-core/source-fact-identity'),{code:'ERR_MODULE_NOT_FOUND'});
  `],{cwd:process.cwd(),encoding:'utf8',timeout:20000,windowsHide:true})
  assert.equal(result.error,undefined)
  assert.equal(result.status,0,result.stdout+result.stderr)
})
