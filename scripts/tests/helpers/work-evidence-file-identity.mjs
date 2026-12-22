import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// A one-inode change beyond Number.MAX_SAFE_INTEGER is visible only to a
// reader that keeps the bigint identity from both sides of the evidence read.
export async function withWorkFileIdentity(t, file, scenario, observe) {
  const { lstatSync, readFileSync } = fs
  let read = false
  const statMock = t.mock.method(fs, 'lstatSync', (target, options) => {
    const stat = lstatSync(target, options)
    if (target === file) {
      const inode = 9007199254740992n + (read && scenario === 'file-replaced' ? 1n : 0n)
      const device = 7n + (read && scenario === 'device-replaced' ? 1n : 0n)
      stat.ino = options?.bigint ? inode : Number(inode)
      stat.dev = options?.bigint ? device : Number(device)
    }
    return stat
  })
  let readMock
  try {
    readMock = t.mock.method(fs, 'readFileSync', (target, ...args) => {
      const bytes = readFileSync(target, ...args)
      if (target === file) read = true
      return bytes
    })
    return await observe()
  } finally {
    readMock?.mock.restore()
    statMock.mock.restore()
  }
}

function verifiedFixture({root,dev,ino}) {
  const stat=fs.lstatSync(root,{bigint:true})
  assert(stat.isDirectory()&&!stat.isSymbolicLink()&&ino!==0n&&stat.dev===dev&&stat.ino===ino)
  const owned=fs.realpathSync.native(root)
  assert.equal(path.dirname(owned),fs.realpathSync.native(os.tmpdir()))
  assert.match(path.basename(owned),/^local-backup-work-[A-Za-z0-9]{6}$/)
  const pending=[owned]
  let bytes=0,files=0
  while(pending.length){
    const dir=pending.pop()
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      assert(!entry.isSymbolicLink()&&(entry.isFile()||entry.isDirectory()))
      const file=path.join(dir,entry.name)
      if(entry.isDirectory())pending.push(file)
      else{files++;bytes+=fs.lstatSync(file).size}
    }
  }
  assert.equal(fs.readFileSync(path.join(owned,'.local-work-private-fixture'),'utf8'),'local-work-test-only')
  return {root,owned,files,bytes}
}

export function installWorkFixtures(test,receipt) {
  // Only retire successful synthetic fixtures allocated by this test context.
  // afterEach precedes per-test after hooks, so append cleanup behind dispose.
  const ownedFixtures=new WeakMap(),pendingFixtures=new Set()
  test.after(t=>{
    for(const root of pendingFixtures)t.diagnostic('retained private fixture: '+root)
  })
  test.afterEach(t=>{
    const roots=ownedFixtures.get(t)
    if(!roots)return
    t.after(()=>{
      if(t.passed!==true)return
      const checked=inspect(t)
      for(const {root,owned,files,bytes} of checked){
        fs.rmSync(owned,{recursive:true})
        pendingFixtures.delete(root)
        t.diagnostic(JSON.stringify({[receipt]:'released',files,bytes}))
      }
    })
  })

  function create(t) {
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'local-backup-work-'))
    pendingFixtures.add(root)
    const {dev,ino}=fs.lstatSync(root,{bigint:true})
    if(!ownedFixtures.has(t))ownedFixtures.set(t,[])
    ownedFixtures.get(t).push({root,dev,ino})
    fs.writeFileSync(path.join(root,'.local-work-private-fixture'),'local-work-test-only')
    return root
  }

  function inspect(t) {
    return ownedFixtures.get(t).map(verifiedFixture)
  }
  return {create,inspect,identity:t=>({...ownedFixtures.get(t)[0]}),verify:verifiedFixture}
}
