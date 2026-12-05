import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCandidateCommand } from "../lib/live-world-candidate-command.mjs";

test("candidate command preserves split UTF-8 messages and the child's exit code", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "candidate-command-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "fixture.mjs"), `
    import { setTimeout } from "node:timers/promises";
    for (const byte of Buffer.from(process.env.TEST_CANDIDATE_MESSAGE)) {
      process.stdout.write(Buffer.from([byte]));
      process.stderr.write(Buffer.from([byte]));
      await setTimeout(15);
    }
    process.exitCode = 7;
  `);
  const message = "水面🌊";
  const result = await runCandidateCommand('"'+process.execPath+'" fixture.mjs', {TEST_CANDIDATE_MESSAGE: message}, root);
  assert.deepEqual(result, {exitCode: 7, stdout: message, stderr: message});
});
