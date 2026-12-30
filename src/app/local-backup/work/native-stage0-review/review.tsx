'use client'
import {useEffect,useState} from 'react'
import styles from './review.module.css'
type Row={sample:string;rgbMae:number;baselineRgbMae:number;objects:Record<string,number|null>}
type DrySubject={sample:string;numericPassed:boolean;detailPassed:boolean;aestheticPassed:boolean;alignmentPassed:boolean;
  localResponseMissing:string[];referenceMismatch:string[]}
function DrySubjectResult({value}:{value:DrySubject}){
  const list=(keys:string[])=>keys.map(k=>labels[k]).join('、')
  const result=(ok:boolean)=>ok?'通过':'未通过'
  return <aside aria-label="指定样本专项审核" className={styles.subject}>
    <h3>指定样本专项审核 · {result(value.numericPassed)}</h3>
    <p>细节{result(value.detailPassed)}，画面风格与美感{result(value.aestheticPassed)}，条件对齐{result(value.alignmentPassed)}。</p>
    {value.localResponseMissing.length>0&&<p>缺少局部颜色或结构变化的区域有{list(value.localResponseMissing)}。</p>}
    {value.referenceMismatch.length>0&&<p>{list(value.referenceMismatch)}区域与参考图的颜色、边缘或明暗结构不够一致。</p>}
    <p>这项检查只覆盖这一张无水样本。水体、岸线和正式游戏画面另行验收。</p>
  </aside>
}
type Report={subject:DrySubject|null;epoch:number;runId:string;token:string;status:string;rows:Row[];summary:{retention:{meanRgbDoesNotRegress:boolean;worstObjectStrictlyImproves:boolean;passed:boolean};rgbMae:number;baselineRgbMae:number;worstObject:number;baselineWorstObject:number}}
const api='/api/local-backup/native-stage0-review',labels:Record<string,string>={object_footprints:'对象占地',object_tree:'树',object_rock:'岩石',object_vegetation:'植被'}
export function DevelopmentGallery({epoch,batch,label,expectedRunId}:{epoch:number;batch?:string;label:string;expectedRunId:string}){
  const urlBase=api+'?epoch='+epoch+(batch?'&batch='+encodeURIComponent(batch):'')
  const [data,setData]=useState<Report|null>(null),[message,setMessage]=useState('正在读取固定审核收据。')
  useEffect(()=>{
    const ac=new AbortController()
    fetch(urlBase,{cache:'no-store',signal:ac.signal}).then(async r=>{
      if(!r.ok){if(r.status===404)throw Error('本轮固定审核收据尚未封存。');throw Error('当前无法核对本轮审核原件。')}
      const {data}=await r.json()
      if(data?.runId!==expectedRunId||data.epoch!==epoch)throw Error('审核记录与所选批次或轮次不一致。')
      if(!ac.signal.aborted)setData(data)
    }).catch(e=>{if(!ac.signal.aborted){setData(null);setMessage(e.message)}})
    return ()=>ac.abort()
  },[urlBase,expectedRunId,epoch])
  const [query,setQuery]=useState(''),[sort,setSort]=useState('source')
  const rows=data?.rows.map((r,i)=>({r,i})).filter(({r})=>r.sample.toLowerCase().includes(query.trim().toLowerCase()))??[]
  if(sort==='error')rows.sort((a,b)=>b.r.rgbMae-a.r.rgbMae)
  if(sort==='delta')rows.sort((a,b)=>(b.r.rgbMae-b.r.baselineRgbMae)-(a.r.rgbMae-a.r.baselineRgbMae))
  return <section className={styles.review}>
    <h1>{label} · 第 {epoch} 轮固定验证</h1>
    <p>{epoch===12?'第 12 轮仅用于观察。':'第 24 轮为唯一可选权重，模型资格还需独立重载和完整审核。'} 预测图尺寸为 256 × 192。</p>
    {data?.runId===expectedRunId&&data.epoch===epoch&&<>
      <p>运行编号 {data.runId}</p>
      <p>8 图平均 RGB 误差（越低越好）由历史基线 {data.summary.baselineRgbMae.toFixed(5)} 变为 {data.summary.rgbMae.toFixed(5)}。
        最弱对象区域亮度相关（越高越好）由 {data.summary.baselineWorstObject.toFixed(4)} 变为 {data.summary.worstObject.toFixed(4)}。</p>
      <p>与固定基线相比，整图误差{data.summary.retention.meanRgbDoesNotRegress?'未增加':'增加'}，最弱对象区域的相关系数{data.summary.retention.worstObjectStrictlyImproves?'提高':'未提高'}。</p>
      {epoch===24&&<p><strong>{data.status==='stage0_quality_passed'?'固定画质审核通过。':'固定画质审核未通过。'}</strong>
        {data.summary.retention.passed?'8 张图的对照要求通过。':'8 张图的对照要求未通过。'}
        {data.subject&&<>指定样本专项审核{data.subject.numericPassed?'通过':'未通过'}。<a href="#selected-review" onClick={()=>setQuery('')}>查看专项审核</a></>}
      </p>}
      <div className={styles.filters}>
        <input type="search" aria-label="筛选审核样本" value={query} onChange={e=>setQuery(e.target.value)} placeholder="按样本标识筛选"/>
        <select aria-label="审核排序" value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="source">按审核顺序</option><option value="error">整图误差 ↓</option><option value="delta">误差变化 ↓</option>
        </select>
        <span>{rows.length} / {data.rows.length} 份</span>
      </div>
    </>}
    <div className={styles.gallery}>{!data||data.runId!==expectedRunId||data.epoch!==epoch?<p role="status">{message}</p>:rows.map(({r,i})=><article key={r.sample} id={data.subject?.sample===r.sample?'selected-review':undefined}>
      <h2 style={{overflowWrap:'anywhere'}}>{i+1}. {r.sample}</h2>
      {data.subject?.sample===r.sample&&<DrySubjectResult value={data.subject}/>}
      <div style={{display:'flex',flexWrap:'wrap',gap:'1rem'}}>
        {(['source','prediction'] as const).map(role=>{
          const url=urlBase+'&role='+role+'&index='+i+'&token='+data.token,label=role==='source'?'来源原图':'本轮模型预测'
          return <figure key={role} style={{margin:0,width:256,maxWidth:'100%'}}>
            <figcaption>{label}</figcaption>
            {/* Local byte-verified, access-controlled PNGs must not pass through a public image optimizer. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <a href={url}><img src={url} alt={r.sample+' '+label} width={256} height={192} style={{display:'block',maxWidth:'100%',height:'auto'}}/></a>
          </figure>
        })}
      </div>
      <p>整图 RGB 平均绝对误差 {r.rgbMae.toFixed(4)}，历史基线 {r.baselineRgbMae.toFixed(4)}。对象区域亮度相关系数为 {Object.entries(r.objects).map(([k,v])=>labels[k]+' '+(v===null?'无可计算分数':v.toFixed(3))).join('，')}。</p>
    </article>)}</div>
  </section>
}
