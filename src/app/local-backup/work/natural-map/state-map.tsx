import {useState} from 'react'
import type {StateView} from '@/server/local-backup/natural-world-state'
import {nativePixelAt} from '@/world/game-map-frame/natural-map-inspector-coordinates.mjs'
import {inspectPixel,roadChanges} from './state-geometry.mjs'
import css from './state.module.css'

type MapData=StateView['maps'][number]
type Item=MapData['objects'][number]
type Point={x:number;y:number}
const terrain:Record<string,[string,string]>={
  grass:['草地','#b8cd8c'],path_ground:['道路','#f4d796'],tall_grass:['高草','#83ae63'],
  natural_boundary:['自然边界','#527f63'],mud_patch:['泥地','#b78c65'],water:['水体','#58abbd'],shoreline:['岸线','#98cbbb']
}
const kinds:Record<string,string>={tree:'乔木',shrub:'灌丛',rock:'岩石',grass_detail:'草簇'}
const points=(p:Point[])=>p.map(v=>v.x+','+v.y).join(' ')
const center=(o:Item)=>({x:Math.floor(o.x+o.width/2),y:Math.floor(o.y+o.height/2)})
const xy=(p:Point)=>p.x+'，'+p.y
function SymbolMark({kind}:{kind:string}){
  if(kind==='tree')return <g stroke="#204f40" strokeWidth="2">
    <path d="M-3 3h6v11h-6Z" fill="#956742"/><path d="M-11 5 Q-14 0 -10 -4 Q-11 -12 -3 -12 Q3 -17 8 -10 Q14 -8 11 -2 Q16 6 7 8 Q2 12 -4 8 Q-9 10 -11 5" fill="#246046"/>
    <path d="M-8 0 Q-9 -9 1 -10" stroke="#7daf77" fill="none" strokeWidth="3" strokeLinecap="round"/>
  </g>
  if(kind==='rock')return <g stroke="#384f50" strokeWidth="2" strokeLinejoin="round"><path d="M-14 5L-9 -6L1 -11L11 -5L14 4L5 10L-8 9Z" fill="#687c7e"/><path d="M-14 5L-9 -6L1 -11L9 -6L2 2Z" fill="#d0d7cc"/><path d="M2 2L5 10" /></g>
  if(kind==='shrub')return <g fill="#65994f" stroke="#315e38" strokeWidth="2"><circle cx="-6" cy="2" r="6"/><circle cx="6" cy="2" r="6"/><circle cy="-3" r="7" fill="#8cb952"/></g>
  return <path fill="none" stroke="#456b32" strokeWidth="3" strokeLinecap="round" d="M-7 7L-11 -3M-2 8L-4 -7M3 7L7 -9M7 7L12 1"/>
}

