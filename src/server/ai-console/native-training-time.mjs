// Wall-clock intervals are half-open. Retry time owns a failed interval, so a
// simultaneous resource probe cannot also be charged to the waiting counter.
export function measureIntervals(start,end,intervals){
  const totals={running:0,waiting:0,recovery:0}
  const events=[]
  for(const [from,to,key] of intervals){
    const a=Math.max(from,start),b=Math.min(to,end)
    if(a<b)events.push([a,key,1],[b,key,-1])
  }
  const active={...totals}
  let last=start
  for(const [at,key,delta] of events.sort((a,b)=>a[0]-b[0])){
    const bucket=active.recovery?'recovery':active.running?'running':'waiting'
    if(active[bucket])totals[bucket]+=at-last
    active[key]+=delta
    last=at
  }
  return totals
}

function waitReason(sample){
  if(sample.sufficient)return '等待连续资源复测通过'
  const card=sample.card??sample.sample
  if(sample.host<17*2**30)return '可用主存不足'
  if(card?.temperatureC>=85)return '显卡温度超过准入限制'
  if(card?.freeMiB<2048+(card?.entryReserveMiB??3072))return '显存余量不足'
  return '资源或运行锁尚未就绪'
}

export function trainingTime(rows,probes,now,committed,live,runId){
  const formal=rows.filter(r=>r.phase==='formal')
  const start=formal[0]?.start
  if(!Number.isFinite(start))return null
  const last=rows.at(-1),tail=formal.at(-1),sample=probes?.at(-1)
  const done=committed===1152
  const waiting=!done&&last.end!=null&&sample?.at>=last.end&&now>=sample.at&&now-sample.at<33000
  const terminal=done||(!waiting&&last.ok===false)
  const liveJob=!terminal&&last.end==null&&last.fresh
  const until=done?tail.end:terminal?last.end:liveJob||waiting?now:last.end??last.lastSeen
  if(!Number.isFinite(until)||until<start)return null
  const intervals=[],valid=formal.filter(r=>r.ok)
  let waitSince=null,broken=false,missing=false
  for(const [i,item] of rows.entries()){
    if(item.phase==='formal'){
      if(!Number.isFinite(item.start))missing=true
      else if(item.ok===false){
        intervals.push([item.start,formal.find(r=>r.issued>item.issued)?.start??until,'recovery'])
      }else intervals.push([item.start,item.end??until,'running'])
    }
    const next=rows[i+1]
    if(item.end==null||item.end>=until)continue
    const gap=probes?.filter(s=>s.at>=item.end&&s.at<=(next?.issued??until)&&s.at>=start)
    if(!gap?.length){
      if(next?.phase==='formal'&&item.end>=start)broken=true
      continue
    }
    const begin=gap[0].at
    if(!next&&waiting)waitSince=begin
    intervals.push([begin,next?gap.at(-1).at:waiting?until:gap.at(-1).at,'waiting'])
  }
  const totals=measureIntervals(start,until,intervals)
  const elapsed=until-start
  const recent=valid.slice(-8)
  const n=recent.reduce((a,b)=>a+b.pairs,0)
  const span=recent.reduce((a,b)=>a+b.end-b.start,0)
  const average=n&&!missing?valid.reduce((a,b)=>a+b.end-b.start,0)/committed:null
  const rate=n&&average!=null ? 0.7*span/n+0.3*average : null
  const perPairOverhead=committed?Math.max(0,elapsed-totals.running)/committed:0
  const segment=liveJob&&last.phase==='formal'&&Number.isFinite(last.start)?now-last.start:null
  const remainingPairs=Math.max(0,1152-committed-live)
  const pending=rate&&segment!=null?Math.max(0,Math.min(rate,segment-live*rate)):0
  const estimate=done?until:!rate||terminal||(!waiting&&!liveJob)||waiting&&!sample.sufficient?null:
    now+Math.max(0,remainingPairs*(rate+perPairOverhead)-pending)
  return {runId,start,until,elapsed,terminal,done,ticking:liveJob||waiting,waiting,
    running:missing?null:totals.running,wait:broken||!probes?null:totals.waiting,
    recovery:missing?null:totals.recovery,average,estimate,segment,
    waitSince,reason:waiting?waitReason(sample):null,nextCheck:waiting?sample.at+15000:null}
}
