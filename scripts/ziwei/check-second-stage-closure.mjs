// Compatibility entry: current checks cannot reconstruct a historical stage report.
console.log("[check-second-stage-closure] compatibility entry; checking current contracts only; historical completion is not certified")
await import("./run-current-ziwei-closure-checks.mjs")
