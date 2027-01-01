"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { endpoint, type Box } from "./ai-console-painting-data"
import styles from "./ai-console-painting.module.css"

const paths = {
  prediction: "M4 3H20Q21 3 21 4V20Q21 21 20 21H4Q3 21 3 20V4Q3 3 4 3 M4 20L14 10Q15 9 16 10L21 15 M11 9A2 2 0 1 1 7 9A2 2 0 1 1 11 9Z",
  target: "M3 6H21V19H3Z M3 16L8 11L12 15L17 9L21 13 M6 3H18",
  slide: "M4 3H20Q21 3 21 4V20Q21 21 20 21H4Q3 21 3 20V4Q3 3 4 3M11 3V21",
  side: "M2 4H10V20H2ZM14 4H22V20H14Z",
  stages: "M2 8L12 3L22 8L12 13Z M6 11L2 14L12 20L22 14L18 11",
  heat: "M15 10A6 6 0 1 1 3 10A6 6 0 1 1 15 10Z M21 15A6 6 0 1 1 9 15A6 6 0 1 1 21 15Z",
  down: "M6 9L12 15L18 9", first: "M5 5V19M19 5L8 12L19 19Z", last: "M19 5V19M5 5L16 12L5 19Z",
  previous: "M15 5L8 12L15 19", next: "M9 5L16 12L9 19", plus: "M5 12H19 M12 5V19", minus: "M5 12H19",
  full: "M3 9V4Q3 3 4 3H9 M15 3H20Q21 3 21 4V9 M3 15V20Q3 21 4 21H9 M15 21H20Q21 21 21 20V15",
  map: "M2 5L9 2L15 5L22 2V19L15 22L9 19L2 22Z M9 2V19M15 5V22",
  split: "M8 8L4 12L8 16M16 8L20 12L16 16",
  play: "M5 4Q5 2 7 3L21 11Q22 12 21 13L7 21Q5 22 5 20Z",pause: "M6 5H9V19H6ZM15 5H18V19H15Z",
  clock: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12Z M12 6V12L16 14",
  live: "M14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12Z M8 7Q3 12 8 17 M16 7Q21 12 16 17 M5 4Q-2 12 5 20 M19 4Q26 12 19 20",
  gap: "M3 2H21V8H3ZM3 16H21V22H3ZM3 12H6M10 12H14M18 12H21",
  checkpoint: "M20 5A8 3 0 1 1 4 5A8 3 0 1 1 20 5ZM4 5V18C4 21 12 22 16 20M4 11C4 14 12 15 15 14M20 5V11M18 14V22M14 18H22",
  tree: "M7 21V15M4 15C0 15 0 10 3 9C3 3 10 3 11 9C15 10 14 15 11 15Z M11 5L13 2L18 8H16L22 16H15 M17 16V21",
  rock: "M2 20L9 3L14 14L18 7L22 20Z",
  focus: "M2 8V5Q2 3 4 3H8 M16 3H20Q22 3 22 5V8M2 16V19Q2 21 4 21H8M16 21H20Q22 21 22 19V16 M15 11A4 4 0 1 1 7 11A4 4 0 1 1 15 11Z M14 14L17 17",
  copy: "M8 8H21V21H8Z M3 16V3H16",
}
export function Icon({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} fill={name === "play" || name === "pause" ? "currentColor" : "none"} />
  </svg>
}

// A single in-memory copy per signed asset while this workspace is mounted.
// The strip, crops and canvas share pending requests; no persistent image cache.
const cache = new Map<string, Promise<string>>()
let users = 0
export function usePaintingImages() {
  useEffect(() => {
    users++
    return () => {
      users--
      queueMicrotask(() => {
        if (users) return
        for (const pending of cache.values()) void pending.then(url => URL.revokeObjectURL(url), () => {})
        cache.clear()
      })
    }
  }, [])
}
function load(src: string) {
  const found = cache.get(src)
  if (found) return found
  const pending = (async () => {
    const url = new URL(src, location.origin)
    if (url.origin !== location.origin || url.pathname !== endpoint) throw new Error()
    const res = await fetch(url, { mode: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) })
    if (!res.ok || res.headers.get("content-type") !== "image/png") throw new Error()
    return URL.createObjectURL(await res.blob())
  })()
  cache.set(src, pending)
  void pending.catch(() => { if (cache.get(src) === pending) cache.delete(src) })
  return pending
}
export function Photo({ src, label, box = [0, 0, 256, 192], lazy = false, native = [256,192] }: {
  src: string; label: string; box?: Box; lazy?: boolean; native?: [number,number]
}) {
  const [image, setImage] = useState<{ url: string; source: string }>()
  const root = useRef<HTMLSpanElement>(null)
  const [x, y, w, h] = box
  useEffect(() => {
    let closed = false
    const display = (url: string) => { if (!closed) setImage({ url, source: src }) }
    const request = () => { void load(src).then(display, () => display("")) }
    if (lazy && root.current && typeof IntersectionObserver === "function") {
      const io = new IntersectionObserver(([entry]) => {
        if (!closed && entry.isIntersecting) { io.disconnect(); request() }
      }, { rootMargin: "120px" })
      io.observe(root.current)
      return () => { closed = true; io.disconnect() }
    }
    request()
    return () => { closed = true }
  }, [src, lazy])
  return <span ref={root} className={styles.photo} style={{ aspectRatio: w + "/" + h }}>
    {image?.source === src ? image.url
      ? <Image unoptimized src={image.url} alt={label} width={native[0]} height={native[1]} loading="eager"
        onError={() => setImage({ source: src, url: "" })} draggable={false}
        style={{ width: (100 * native[0] / w) + "%", height: (100 * native[1] / h) + "%", left: (-100 * x / w) + "%", top: (-100 * y / h) + "%" }} />
      : <small role="alert">图像读取失败</small> : <small>读取中</small>}
  </span>
}
