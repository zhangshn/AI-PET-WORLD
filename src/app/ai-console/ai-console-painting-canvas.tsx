"use client"

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { type Frame, type Mode, type Region } from "./ai-console-painting-data"
import { Icon, Photo } from "./ai-console-painting-media"
import styles from "./ai-console-painting.module.css"

type View = { x: number; y: number; zoom: number; split: number; native: boolean }
const initial = { x: .5, y: .5, zoom: 1, split: 61, native: false }
const preferenceKey = "ai-console.v30.map164.view"
const limit = (n: number, min: number, max: number) => Math.min(max, Math.max(n, min))
const bound = (n: number, zoom: number) => limit(n, .5 / zoom, 1 - .5 / zoom)
function restore(): View {
  try {
    const v: View = JSON.parse(localStorage.getItem(preferenceKey) ?? "null")
    if (v && [v.x, v.y, v.zoom, v.split].every(Number.isFinite) && v.zoom >= 1 && v.zoom <= 8) {
      return { x: bound(v.x, v.zoom), y: bound(v.y, v.zoom), zoom: v.zoom, split: limit(v.split, 1, 99), native: v.native === true }
    }
  } catch { /* preferences are optional */ }
  return initial
}
function zoomAt(v: View, next: number, x = .5, y = .5): View {
  const zoom = limit(next, 1, 8)
  const delta = 1 / v.zoom - 1 / zoom
  return { ...v, zoom, native: false, x: bound(v.x + (x - .5) * delta, zoom), y: bound(v.y + (y - .5) * delta, zoom) }
}
export function useCamera() {
  const [view, move] = useState(restore)
  useEffect(() => {
    const persist = () => { try { localStorage.setItem(preferenceKey, JSON.stringify(view)) } catch { /* optional */ } }
    const id = window.setTimeout(persist, 125)
    window.addEventListener("pagehide", persist)
    return () => { window.clearTimeout(id); window.removeEventListener("pagehide", persist) }
  }, [view])
  function locate({ box: [x, y, w, h] }: Region) {
    move(v => ({ ...v, native: false, zoom: 4, x: bound((x + w / 2) / 256, 4), y: bound((y + h / 2) / 192, 4) }))
  }
  return { view, move, locate }
}
type Camera = { view: View; move: Dispatch<SetStateAction<View>> }
const choices = [
  ["prediction", "模型预测"], ["slide", "原图对比"], ["stages", "阶段对比"], ["heat", "误差热图"],
] as const
const extras = [["target", "原始目标"], ["side", "并排对比"]] as const
type Modes = { mode: Mode; change: (mode: Mode) => void }
export function Tools({ view, move, mode, change, stages, heat, full, fullscreen }: Camera & Modes & {
  stages: boolean; heat: boolean; full: boolean; fullscreen: () => void
}) {
  return <div className={styles.tools}>
    <div className={styles.modes} role="group" aria-label="观察模式">
      {choices.map(([name, label]) => <button key={name} type="button" aria-pressed={mode === name}
        onClick={() => change(name)} disabled={(name === "stages" && !stages) || (name === "heat" && !heat)}
        title={name === "slide" ? "原图滑动对比" : name === "stages" ? "任意两阶段对比" : label}>
        <Icon name={name} />{label}
      </button>)}
      {extras.map(([name, label]) => <button key={name} type="button" aria-pressed={mode === name}
        onClick={() => change(name)} aria-label={label} title={label}><Icon name={name} /></button>)}
    </div>
    <div className={styles.zoom}>
      <button type="button" aria-label="缩小" disabled={view.zoom === 1} onClick={() => move(v => zoomAt(v, v.zoom / 2))}><Icon name="minus" /></button>
      <label>
        {view.native ? "原始尺寸" : view.zoom === 1 ? "适应画布" : +view.zoom.toFixed(2) + "×"}
        <Icon name="down" size={13} />
        <select aria-label="同步缩放" value={view.native ? 0 : view.zoom}
          onChange={e => move(v => +e.target.value ? zoomAt(v, +e.target.value) : { ...zoomAt(v, 1), native: true })}>
          <option value="1">适应画布</option>
          <option value="0">原始尺寸</option>
          {![1, 2, 4, 8].includes(view.zoom) && <option value={view.zoom}>{+view.zoom.toFixed(2)}×</option>}
          {[2, 4, 8].map(z => <option value={z} key={z}>{z}×</option>)}
        </select>
      </label>
      <button type="button" aria-label="放大" disabled={view.zoom === 8} onClick={() => move(v => zoomAt(v, v.zoom * 2))}><Icon name="plus" /></button>
      <button type="button" onClick={fullscreen} title={full ? "Esc 退出全屏" : "全屏查看"}>
        <Icon name="full" />{full ? "退出全屏" : "全屏"}
      </button>
    </div>
  </div>
}

