import {createNodeSourceCollector,nodeImports} from './execution-source-imports.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Each reader retains its own pinned directory identities and observed source hashes.
export function createQualificationSourceReader({logical,hash,resolveOwnedStopProjectDirectory}) {
function createHostPaths(root){
  assert(path.isAbsolute(root));const pins=new Map();
  function directory(name){logical(name);let resolved;
    for(let i=1;i<=name.split('/').length;i++){const part=name.split('/').slice(0,i).join('/');resolved=resolveOwnedStopProjectDirectory(root,part);
      const stat=fs.statSync(resolved,{bigint:true}),pin=[resolved,stat.dev,stat.ino,fs.realpathSync(resolved)].join('|');
      if(pins.has(part))assert.equal(pins.get(part),pin,'directory identity changed');else pins.set(part,pin);}return resolved;}
  function file(name){logical(name);const target=path.join(directory(path.posix.dirname(name)),path.posix.basename(name));
    if(fs.existsSync(target)){const stat=fs.lstatSync(target);assert(stat.isFile()&&!stat.isSymbolicLink(),'regular unredirected file required');}return target;}
  return {directory,file,mkdir(name){const target=path.join(directory(path.posix.dirname(logical(name))),path.posix.basename(name));if(!fs.existsSync(target))fs.mkdirSync(target);return directory(name);}};
}
function createReader(root){const paths=createHostPaths(root),observed=new Map();
  const reader={paths,bytes(name,expected,maximum=64*1024**2){const file=paths.file(name),before=fs.statSync(file);assert(before.size<=maximum,'input byte ceiling');
    const raw=fs.readFileSync(file);assert.equal(raw.length,before.size);const sha=hash(raw);if(expected!==undefined)assert.equal(sha,expected,'source SHA mismatch: '+name);
    if(observed.has(name))assert.equal(sha,observed.get(name),'source changed: '+name);observed.set(name,sha);return raw;},
    bound(value){const raw=reader.bytes(value.path,value.sha256);if(value.bytes!==undefined)assert.equal(raw.length,value.bytes);return JSON.parse(raw);},
    verifyStable(){for(const [name,sha] of observed)reader.bytes(name,sha);},receipts(){return [...observed].map(([path,sha256])=>({path,sha256}));}};return reader;
}
  return {createHostPaths,createReader};
}

// Expand only the Node side of the version-specific qualification roots. Both
// the original roots and newly discovered files go through this run's reader.
export function collectQualificationNodeSources({root, reader, rows, deadline, requireDeadline, logical, hash}) {
  const pending = [...rows.keys()];
  const addNode = createNodeSourceCollector(root, deadline, name => {
    logical(name);
    if (rows.has(name)) return;
    const bytes = reader.bytes(name);
    assert(bytes.length <= 1048576, 'Node source individual bound');
    rows.set(name, {path: name, sha256: hash(bytes)});
    pending.push(name);
    if (rows.size > 256) {
      const error = new Error('qualification actual source closure exceeds256 at '+name);
      error.sourcePaths = [...rows.keys()];
      throw error;
    }
  });
  for (let index = 0; index < pending.length; index++) {
    requireDeadline(deadline);
    const name = pending[index];
    if (!/\.(?:mjs|cjs|js|jsx|ts|tsx|mts|cts)$/u.test(name)) continue;
    const bytes = reader.bytes(name, rows.get(name).sha256);
    for (const edge of nodeImports(bytes.toString('utf8'), {sourcePath: name, edges: true})) {
      addNode(edge, name);
    }
  }
}

export function readQualificationSourceInputs(rows, base, reader, frozenInactiveFunctions) {
  const basePaths = new Set(base.map(binding => binding.path));
  let total = 0;
  const sources = Array.from(rows.values(), binding => {
    const raw = reader.bytes(binding.path, binding.sha256);
    assert(raw.length <= 1048576);
    total += raw.length;
    return {
      path: binding.path,
      source: raw.toString('utf8'),
      base: basePaths.has(binding.path),
      inactiveFunctions: binding.path.endsWith('.py') ? frozenInactiveFunctions(binding.path, raw, binding) : [],
    };
  });
  assert(total <= 16777216, 'complete source byte limit');
  return sources;
}
