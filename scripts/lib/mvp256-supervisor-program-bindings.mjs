import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

// Reachable literal local JS imports only. External package imports stay external.
// Dynamic computed imports are not represented as an exhaustive static proof.
export function collectLocalJavascriptSources(root, seeds, inside) {
  const pending = [...seeds], seen = new Set()
  while (pending.length) {
    const logical = pending.pop()
    if (seen.has(logical)) continue
    const source = fs.readFileSync(inside(root, logical), "utf8")
    seen.add(logical)
    const parsed = ts.createSourceFile(logical, source, ts.ScriptTarget.Latest, true)
    assert.equal(parsed.parseDiagnostics.length, 0, "invalid source: " + logical)
    const specifiers = []
    function visit(node) {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier))
        specifiers.push(node.moduleSpecifier.text)
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
        || (ts.isIdentifier(node.expression) && node.expression.text === "require"))
        && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]))
        specifiers.push(node.arguments[0].text)
      ts.forEachChild(node, visit)
    }
    visit(parsed)
    for (const specifier of specifiers) {
      if (!specifier.startsWith(".")) continue
      const next = path.posix.normalize(path.posix.join(path.posix.dirname(logical), specifier))
      const candidates = [next, next + ".mjs", next + ".js", next + ".ts", next + "/index.mjs"]
      const child = candidates.find(candidate => fs.existsSync(inside(root, candidate))
        && fs.statSync(inside(root, candidate)).isFile())
      assert.ok(child, "unresolved local import: " + logical + " -> " + specifier)
      pending.push(child)
    }
  }
  return [...seen].sort()
}

export async function collectSupervisorProgramBindings({ root, programs, pythonPath, command, inside, bind, addDependencyBindings }) {
  const pythonSeeds = Object.values(programs).filter(value => value.endsWith(".py"))
  const script = "import json,sys; import check_stage4_mvp256_dry_v27_v3_cpu as c; print(json.dumps(c.local_dependency_closure(json.loads(sys.argv[1]))))"
  const result = await command({ file: inside(root, pythonPath),
    args: ["-B", "-c", script, JSON.stringify(pythonSeeds)], root, timeout: 120000 })
  const python = JSON.parse(result.stdout)
  const javascript = collectLocalJavascriptSources(root, Object.values(programs).filter(value => value.endsWith(".mjs")), inside)
  const direct = Object.fromEntries(Object.entries(programs).map(([role, logical]) => [role, bind(root, logical)]))
  return addDependencyBindings(direct, [...python, ...javascript], logical => bind(root, logical))
}
