// Shared CPU-only training state fixture and injected TypeScript loader.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

export const emptySummary={total:0,running:0,success:0,failed:0,error:0,blocked:0,info:0,lastEvent:null}

export function load(file,resolve,clock=Date) {
  const source=fs.readFileSync(file,'utf8')
    .replace('createRequire(import.meta.url)','createRequire("file:///private-catalog-fixture.mjs")')
    .replace('const require = createRequire','const catalogRequire = createRequire')
    .replace('const sqlite = require("node:sqlite")','const sqlite = catalogRequire("node:sqlite")')
  const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  const exports={};new Function('require','exports','Date',output)(resolve,exports,clock);return exports
}

export function stateFixture({journal,marker,indexed=null,indexedReader,fsOperations={},uuid,recordEvent,clock=Date}={}) {
  const reads=[]
  const state=load('src/server/ai-painter-training-state.ts',id=>{
    if(id==='node:path')return path
    if(id==='node:crypto')return {randomUUID:uuid??(()=>{throw Error('read must not allocate event identity')})}
    if(id==='@/server/ai-pet-world-storage')return {aiPainterRuntimeRoot:path.resolve('private-ledger-fixture')}
    if(id==='@/server/ai-pet-world-storage-catalog')return {readIndexedTrainingProcessLedger:indexedReader??(()=>indexed),indexTrainingProcessEvent:recordEvent??(()=>{throw Error('read must not write index')})}
    if(id==='node:fs/promises')return {readFile:async file=>{
      reads.push(file)
      const value=file.endsWith('degraded.json')?marker:file.endsWith('events.jsonl')?journal:undefined
      if(value instanceof Error)throw value
      if(value===undefined)throw Object.assign(Error('private absent'),{code:'ENOENT'})
      return value
    },...fsOperations}
    throw Error('unexpected dependency '+id)
  },clock)
  return {state,reads}
}
