import path from "node:path";
import { createHash } from "node:crypto";
import type { readCurrentExecutionRegistry } from "@/server/ai-painter-current-execution-registry.mjs";
import type { CurrentTrainingSource } from "@/server/ai-painter-training-stage-history";
import type { PostDecodeFormalExecutionProjection } from "@/server/ai-painter-training-activity-projection";
import { classifyBoundActiveTrainingProgress, object, text, type JsonObject } from "@/server/ai-painter-training-progress-projection";

type Registry = Awaited<ReturnType<typeof readCurrentExecutionRegistry>>;
type SourcesIO = {
  readJson: (name: string) => Promise<JsonObject | null>;
  resolveInsideRoot: (name: string) => string;
  hasTrainingOutput: (name: string) => Promise<boolean>;
};

// One reader per dashboard snapshot. A later refresh observes replacements.
export function createDashboardEvidenceReader(readBytes: (name: string) => Promise<Buffer>) {
  type Receipt = { value: JsonObject | null; digest: string | null };
  const json = new Map<string, Promise<Receipt>>();
  const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

  async function readReceipt(name: string): Promise<Receipt> {
    let bytes: Buffer;
    try { bytes = await readBytes(name); }
    catch { return { value: null, digest: null }; }
    let value: JsonObject | null;
    try { value = JSON.parse(bytes.toString("utf8")); }
    catch { value = null; }
    return { value, digest: digest(bytes) };
  }

  function receipt(name: string) {
    const observed = json.get(name);
    if (observed) return observed;
    const pending = readReceipt(name);
    json.set(name, pending);
    return pending;
  }

  return {
    async readJson(name: string) { return (await receipt(name)).value; },
    async sha256(name: string) {
      if (json.has(name) || name.toLowerCase().endsWith(".json")) return (await receipt(name)).digest;
      try { return digest(await readBytes(name)); }
      catch { return null; }
    },
  };
}

export function createDashboardTrainingSources({readJson, resolveInsideRoot, hasTrainingOutput}: SourcesIO) {
  async function discoverCurrentTrainingSources(snapshot: Registry): Promise<CurrentTrainingSource[]> {
    if (!snapshot.ok) return [];
    const registry = snapshot.registry;
    const sources = new Map<string, CurrentTrainingSource>();
    const probe = classifyBoundActiveTrainingProgress(registry, null).source;
    if (probe) {
      const active = classifyBoundActiveTrainingProgress(registry, await readJson(probe.progressPath));
      if (active.status === "connected" && active.source) {
        const relativeRoot = path.posix.dirname(active.source.outputRoot);
        sources.set(`active:${active.source.outputRoot}`, {
          absoluteRoot: resolveInsideRoot(relativeRoot), relativeRoot, runId: active.source.runId,
          packageId: active.source.packageId, artifactDirectory: null, role: "active",
        });
      }
    }
    const latest = object(registry.latestTrainingTerminal);
    const runId = text(latest?.runId);
    if (!runId) return [...sources.values()];
    const bindings = [latest, ...Object.values(object(latest?.evidence) ?? {}).map(object)];
    const checked = new Set<string>();
    for (const binding of bindings) {
      const segments = text(binding?.path)?.replaceAll("\\", "/").split("/");
      if (!segments || segments.some(s => !s || s === "." || s === ".." || s.includes(":"))) continue;
      const index = segments.slice(0, -1).lastIndexOf(runId);
      if (index < 1) continue;
      const relativeRoot = segments.slice(0, index).join("/");
      const runRoot = relativeRoot + "/" + runId;
      if (checked.has(runRoot)) continue;
      checked.add(runRoot);
      if (await hasTrainingOutput(runRoot + "/training-output")) {
        sources.set("latest:" + runRoot, { absoluteRoot: resolveInsideRoot(relativeRoot),
          relativeRoot, runId, packageId: null, artifactDirectory: "training-output", role: "latest" });
      }
    }
    return [...sources.values()];
  }

  async function readActiveDirectCleanLatentStage0Execution(snapshot: Registry): Promise<PostDecodeFormalExecutionProjection | null> {
    if (!snapshot.ok) return null;
    const registry = snapshot.registry;
    const capability = "stage4-direct-condition-clean-latent-generator-change-candidate-v1";
    if (registry.capabilityVersion !== capability || registry.taskId !== "compile_direct_condition_clean_latent_stage0") return null;
    const source = classifyBoundActiveTrainingProgress(registry, null).source;
    if (!source || object(registry.activeExecution)?.capabilityVersion !== capability) return null;
    const runRoot = ".runtime/ai-painter/stage4-direct-clean-latent-formal-stage0/" + source.runId;
    if (source.outputRoot !== runRoot || !source.runId.startsWith("stage4-direct-clean-latent-stage0-")) return null;
    const statePath = runRoot + "/execution-state.json";
    const state = await readJson(statePath);
    if (state?.schemaVersion !== "stage4-direct-clean-latent-stage0-execution-state-v1" ||
        state.runId !== source.runId || state.capabilityVersion !== capability || state.status !== "running" ||
        (state.phase !== "training" && state.phase !== "automatic_machine_review")) return null;
    const progressPath = runRoot + "/training-output/progress.json";
    const reviewProgressPath = runRoot + "/review-progress.json";
    const [progress, reviewProgress] = await Promise.all([readJson(progressPath), readJson(reviewProgressPath)]);
    const matches = (row: JsonObject | null, schema: string) => row?.schemaVersion === schema &&
      row.runId === source.runId && (row.packageId === undefined || row.packageId === source.packageId);
    const training = matches(progress, "stage4-direct-clean-latent-stage0-progress-v1") ? progress : null;
    return { runId: source.runId, statePath, state, progressPath, progress: training, reviewProgressPath,
      reviewProgress: matches(reviewProgress, "stage4-direct-clean-latent-stage0-machine-review-progress-v1") ? reviewProgress : null,
      terminalPath: "", terminal: null, reviewPath: "", review: null,
      occurredAtUtc: text(state.updatedAtUtc) ?? text(training?.updatedAtUtc) ?? text(state.startedAtUtc) };
  }
  return {discoverCurrentTrainingSources, readActiveDirectCleanLatentStage0Execution};
}
