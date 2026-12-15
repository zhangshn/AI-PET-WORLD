import assert from 'node:assert/strict'

const args = process.argv.slice(2)
if(args[0]==='--inspect-development-objects'){
  assert((args.length===2||args.length===3&&['v9','v10','v11','v12','v13','v14'].includes(args[2]))&&['12','24'].includes(args[1]),
    'expected a fixed development epoch (12 or 24) and optional registered batch (v9, v10, v11, v12, v13 or v14)')
  const {inspectSealedDevelopmentContrast}=await import('./lib/natural-object-foreground-readback.mjs')
  console.log(JSON.stringify(await inspectSealedDevelopmentContrast(Number(args[1]),args[2]),null,2))
} else {
  const inspectForeground = args.length === 1 && args[0] === '--inspect-object-foreground'
  assert(args.length === 0 || inspectForeground, 'expected no arguments or --inspect-object-foreground')
  const {readCurrentNaturalFrameCandidate}=await import('./lib/natural-current-frame-source.mjs')
  const frame=await readCurrentNaturalFrameCandidate()
  if (inspectForeground) {
    const {inspectNaturalObjectForeground} = await import('./lib/natural-object-foreground-readback.mjs')
    console.log(JSON.stringify(await inspectNaturalObjectForeground(frame), null, 2))
  } else {
    const {evaluateNaturalFrameAudit}=await import('./lib/natural-current-frame-review.mjs')
    const {assessCurrentNaturalFrameForPublication}=await import('./lib/natural-frame-publication-admission.mjs')
    const report=await evaluateNaturalFrameAudit(frame)
    const {readObjectMorphology,describeRockReview}=await import('./lib/natural-object-foreground-readback.mjs')
    const objectReview=describeRockReview(readObjectMorphology(report))
    const {judgeWorldVisualDeterministicQuality}=await import('../src/world/world-visual-painter/visual-quality/visual-quality-judge.ts')
    const technicalQuality={
      scope:'diagnostic_only', image:report.sources.image,
      ...await judgeWorldVisualDeterministicQuality(frame.readImage()),
    }
    const publication=await assessCurrentNaturalFrameForPublication({expectedToken:report.token})
    console.log(JSON.stringify({token:report.token,worldId:report.worldId,tick:report.tick,status:report.status,releaseEligible:report.releaseEligible,
      gates:report.gates.map(({id,status})=>({id,status})),reportPath:report.reportPath,objectReview,technicalQuality,publication},null,2))
  }
}
