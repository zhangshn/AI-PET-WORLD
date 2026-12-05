import { spawnSync } from "node:child_process"
import path from "node:path"

export function runOverfitTrainer(options, extra) {
  const { root, python, trainer, configPath, datasetPath, checkpointPath, runDir, sampleId, epochs, evaluationInterval } = options
  return spawnSync(python, [
    trainer,
    "--config", configPath,
    "--dataset-package", path.resolve(root, datasetPath),
    "--autoencoder-checkpoint", path.resolve(root, checkpointPath),
    "--output-dir", runDir,
    "--resolution-stage", "0",
    "--single-sample-overfit-smoke",
    "--overfit-sample-id", sampleId,
    "--overfit-epochs", String(epochs),
    "--overfit-evaluation-interval", String(evaluationInterval),
    ...extra,
  ], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env, PYTHONUTF8: "1", PYTHONPATH: path.join(root, "ml", "ai-painter", "src") },
  })
}
