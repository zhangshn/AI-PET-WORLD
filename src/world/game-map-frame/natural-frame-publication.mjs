import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

// The player query has already been authorized. A missing native pointer
// never permits a read from the candidate, research or training folders.
export async function readPublishedNaturalFrame({record,fileSha256}){
  if(record?.worldId!=='mvp-natural-world-001'||record.ownerId!=='mvp-natural-owner-001'||
     !/^[0-9a-f]{64}$/.test(fileSha256))return {status:'conflict'}
  try{
    // Most worlds do not yet have a release. Avoid loading the CLI graph on
    // every session read. ENOENT from a dependency isn't a missing pointer.
    const logical='.runtime/game-map-runtime-frame/worlds/mvp-natural-world-001/current-native-frame.json'
    try{fs.lstatSync(logical)}catch(error){if(error.code==='ENOENT')return {status:'missing'};throw error}
    const url=pathToFileURL(path.join(process.cwd(),'scripts','lib','natural-frame-publication.mjs'))
    const {readRegisteredNaturalFrame}=await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url.href)
    return await readRegisteredNaturalFrame(record,fileSha256)
  }catch(error){
    if(error?.code==='ERR_ASSERTION')return {status:'conflict'}
    if(error?.productionAdmitted===false)return {status:'unverified'}
    return {status:'unavailable'}
  }
}
