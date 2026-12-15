import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {after,before} from 'node:test'

const world='mvp-natural-world-001'
const store='data/world-runtime/mvp-natural-owner-001/'+world+'.json'
const archivedHead='690f3ae2d6882391323fa8403e9c2a27ccb6a718de758619aedd7e5941f58b6f'

export function readArchivedDay30Store(project=process.cwd()){
  const input='.runtime/ai-painter/natural-world-live-map-inputs/'+world+'/'+archivedHead+'/input.json'
  const desc=JSON.parse(fs.readFileSync(path.join(project,input)))
  assert.deepEqual(desc.head,{path:store,sha256:archivedHead})
  assert(desc.currentSnapshot.path.startsWith(store+'.evolution/') && !desc.currentSnapshot.path.includes('..'))
  const bytes=fs.readFileSync(path.join(project,desc.currentSnapshot.path))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),archivedHead)
  return {bytes,record:JSON.parse(bytes),fileSha256:archivedHead,path:path.join(project,store)}
}

// The enrolled preview and its sealed review describe this exact historical Store.
// Give the real readers a private head. All shared code and evidence are read only.
export function installArchivedNaturalFrameFixture(){
  const project=fs.realpathSync(process.cwd())
  let sandbox
  let tmp
  const mounts=[]
  before(()=>{
    const {bytes}=readArchivedDay30Store(project)
    tmp=fs.realpathSync(path.join(project,'tmp'))
    sandbox=fs.mkdtempSync(path.join(tmp,'frame-reader-'))
    for(const name of ['.runtime','scripts']){
      const link=path.join(sandbox,name)
      fs.symlinkSync(fs.realpathSync(path.join(project,name)),link,process.platform==='win32'?'junction':'dir')
      mounts.push(link)
    }
    const head=path.join(sandbox,store)
    fs.mkdirSync(path.dirname(head),{recursive:true});fs.writeFileSync(head,bytes,{flag:'wx'})
    const contract='data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json'
    fs.mkdirSync(path.dirname(path.join(sandbox,contract)),{recursive:true})
    fs.copyFileSync(path.join(project,contract),path.join(sandbox,contract),fs.constants.COPYFILE_EXCL)
    process.chdir(sandbox)
  })
  after(()=>{
    process.chdir(project)
    if(!sandbox)return
    assert.equal(path.dirname(fs.realpathSync(sandbox)),tmp)
    for(const link of mounts){assert(fs.lstatSync(link).isSymbolicLink());fs.unlinkSync(link)}
    fs.rmSync(sandbox,{recursive:true})
  })
  return {project,store}
}
