import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import ts from 'typescript'

export function createLocalBackupComponentLoader(entryUrl) {
  const require = createRequire(entryUrl)
  const cache = new Map()

  function load(filename) {
    const file = path.resolve(filename)
    if (cache.has(file)) return cache.get(file)

    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText
    function requireFromComponent(name) {
      if (name.endsWith('.css')) return { __esModule: true, default: {} }
      if (!name.startsWith('.')) return require(name)
      const relative = path.resolve(path.dirname(file), name)
      return load(relative + (fs.existsSync(relative + '.tsx') ? '.tsx' : '.ts'))
    }

    const exports = {}
    // Cyclic imports can see partial exports while this module is evaluating.
    cache.set(file, exports)
    try {
      new Function('require', 'exports', output)(requireFromComponent, exports)
      return exports
    } catch (error) {
      cache.delete(file)
      throw error
    }
  }
  return load
}
