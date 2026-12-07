import { reviewColdStartSource } from "./review-ai-assisted-cold-start-image.mjs"

const review = await reviewColdStartSource(process.argv.slice(2))
console.log(JSON.stringify(review, null, 2))
process.exitCode = review.passed ? 0 : 1
