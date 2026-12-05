import { createHash } from 'node:crypto'
import { open, realpath, readFile, lstat } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { projectRoot, physicalRuntimeRoot, coldRunsRoot, catalogPath, migrationsRoot } from '../../../scripts/lib/ai-pet-world-storage.mjs'

const SHA = /^[a-f0-9]{64}$/
export class HistoryError extends Error {
  constructor(code, status = 409) { super(code); this.status = status }
}
export function requireFact(value, code, status = 409) { if (!value) throw new HistoryError(code, status) }
function inside(root, file) { const relative = path.relative(root, file); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)) }

// The running project's configured runtime mount is the only external read root.
// A caller-supplied checkout cannot grant an arbitrary disk or change this binding.
async function resolveHistoryFile(root, logical) {
  requireFact(typeof logical === 'string' && !logical.includes('\\') && !logical.split('/').some(p => p === '..' || p === '.' || p === '') && /^(?:\.runtime|data|cold)\//.test(logical), 'history_path_outside_root')
  const base = await realpath(root)
  const namespace = logical.split('/')[0]
  const logicalRoot = path.join(base, namespace)
  const resolvedRoot = await realpath(logicalRoot)
  const registered = namespace === '.runtime' && base === await realpath(projectRoot)
    && resolvedRoot === await realpath(physicalRuntimeRoot).catch(() => null)
  requireFact(inside(base, resolvedRoot) || registered, 'history_unregistered_mount')
  try {
    const resolved = await realpath(path.join(base, logical))
    requireFact(inside(resolvedRoot, resolved), 'history_symlink_escape')
    return {filename:resolved, archive:null}
  } catch(error) {
    if(error.code !== 'ENOENT' || base !== await realpath(projectRoot)) throw error
    const archived = await registeredArchive(base,logical)
    if(!archived) throw error
    return archived
  }
}
export async function safePath(root, logical) { return (await resolveHistoryFile(root,logical)).filename }

// Historical reads only. Current execution admission never uses this resolver.
// A missing hot artifact can be read only through a completed registered cold
// migration, its immutable plan and its verified per-file mapping.
const archivePlans=new Map()
async function unchangedPhysicalPath(file,root){
  const resolvedRoot=await realpath(root)
  requireFact(resolvedRoot.toLowerCase()===path.resolve(root).toLowerCase()&&inside(resolvedRoot,file),'history_archive_root_conflict')
  let current=resolvedRoot
  for(const part of path.relative(resolvedRoot,file).split(path.sep).filter(Boolean)){
    current=path.join(current,part);const info=await lstat(current)
    requireFact(!info.isSymbolicLink()&&(await realpath(current)).toLowerCase()===current.toLowerCase(),'history_archive_symlink')
  }
  return current
}
const revision=stat=>[String(stat.dev),String(stat.ino),String(stat.size),String(stat.mtimeNs),String(stat.ctimeNs),String(stat.nlink)].join(':')
async function archiveMapping(logical){
  try { const info=await lstat(catalogPath); requireFact(info.isFile()&&!info.isSymbolicLink(),'history_archive_catalog_conflict') }
  catch(error) { if(error.code==='ENOENT')return null; throw error }
  const began=Date.now()
  for(;;){
    let db
    try{
      db=new DatabaseSync(catalogPath,{readOnly:true})
      db.exec('PRAGMA query_only=ON')
      return db.prepare(`SELECT a.physical_uri,a.byte_size,a.sha256,a.migration_id,
      m.status,m.source_root,m.destination_root,m.manifest_sha256,m.detail_json,
      c.verified,c.source_bytes,c.destination_bytes,c.source_sha256,c.destination_sha256
      FROM artifacts a JOIN migration_runs m ON m.migration_id=a.migration_id
      JOIN migration_file_checks c ON c.migration_id=a.migration_id AND c.logical_path=a.logical_path
      WHERE a.logical_path=? AND a.storage_layer='cold'`).get(logical)
    }catch(error){
      const transient=Number.isInteger(error.errcode)&&[5,6].includes(error.errcode&255)
      if(!transient||Date.now()-began>=1500)throw error
    }finally{db?.close()}
    // Yield the server thread while a bounded catalogue writer commits.
    await new Promise(resolve=>setTimeout(resolve,25))
  }
}
async function registeredArchive(base,logical){
  const row=await archiveMapping(logical)
  if(!row)return null
  const detail=JSON.parse(row.detail_json),binding=detail.planBinding
  requireFact(row.status==='verified_archived'&&detail.kind==='retired-content-cold-archive-v1'
    &&path.resolve(row.source_root).toLowerCase()===base.toLowerCase()&&row.verified===1
    &&SHA.test(row.sha256)&&row.source_sha256===row.sha256&&row.destination_sha256===row.sha256
    &&Number.isSafeInteger(row.byte_size)&&row.byte_size>=0&&row.source_bytes===row.byte_size&&row.destination_bytes===row.byte_size
    &&binding&&binding.sha256===row.manifest_sha256,'history_archive_mapping_conflict')
  const manifest=await unchangedPhysicalPath(path.resolve(binding.path),migrationsRoot),before=await lstat(manifest,{bigint:true})
  requireFact(before.isFile()&&before.nlink===1n&&before.size<=8388608n,'history_archive_manifest_limit')
  let cached=archivePlans.get(binding.sha256)
  if(!cached||cached.file!==manifest||cached.revision!==revision(before)){
    const raw=await readFile(manifest),after=await lstat(manifest,{bigint:true})
    requireFact(revision(before)===revision(after)&&createHash('sha256').update(raw).digest('hex')===binding.sha256,'history_archive_manifest_changed')
    const plan=JSON.parse(raw.toString('utf8'))
    requireFact(plan.schemaVersion==='retired-content-cold-archive-v1'&&plan.migrationId===row.migration_id
      &&plan.sourceRoot===row.source_root&&plan.destinationRoot===row.destination_root
      &&Array.isArray(plan.files)&&plan.files.length<=5000,'history_archive_manifest_conflict')
    cached={file:manifest,revision:revision(after),files:new Map(plan.files.map(item=>[item.logicalPath,item]))}
    requireFact(cached.files.size===plan.files.length,'history_archive_duplicate_mapping')
    if(archivePlans.size>=2)archivePlans.delete(archivePlans.keys().next().value)
    archivePlans.set(binding.sha256,cached)
  }
  const item=cached.files.get(logical),expected=path.join(row.destination_root,...logical.split('/'))
  requireFact(item&&item.archivePath===expected&&row.physical_uri===expected
    &&item.sha256===row.sha256&&item.bytes===row.byte_size,'history_archive_file_conflict')
  const filename=await unchangedPhysicalPath(expected,coldRunsRoot)
  return {filename,archive:{sha256:row.sha256,bytes:row.byte_size}}
}

export async function bytes(root, logical, maximum, expected) {
  const {filename,archive} = await resolveHistoryFile(root, logical)
  const handle = await open(filename, 'r')
  try {
    const meta = await handle.stat()
    requireFact(meta.isFile(), 'history_not_regular_file')
    requireFact(meta.size <= maximum, 'history_byte_limit', 413)
    const buffer = Buffer.alloc(meta.size + 1)
    let used = 0
    while (used < buffer.length) { const read = await handle.read(buffer, used, buffer.length - used, used); if (!read.bytesRead) break; used += read.bytesRead }
    requireFact(used === meta.size, 'history_file_changed')
    const value = buffer.subarray(0, used)
    const digest = createHash('sha256').update(value).digest('hex')
    if (archive) requireFact(value.length===archive.bytes&&digest===archive.sha256,'history_archive_sha_mismatch')
    if (expected !== undefined) requireFact(SHA.test(expected) && digest === expected, 'history_sha_mismatch')
    return { value, sha256: digest }
  } finally { await handle.close() }
}
