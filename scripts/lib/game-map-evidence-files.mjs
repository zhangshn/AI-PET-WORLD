import fs from "node:fs"
import path from "node:path"

// Preserve discovery order when two reports share the same modification time.
export function findEvidenceFiles(roots, matcher) {
  const files = []
  for (const root of roots) {
    if (!fs.existsSync(root)) continue
    const stack = [root]
    while (stack.length) {
      const current = stack.pop()
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const fullPath = path.join(current, entry.name)
        if (entry.isDirectory()) {
          stack.push(fullPath)
        } else if (entry.isFile()) {
          const matches = typeof matcher === "function" ? matcher(entry.name, fullPath) : entry.name === matcher
          if (matches) files.push({ path: fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs })
        }
      }
    }
  }
  return files.sort((a, b) => b.mtimeMs - a.mtimeMs)
}
