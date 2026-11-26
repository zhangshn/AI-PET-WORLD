import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'

const targets = ['diagnostic','endpoint-gradient','paired-sampling','periodic-layer','rgb-composition','training-result']
const parse = file => ts.createSourceFile(file, fs.readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true)
function declaration(tree,name) {
  const node = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name)
  assert(node); return node.getText(tree).replace('export function','function')
}
const helperFile = 'scripts/lib/exclusive-evidence-write.mjs', helper = declaration(parse(helperFile),'writeExclusiveEvidence')
const sha = data => crypto.createHash('sha256').update(data).digest('hex')
for (const name of targets) {
  const file = `scripts/lib/ai-painter-${name}-shadow-v1.mjs`, tree = parse(file)
  const variables = tree.statements.filter(ts.isVariableStatement).flatMap(n=>n.declarationList.declarations)
  const bytes = variables.find(n=>n.name.getText(tree)==='bytes').getText(tree)
  function load(io) {
    const shared = new Function('fs',helper+';return writeExclusiveEvidence')(io)
    return new Function('fs','path','assert','Buffer','sha','writeExclusiveEvidence',
      `const ${bytes};${['projectFile','bind','persist'].map(n=>declaration(tree,n)).join(';')};return persist`)(io,path,assert,Buffer,sha,shared)
  }
  function fixture(failures=[],existing=null) {
    const calls=[],errors=new Map(failures.map(s=>[s,new Error('fixture:'+s)])),value={label:'检查',count:2},encoded=Buffer.from(JSON.stringify(value,null,2)+'\n')
    const root=path.resolve('private-shadow-write'),target=path.join(root,'result.json');let stored=existing===null?null:Buffer.from(existing)
    const stage=s=>{calls.push(s);if(errors.has(s))throw errors.get(s)}
    const io={
      existsSync:p=>{assert.equal(p,target);stage('exists');return stored!==null},
      openSync:(p,flags)=>{assert.equal(p,target);assert.equal(flags,'wx');stage('open');assert.equal(stored,null);stored=Buffer.alloc(0);return 5},
      writeFileSync:(fd,data)=>{assert.equal(fd,5);stored=Buffer.from(data);stage('write')},
      fsyncSync:fd=>{assert.equal(fd,5);stage('sync')},
      closeSync:fd=>{assert.equal(fd,5);stage('close')},
      readFileSync:p=>{assert.equal(p,target);stage('read');assert(stored!==null);return Buffer.from(stored)},
    }
    return {calls,errors,encoded,value,stored:()=>stored,run:(logical='result.json')=>load(io)(root,logical,value)}
  }
  for(const failures of [[],['exists'],['open'],['write'],['sync'],['close'],['write','close'],['sync','close'],['read']]) {
    test(`${name}: persist ${failures.join('+')||'success'} preserves errors and requires binding readback`,()=>{
      const f=fixture(failures);let result,failure
      try{result=f.run()}catch(error){failure=error}
      if(!failures.length)assert.deepEqual(result,{path:'result.json',sha256:sha(f.encoded)})
      else {assert.equal(result,undefined);if(failures.length===1)assert.equal(failure,f.errors.get(failures[0]));else{assert(failure instanceof AggregateError);assert.equal(failure.cause,f.errors.get(failures[0]));assert.deepEqual(failure.errors,failures.map(s=>f.errors.get(s)))}}
      const expected=['exists']
      if(!failures.includes('exists'))expected.push('open')
      if(!failures.some(s=>s==='exists'||s==='open')){expected.push('write');if(!failures.includes('write'))expected.push('sync');expected.push('close');if(!failures.some(s=>['write','sync','close'].includes(s)))expected.push('read')}
      assert.deepEqual(f.calls,expected)
      if(f.calls.includes('write'))assert.deepEqual(f.stored(),f.encoded,'failed evidence must be preserved')
    })
  }
  test(`${name}: identical existing bytes are reused without opening or writing`,()=>{
    const expected=fixture().encoded,f=fixture([],expected);assert.equal(f.run().sha256,sha(expected));assert.deepEqual(f.calls,['exists','read','read']);assert.deepEqual(f.stored(),expected)
  })
  test(`${name}: conflicting existing bytes are never overwritten`,()=>{
    const f=fixture([],Buffer.from('previous evidence'));assert.throws(()=>f.run(),/immutable output conflict/);assert.deepEqual(f.calls,['exists','read']);assert.equal(f.stored().toString(),'previous evidence')
  })
  test(`${name}: unreadable existing evidence remains a read failure`,()=>{
    const f=fixture(['read'],Buffer.from('previous evidence'));assert.throws(()=>f.run(),e=>e===f.errors.get('read'));assert.deepEqual(f.calls,['exists','read'])
  })
  test(`${name}: unsafe paths refuse before any filesystem access`,()=>{
    for(const logical of ['../escape','data/../escape','F:/outside','data\\outside','']){const f=fixture();assert.throws(()=>f.run(logical));assert.deepEqual(f.calls,[])}
  })
  test(`${name}: helper is imported and included once in prepared source receipts`,()=>{
    const imports=tree.statements.filter(ts.isImportDeclaration);assert(imports.some(n=>n.moduleSpecifier.text==='./exclusive-evidence-write.mjs'))
    const arrays=[];function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='files'&&ts.isArrayLiteralExpression(n.initializer))arrays.push(n.initializer);ts.forEachChild(n,visit)}visit(tree)
    assert.equal(arrays.length,1);assert.equal(arrays[0].elements.filter(e=>ts.isStringLiteral(e)&&e.text===helperFile).length,1)
  })
  test(`${name}: real file bytes, reuse and conflict behavior remain intact`,t=>{
    const parent=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(parent,'shadow-write-test-')),target=path.join(root,'result.json')
    t.after(()=>{assert.equal(path.dirname(root),parent);assert(path.basename(root).startsWith('shadow-write-test-'));fs.rmSync(root,{recursive:true})})
    const persist=load(fs),value={label:'检查',count:2},binding=persist(root,'result.json',value),original=fs.readFileSync(target)
    assert.equal(binding.sha256,sha(original));assert.deepEqual(persist(root,'result.json',value),binding)
    assert.throws(()=>persist(root,'result.json',{count:3}),/immutable output conflict/);assert.deepEqual(fs.readFileSync(target),original)
  })
}
