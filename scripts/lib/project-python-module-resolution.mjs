import fs from "node:fs"
import path from "node:path"

const sourceRoots = ["ml/ai-painter/scripts", "ml/ai-painter/src"]

// Search each component in its parent's actual __path__. A regular package or
// module wins over namespace portions found earlier at the same level.
export function findPythonMember(root, directories, parts) {
  let file = null
  let regularParent = false
  for (const part of parts) {
    regularParent ||= file !== null
    file = null
    let nextDirectories = []
    for (const directory of directories) {
      const base = path.posix.join(directory, part)
      const init = base + "/__init__.py"
      if (fs.lstatSync(path.join(root, init), { throwIfNoEntry: false })?.isFile()) {
        file = init
        nextDirectories = [base]
        break
      }
      if (part && fs.lstatSync(path.join(root, base + ".py"), { throwIfNoEntry: false })?.isFile()) {
        file = base + ".py"
        nextDirectories = []
        break
      }
      if (fs.lstatSync(path.join(root, base), { throwIfNoEntry: false })?.isDirectory()) nextDirectories.push(base)
    }
    directories = nextDirectories
  }
  return { file, directories, missingInLocalPackage: regularParent && !file && directories.length === 0 }
}

export function resolveProjectPythonModule(root, importer, specifier) {
  const level = specifier.match(/^\.+/u)?.[0].length ?? 0
  const parts = specifier.slice(level).split(".").filter(Boolean)
  let directories = sourceRoots
  if (level) {
    let directory = path.posix.dirname(importer)
    for (let i = 1; i < level; i++) directory = path.posix.dirname(directory)
    directories = [directory]
  }
  return findPythonMember(root, directories, parts.length ? parts : [""])
}