export function StateMap({now,then}:{now:MapData;then:MapData}){
  const [items,setItems]=useState(true),[bounds,setBounds]=useState(false),[walk,setWalk]=useState(false)
  const [pixel,setPixel]=useState<Point|null>(null)
  const [zoom,setZoom]=useState(false)
  const [term,setTerm]=useState('')
  const matches=now.objects.filter(o=>(o.id+' '+(kinds[o.kind]??o.kind)).toLowerCase().includes(term.trim().toLowerCase()))
  const previous=pixel?inspectPixel(then,pixel):null
  const hit=pixel?inspectPixel(now,pixel):null
  const selected=hit?.objects as Item[]|undefined
  const changes=roadChanges(now,then) as {from:Point;to:Point;index:number}[]|null
  const legend=Array.from(new Set(now.terrain.map(t=>t.kind)))
  const waters=now.terrain.filter(t=>['water','shoreline'].includes(t.kind)).length
  return <section className={css.mapPanel} aria-label="当前世界事实">
    <div className={css.toolbar}>
      <strong>存档地图</strong>
      <div className={css.controls}>
        <button aria-pressed={items} onClick={()=>setItems(!items)}>对象 {now.objects.length}</button>
        <button aria-pressed={walk} onClick={()=>setWalk(!walk)}>通行 {now.walkable.length}</button>
        <button aria-pressed={bounds} onClick={()=>setBounds(!bounds)}>碰撞 {now.collision.length}</button>
        <button aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'适配':'放大'}</button>
      </div>
    </div>
    <div className={css.pan}>
      <svg className={zoom?css.zoom:css.chart} viewBox="0 0 1024 768" aria-label="首区已提交的地形与物件，可点选像素或使用下方列表"
        onClick={e=>setPixel(nativePixelAt(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect(),1024,768))}>
        <defs>
          <pattern id="terrain-grain" patternUnits="userSpaceOnUse" width="31" height="28">
            <path d="M7 12l2 3 3-5M23 24l2-4" fill="none" stroke="#456b32" strokeWidth="1.7" opacity=".28"/>
          </pattern>
          <pattern id="terrain-grid" patternUnits="userSpaceOnUse" width="128" height="128"><path d="M0 128V0H128" fill="none" stroke="#294c38" strokeWidth="1.5" opacity=".25"/></pattern>
          <pattern id="terrain-hatch" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M-1 1L1 -1 M0 10L10 0 M9 11L11 9" stroke="#8c3220" strokeWidth="2.5"/></pattern>
        </defs>
        {now.terrain.map((t,i)=><g key={i}>
          <polygon points={points(t.points)} fill={terrain[t.kind]?.[1]??'#9fa8ab'} stroke={t.kind==='path_ground'?'#b4965d':'#42614250'} strokeWidth="2"/>
          {['grass','tall_grass','natural_boundary'].includes(t.kind)&&<polygon points={points(t.points)} fill="url(#terrain-grain)"/>}
        </g>)}
        {now.terrain.filter(t=>t.kind==='path_ground').map((t,i)=>
          <polygon key={i} points={points(t.points)} fill="#f4d79688" stroke="#b0864c" strokeWidth="1.7"/>)}
        <rect width="1024" height="768" fill="url(#terrain-grid)"/>
        {walk&&now.walkable.map((p,i)=><polygon key={i} points={points(p)} fill="#5ecedc75" stroke="#0c6273" strokeWidth="3"/>)}
        {bounds&&now.collision.map((p,i)=><polygon key={i} points={points(p)} fill="url(#terrain-hatch)" stroke="#99341f" strokeWidth="2"/>)}
        {items&&now.objects.map(o=><g key={o.id} transform={`translate(${center(o).x} ${center(o).y})`}
          onClick={e=>{e.stopPropagation();setPixel(center(o))}}>
          <title>{kinds[o.kind]} {o.id} · {xy(o)} · {o.blocksMovement?'阻挡':'不阻挡'}</title>
          <rect x={-o.width/2} y={-o.height/2} width={o.width} height={o.height} fill="transparent"/>
          <SymbolMark kind={o.kind}/>
        </g>)}
        {changes?.map(v=><g key={v.index+'-'+v.to.x+'-'+v.to.y} stroke="#8d411b" strokeWidth="3" fill="none" pointerEvents="none">
          <circle cx={v.from.x} cy={v.from.y} r="9" strokeDasharray="3 2"/><circle cx={v.to.x} cy={v.to.y} r="5" fill="#fff"/>
        </g>)}
        {pixel&&<g pointerEvents="none" fill="none" stroke="#fff" strokeWidth="3">
          <circle cx={pixel.x+.5} cy={pixel.y+.5} r="20"/>
          <circle cx={pixel.x+.5} cy={pixel.y+.5} r="23" stroke="#142f2b"/>
          {selected?.map(o=><rect key={o.id} x={o.x} y={o.y} width={o.width} height={o.height} stroke="#98412c" strokeDasharray="6 3"/>)}
        </g>}
      </svg>
    </div>
    <div className={css.legend}>
      {legend.map(k=><span key={k}><i style={{background:terrain[k]?.[1]}}/>{terrain[k]?.[0]??k}</span>)}
      {walk&&<span><i style={{background:'#5ecedc'}}/>可通行区</span>}
      {bounds&&<span><i style={{background:'#99341f'}}/>碰撞区</span>}
      <span>{waters?'水体及岸线 '+waters+' 区':'未登记水体或岸线'}</span>
    </div>
    <div className={css.objects}>
      {Object.entries(kinds).map(([k,label])=><span key={k}>
        <svg viewBox="-16 -16 32 32" width="21" height="21" aria-hidden="true"><SymbolMark kind={k}/></svg>
        {label} {now.objects.filter(o=>o.kind===k).length}
      </span>)}
    </div>
    <div className={css.lookup}>
      <input type="search" value={term} onChange={e=>setTerm(e.target.value)} aria-label="搜索地图对象" placeholder="输入编号或类型" />
      <select aria-label="定位对象" value={selected?.at(-1)?.id??''} onChange={e=>{
        const o=now.objects.find(v=>v.id===e.target.value)
        setPixel(o?center(o):null)
        if(o){setZoom(false);setItems(true)}
      }}>
        <option value="">定位对象 · {matches.length}</option>
        {matches.map(o=><option key={o.id} value={o.id}>{o.id} · {kinds[o.kind]??o.kind}</option>)}
      </select>
      <div aria-live="polite">
        {pixel&&hit?<><b>({xy(pixel)})</b> · {hit.terrain.map((k:string)=>terrain[k]?.[0]??k).join(' / ')} · {hit.movement==='walkable'?'可通行':hit.movement==='blocked'?'碰撞阻挡':'通行区外'}
          {selected?.map(o=><div key={o.id}>{kinds[o.kind]??o.kind} {o.id} · 左上 ({xy(o)}) · {o.width} × {o.height} · {o.blocksMovement?'阻挡移动':'不阻挡移动'}</div>)}
          {previous&&<p className={css.note}>{JSON.stringify(hit)===JSON.stringify(previous)?'与所选历史事件相比，该点地形、通行与对象记录一致。':
            '所选历史事件　'+previous.terrain.map((k:string)=>terrain[k]?.[0]??k).join(' / ')+' · '+(previous.movement==='walkable'?'可通行':previous.movement==='blocked'?'碰撞阻挡':'通行区外')+' · '+(previous.objects.map((o:Item)=>o.id).join('、')||'无对象')}</p>}
        </>:<>点地图查坐标和通行状态，点图标定位对象中心。<br/>原点在左上，横轴向右、纵轴向下，1024 × 768。</>}
      </div>
      {pixel&&<button onClick={()=>setPixel(null)}>清除</button>}
    </div>
  </section>
}
