import {pythonExecutionImportAst as pythonAst, nodeImports, pythonSourceResolver, createNodeSourceCollector} from './execution-source-imports.mjs';
// Read-only dependency collection for local execution sources.
// No imports/evaluation of collected project modules and no runner/process owner.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const digest = raw => crypto.createHash('sha256').update(raw).digest('hex');
let lastSourceCollectionReport=null;
export function sourceCollectionReport(){return lastSourceCollectionReport===null?null:structuredClone(lastSourceCollectionReport);}

function collectActualExecutionSources(options) {
  // Invalidate before argument, route or policy checks can fail.
  lastSourceCollectionReport=null;
  const {root, required, dynamicPaths=[], python, bind}=options;
  assert.ok(path.isAbsolute(root));
  assert.ok(required && typeof required === 'object' && !Array.isArray(required));
  assert.equal(typeof bind, 'function');
  const pending=[], seen=new Map(), roles=new Map(), sourceEdges=[];
  const deadline=Date.now()+15000;let collectedBytes=0;
  const maximumEntries=256;
  const includedLateImports=[];
  const logical = name => {
    assert.equal(typeof name, 'string');
    assert.ok(name && !/[\\:\x00-\x1f\x7f]/u.test(name) && !name.startsWith('/')
      && name.split('/').every(v => v && v!=='.' && v!=='..'), 'unsafe execution source');
    return name;
  };
  const add = (name, role=null,from=null) => {
    name=logical(name);
    if(from)sourceEdges.push({from,to:name});
    if(role){assert.match(role,/^[A-Za-z0-9._-]{1,80}$/u);assert.ok(!['__proto__','constructor','prototype'].includes(role));
      const previous=roles.get(name);assert.ok(!previous || previous===role, 'required role duplicates an actual path');roles.set(name,role);}
    if(!seen.has(name)){seen.set(name,null);pending.push(name);if(seen.size>maximumEntries){const error=new Error('complete actual execution closure exceeds'+maximumEntries+' entries at '+name);error.sourcePaths=[...seen.keys()];error.sourceEdges=sourceEdges;error.collectedBytes=collectedBytes;error.boundSourceCount=[...seen.values()].filter(Boolean).length;throw error;}}
  };
  for(const [role,name] of Object.entries(required))add(name,role,'required:'+role);
  for(const name of dynamicPaths)add(name,null,'registered-dynamic');
  const addPython=pythonSourceResolver(root,add);
  const addNode = createNodeSourceCollector(root,deadline,add);
  while(pending.length){
    assert.ok(Date.now()<deadline,'read-only source collection deadline');
    const batch=pending.splice(0), pythonBatch=[];
    for(const name of batch){
      const binding=bind(name), raw=fs.readFileSync(path.join(root,name));
      assert.equal(binding.path,name);assert.equal(binding.sha256,digest(raw),'source changed during collection');
      assert.ok(raw.length<=1048576,'execution source file ceiling');seen.set(name,binding);
      collectedBytes+=raw.length;assert.ok(collectedBytes<=16777216,'complete execution source byte ceiling');
      if(name.endsWith('.py')){
        pythonBatch.push({path:name,source:raw.toString('utf8'),deferredSurface:null});continue;
      }
      if(!/\.(?:mjs|cjs|js|jsx|ts|tsx|mts|cts)$/u.test(name))continue;
      for(const edge of nodeImports(raw.toString('utf8'),{sourcePath:name,edges:true}))addNode(edge,name);
    }
    if(pythonBatch.length){
      assert.equal(typeof python,'string');assert.ok(path.isAbsolute(python),'bound Python required for AST parsing');
      const parsed=spawnSync(python,['-I','-B','-X','utf8','-c',pythonAst],{input:JSON.stringify(pythonBatch),encoding:'utf8',
        timeout:Math.max(1,deadline-Date.now()),maxBuffer:8*1024*1024,windowsHide:true,env:{...process.env,OMP_NUM_THREADS:'2',MKL_NUM_THREADS:'2'}});
      assert.equal(parsed.status,0,'read-only Python AST parse failed: '+String(parsed.stderr).slice(0,2048));
      for(const row of JSON.parse(parsed.stdout)){
        assert.equal(row.excludedLateImports.length,0,"unexpected excluded execution import");
        for(const item of row.imports){
          if(item.scope)includedLateImports.push({path:row.path,...item});
          addPython(item.module,row.path,item.level);
          for(const name of item.names)if(name!=='*')addPython([item.module,name].filter(Boolean).join('.'),row.path,item.level);
        }
      }
    }
    assert.ok(seen.size<=maximumEntries,'complete actual execution closure exceeds'+maximumEntries+' entries');
  }
  const result={};let bytes=0;
  for(const [name,binding] of [...seen].sort(([a],[b])=>a.localeCompare(b))){
    const raw=fs.readFileSync(path.join(root,name));assert.equal(digest(raw),binding.sha256,'source changed before closure commit');bytes+=raw.length;
    assert.ok(bytes<=16777216,'complete execution source byte ceiling');
    result[roles.get(name)??('source-'+digest(Buffer.from(name)).slice(0,24))]=binding;
  }
  assert.equal(Object.keys(result).length,seen.size,'source role collision');
  lastSourceCollectionReport={schemaVersion:'registered-execution-source-collection-report-v1',
    jointProfile:false,sourceCount:seen.size,totalBytes:bytes,sourceEdges,
    deferredImportEvidence:[],includedLateImports,reviewedCallers:null,loadedSourceRejection:'painter_stage4_object_support_structure_quality_worker_v1.verify_loaded_sources remains unchanged'};
  return result;
}



// Query imported providers and policy data each time; the auth digest alone
// cannot identify their current role definitions.
function requiredProgramRoles({root,python,capabilityVersion,authPath}){
  assert.equal(authPath,'ml/ai-painter/scripts/object_support_structure_quality_auth_v1.py','role query auth path differs from executed module');
  const source=fs.readFileSync(path.join(root,authPath)),before=digest(source);
  const code="import json,sys;from pathlib import Path;root=Path(sys.argv[1]);sys.path[:0]=[str(root/'ml/ai-painter/scripts'),str(root/'ml/ai-painter/src')];import object_support_structure_quality_auth_v1 as auth;print(json.dumps(auth.required_program_roles(sys.argv[2]),sort_keys=True))";
  const call=spawnSync(python,['-I','-B','-c',code,root,capabilityVersion],{encoding:'utf8',timeout:15000,maxBuffer:1048576,windowsHide:true,
    env:{...process.env,OMP_NUM_THREADS:'2',MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2'}});
  assert.equal(call.status,0,'registered read-only role query failed: '+JSON.stringify({
    exitCode:call.status,signal:call.signal??null,errorCode:call.error?.code??null,
    timeoutMs:15000,stderr:String(call.stderr??'').slice(0,256),
  }));
  assert.equal(digest(fs.readFileSync(path.join(root,authPath))),before,'auth changed across role query');
  const roles=JSON.parse(call.stdout);assert.ok(roles&&typeof roles==='object'&&!Array.isArray(roles));
  return {...roles};
}

export {collectActualExecutionSources,requiredProgramRoles,nodeImports};
