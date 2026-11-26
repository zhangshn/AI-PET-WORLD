import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fs from 'node:fs'
import path from 'node:path'
import { createLocalBackupComponentLoader } from './helpers/local-backup-component-loader.mjs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const load = createLocalBackupComponentLoader(import.meta.url)
test('component fixture can retry after a missing file or a failed evaluation', t => {
  const directory = mkdtempSync(join(tmpdir(), 'backup-component-'))
  const file = join(directory, 'component.ts')
  t.after(() => {
    rmSync(file, { force: true })
    rmdirSync(directory)
  })
  const read = createLocalBackupComponentLoader(import.meta.url)
  assert.throws(() => read(file), { code: 'ENOENT' })
  writeFileSync(file, 'export const value = 1; throw new Error("fixture failed")')
  assert.throws(() => read(file), /fixture failed/)
  assert.throws(() => read(file), /fixture failed/)
  writeFileSync(file, 'export const value = 2')
  assert.equal(read(file).value, 2)
  assert.equal(read(file), read(file))
})
const links=load('src/app/local-backup/documents/document-links.ts'),{DocumentContent}=load('src/app/local-backup/documents/document-content.tsx'),{workListUrl,workDetailUrl}=load('src/app/local-backup/work/work-url.ts')
const {checkedSvgCss,checkedSvgImage}=load('src/app/local-backup/diagrams/svg-output.ts')
test('SVG CSS permits fixed keyframes/local markers but refuses imports, escaped URLs and resource functions',()=>{checkedSvgCss('@keyframes edge {from{stroke-dashoffset:0}to{stroke-dashoffset:1}} .node > text{fill:#333} path{marker-end:url(#safe-marker)}');for(const css of ['@import "x"','@font-face{src:url(x)}','x{fill:url(//evil)}','x{fill:u\\72l(//evil)}','x{fill:image-set("relative")}','x{fill:expression(alert(1))}','@namespace url(x)'])assert.throws(()=>checkedSvgCss(css))})
test('SVG structural guard rejects executable/foreign elements, event handlers, href and foreign URLs (injected parsed nodes)',()=>{const element=(name,attributes=[])=>({localName:name,namespaceURI:'http://www.w3.org/2000/svg',attributes,textContent:'',querySelector:()=>null,querySelectorAll:()=>[]});const parser=globalThis.DOMParser,serializer=globalThis.XMLSerializer;try{globalThis.XMLSerializer=class{serializeToString(){return'<svg xmlns="http://www.w3.org/2000/svg"/>'}};let child=element('path');globalThis.DOMParser=class{parseFromString(){const svg=element('svg');svg.querySelectorAll=()=>[child];return{documentElement:svg,querySelector:()=>null}}};assert(checkedSvgImage('<svg/>').startsWith('data:image/svg+xml'));for(const bad of [element('script'),element('foreignObject'),element('image'),element('path',[{name:'onload',value:'x'}]),element('path',[{name:'href',value:'#x'}]),element('path',[{name:'fill',value:'url(//evil)'}])]){child=bad;assert.throws(()=>checkedSvgImage('<svg/>'))}}finally{if(parser===undefined)delete globalThis.DOMParser;else globalThis.DOMParser=parser;if(serializer===undefined)delete globalThis.XMLSerializer;else globalThis.XMLSerializer=serializer}})
test('safe Markdown/GFM escapes HTML, strips script/remote images/external links and preserves tables/registered links/headings',()=>{
 const content='# 标题\n\n## 章节\n\n<script>alert(1)</script>\n\n<img src="https://evil/image" onerror="alert(1)">\n\n![remote](https://evil/pixel)\n\n[bad](javascript:alert(1)) [outside](https://evil) [local](../README.md) [anchor](#章节)\n\n|a|b|\n|---|---|\n|one|two|\n\n```text\na -> b\n```',document={documentId:'a',relativePath:'docs/test.md',content};const html=renderToStaticMarkup(React.createElement(DocumentContent,{document,links:[{relativePath:'README.md',documentId:'readme'}]}));assert(!html.includes('<script'));assert(!html.includes('<img'));assert(!html.includes('href="https:'));assert(!html.includes('javascript:'));assert(html.includes('<table'));assert(html.includes('id="section-3"'));assert(html.includes('href="#section-3"'));assert(html.includes('documents?id=readme'));assert(html.includes('a -&gt; b'))
})
test('document URL mapping rejects traversals, encoded paths, filesystem URLs and unsupported paths',()=>{const known=[{relativePath:'README.md',documentId:'readme'}];for(const href of ['../../README.md','file:///secret','https://evil','//evil','.env','../src/server/secret.ts','%2e%2e/README.md','..\\README.md'])assert.equal(links.safeDocumentHref(href,'docs/a.md',known,''),null);assert.equal(links.safeDocumentHref('../README.md','docs/a.md',known,''),'/local-backup/documents?id=readme')})
test('detail return and list pagination serialize only fixed context, never arbitrary returnTo',()=>{const context={date:'2026-10-22',moduleId:'local-backup',reporterId:'codex-backup',cursor:'bound-cursor',limit:'20',returnTo:'https://evil'};const url=workDetailUrl('event-a',context);assert(url.includes('/work/event-a?'));assert(url.includes('cursor=bound-cursor'));assert(!url.includes('evil'));assert(!workListUrl(context).includes('returnTo'))})
test('new client source graph has no filesystem/server/database import or raw HTML injection',()=>{const starts=['documents/documents-browser.tsx','diagrams/diagrams-browser.tsx','work/work-detail.tsx','local-backup-work.tsx'],seen=new Set();function visit(p){if(seen.has(p))return;seen.add(p);const s=fs.readFileSync(p,'utf8');assert(!/from ['"](?:node:|.*server\/)|dangerouslySetInnerHTML|\beval\(/.test(s),p);for(const match of s.matchAll(/from ['"](\.[^'"]+)['"]/g)){if(match[1].endsWith('.css'))continue;const b=path.resolve(path.dirname(p),match[1]);const next=['.tsx','.ts'].map(ext=>b+ext).find(fs.existsSync);if(next)visit(next)}}for(const f of starts)visit('src/app/local-backup/'+f);assert(seen.size>10)})