type Layer = { label: string; src: string }
function Surface({ right, left, view, move }: Camera & { right: Layer; left?: Layer }) {
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; start: View; pointer: number } | null>(null)
  useEffect(() => {
    const node = area.current
    if (!node) return
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY) return
      e.preventDefault()
      const rect = node.getBoundingClientRect()
      const change = e.deltaMode === 0 ? limit(e.deltaY, -180, 180) : Math.sign(e.deltaY) * 90
      move(v => zoomAt(v, v.zoom * Math.exp(-change * .003), (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height))
    }
    node.addEventListener("wheel", wheel, { passive: false })
    return () => node.removeEventListener("wheel", wheel)
  }, [move])
  const content = (layer: Layer) => <div className={styles.content} style={{
    width: view.zoom * 100 + "%", left: (50 - view.x * view.zoom * 100) + "%", top: (50 - view.y * view.zoom * 100) + "%",
  }}><Photo label={layer.label} src={layer.src} /></div>
  return <div className={styles.surface} ref={area} data-zoomed={view.zoom > 1}
    onDoubleClick={() => move(v => zoomAt(v, 1))}
    onPointerDown={e => {
      if (e.button || !e.isPrimary || view.zoom <= 1) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { x: e.clientX, y: e.clientY, start: view, pointer: e.pointerId }
    }}
    onPointerMove={e => {
      const d = drag.current
      if (!d || e.pointerId !== d.pointer) return
      const { width, height } = e.currentTarget.getBoundingClientRect()
      const { x, y, zoom } = d.start
      move({ ...d.start, x: bound(x - (e.clientX - d.x) / width / zoom, zoom), y: bound(y - (e.clientY - d.y) / height / zoom, zoom) })
    }}
    onLostPointerCapture={() => { drag.current = null }}>
    {content(right)}
    {left && <div className={styles.layer} style={{ clipPath: "inset(0 " + (100 - view.split) + "% 0 0)" }}>{content(left)}</div>}
    <span className={styles.tag}>{right.label}</span>
    {left && <>
      <span className={styles.leftTag}>{left.label}</span>
      <div className={styles.divider} style={{ left: view.split + "%" }}
        role="slider" aria-label="左右滑动分隔线" aria-valuenow={Math.round(view.split)} aria-valuemin={1} aria-valuemax={99} tabIndex={0}
        onPointerDown={e => {
          e.stopPropagation()
          if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId) || !area.current) return
          const rect = area.current.getBoundingClientRect()
          move(v => ({ ...v, split: limit((e.clientX - rect.left) / rect.width * 100, 1, 99) }))
        }}
        onDoubleClick={e => { e.stopPropagation(); move(v => ({ ...v, split: 50 })) }}
        onKeyDown={e => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
          e.preventDefault()
          e.stopPropagation()
          move(v => ({ ...v, split: limit(v.split + (e.key === "ArrowLeft" ? -1 : 1), 1, 99) }))
        }}>
        <span><Icon name="split" size={21} /></span>
      </div>
    </>}
  </div>
}

export function Canvas({ view, move, mode, frames, index, jump, following }: Camera & {
  mode: Mode; frames: Frame[]; index: number; jump: (index: number) => void; following: boolean
}) {
  const [comparison, compare] = useState<number>()
  const frame = frames[index]
  const other = frames.find(x => x.pair === comparison && x.pair !== frame.pair) ?? frames[index - 1] ?? frames[1]
  const prediction = (f: Frame) => ({ label: "模型预测 · " + f.pair + " 对", src: f.prediction })
  const target = { label: "原始目标", src: frame.target }
  const right = mode === "target" ? target : mode === "heat" ? { label: "RGB 误差 · " + frame.pair + " 对", src: frame.heat } : prediction(frame)
  const left = mode === "slide" ? target : mode === "stages" && other ? prediction(other) : undefined
  const caption = left ? "拖动分隔线对比" : mode === "side" ? "并排同步缩放" : following ? "新画面自动显示" : "画面随时间轴切换"
  return <div className={styles.canvas}>
    <button type="button" aria-label="上一帧" title="上一帧（←）" disabled={!index} onClick={() => jump(index - 1)}><Icon name="previous" size={20} /></button>
    <div className={styles.bounds}>
      <div className={styles.mount} data-side={mode === "side"} data-native={view.native}>
        {mode === "side" && <Surface view={view} move={move} right={target} />}
        <Surface view={view} move={move} right={right} left={left} />
        <div className={styles.caption}>
          {mode === "stages" && other
            ? <><label>左 <select value={other.pair} onChange={e => { compare(+e.target.value); jump(index) }} aria-label="左侧学习阶段">
              {frames.map(f => <option key={f.pair} value={f.pair} disabled={f.pair === frame.pair}>{f.pair} 对</option>)}
            </select></label><label>右 <select value={index} onChange={e => jump(+e.target.value)} aria-label="右侧学习阶段">
              {frames.map((f, i) => <option key={f.pair} value={i}>{f.pair} 对</option>)}
            </select></label></>
            : <span title="固定训练样本，不能用于判断泛化能力"><Icon name="map" size={15} />地图 164　·　256 × 192</span>}
          {!view.native && <span>{caption}</span>}
        </div>
      </div>
    </div>
    <button type="button" aria-label="下一帧" title="下一帧（→）" disabled={index === frames.length - 1} onClick={() => jump(index + 1)}><Icon name="next" size={20} /></button>
  </div>
}
