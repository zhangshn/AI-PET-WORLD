import fs from "node:fs";
import path from "node:path";
import {
  bindProjectFile, readBoundProjectFile,
} from "../../lib/ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs";

// Capture the exact sources once. Each test gets private, independently writable copies.
export function createProgramGraphFixture(buildGraph, rolePaths) {
  const root = process.cwd();
  const programLineage = Object.fromEntries(Object.entries(rolePaths).map(
    ([role, file]) => [role, bindProjectFile(root, file)],
  ));
  const graph = buildGraph({ projectRoot: root, programLineage });
  const files = graph.files.map(file => ({
    path: file.path,
    bytes: readBoundProjectFile(root, file.path, file.sha256).bytes,
  }));
  return function copyFixture(projectRoot) {
    for (const file of files) {
      const target = path.join(projectRoot, file.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.bytes, { flag: "wx" });
    }
  };
}
