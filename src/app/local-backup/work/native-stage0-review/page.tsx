import Link from 'next/link'
import {nativeReviewBatchInfo,nativeReviewRuns} from '@/server/local-backup/native-stage0-history.mjs'
import {DevelopmentGallery} from './review'
export default async function NativeStage0ReviewPage({searchParams}:{searchParams:Promise<{epoch?:string|string[];batch?:string|string[]}>}){
  const {epoch,batch}=await searchParams
  const selected=typeof batch==='string'?nativeReviewBatchInfo(batch):null
  return <main style={{maxWidth:1000,margin:'0 auto',padding:'1rem'}}>
    <Link href="/local-backup/work#current-delivery">← 返回当前交付</Link>
    {(epoch==='12'||epoch==='24')&&(batch===undefined||selected)
      ?<DevelopmentGallery key={(selected?.key??'229')+'-'+epoch} epoch={Number(epoch)} batch={selected?.key} label={selected?.label??'历史批次 229'} expectedRunId={selected?.runId??nativeReviewRuns.historical.runId}/>:<p>请选择已登记的固定验证轮次。</p>}
  </main>
}
