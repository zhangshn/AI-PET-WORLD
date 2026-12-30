'use client'

import {useSyncExternalStore} from 'react'
import {defaultPins, directory} from './admin-navigation'

const key='ai-pet-world:console-layout:v1'
type Layout={rail:boolean; folded:string[]; recent:string[]; pins:string[]}
const initial:Layout={rail:false,folded:[],recent:[],pins:defaultPins}
let layout=initial, initialized=false
const listeners=new Set<()=>void>()
const valid=(items:unknown, fallback:string[]):string[]=>Array.isArray(items)
  ?[...new Set(items.filter(s=>typeof s==='string'&&directory.some(i=>i.href===s)))]:fallback
function load(){
  try{
    const stored=JSON.parse(localStorage.getItem(key)??'{}')
    layout={rail:stored.rail===true,folded:Array.isArray(stored.folded)?stored.folded.filter((x:unknown)=>typeof x==='string'):[],
      recent:valid(stored.recent,[]).slice(0,8),pins:valid(stored.pins,defaultPins)}
  }catch{layout=initial}
  initialized=true
}
const notify=()=>listeners.forEach(f=>f())
function onChange(e:StorageEvent){if(e.key===key||e.key===null){load();notify()}}
function subscribe(f:()=>void){
  if(!listeners.size){if(!initialized)load();window.addEventListener('storage',onChange)}
  listeners.add(f)
  return ()=>{listeners.delete(f);if(!listeners.size)window.removeEventListener('storage',onChange)}
}
export const useLayout=()=>useSyncExternalStore(subscribe,()=>layout,()=>initial)
export function updateLayout(changes:Partial<Layout>){
  if(!initialized)load()
  layout={...layout,...changes}
  try{localStorage.setItem(key,JSON.stringify(layout))}catch{/* Private browsing can refuse persistence. */}
  notify()
}
export function remember(href:string){
  if(!initialized)load()
  if(layout.recent[0]!==href&&directory.some(i=>i.href===href))
    updateLayout({recent:[href,...layout.recent.filter(i=>i!==href)].slice(0,8)})
}
export const pinEntries=(hrefs:string[])=>hrefs.flatMap(href=>directory.filter(i=>i.href===href))
export function movePin(index:number,delta:number){
  const pins=[...layout.pins]
  if(index<0||index>=pins.length||index+delta<0||index+delta>=pins.length)return
  pins.splice(index+delta,0,...pins.splice(index,1))
  updateLayout({pins})
}
export function togglePin(href:string){
  updateLayout({pins:layout.pins.includes(href)?layout.pins.filter(i=>i!==href):[...layout.pins,href]})
}
