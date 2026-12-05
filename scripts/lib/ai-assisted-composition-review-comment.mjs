export function ownerCommentDescribesCompositionDuplicate(review) {
  const normalized = [
    review?.comment,
    review?.notes,
    review?.nextTrainingTarget,
  ]
    .filter((value) => typeof value === "string")
    .join(" ")
    .trim()
    .toLowerCase()
  const duplicateSignal =
    /(重复|雷同|相同|一样|重新画|duplicate|duplicated|reus(?:e|ed|ing))/.test(normalized)
  const compositionSignal =
    /(构图|主体|框架|结构|布局|地图|河道|道路|composition|framework|template|layout|map|river|route)/.test(normalized)
  return duplicateSignal && compositionSignal
}
