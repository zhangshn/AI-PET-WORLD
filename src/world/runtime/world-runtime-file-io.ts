import { mkdir, open, readFile, rename } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import path from "node:path"
import type { WorldRuntimeSaveRecord } from "./world-runtime-schema"
import { isWorldRuntimeSaveRecord } from "./world-runtime-record-validation"

// Low-level IO only; adapters retain path checks, locking, CAS and journal recovery.
export async function readExistingRuntimeRecord(filePath: string): Promise<WorldRuntimeSaveRecord | null> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Partial<WorldRuntimeSaveRecord>
    if (!isWorldRuntimeSaveRecord(parsed)) throw new Error("runtime record schema invalid")
    return parsed
  } catch (error) {
    if (isNodeFileError(error) && error.code === "ENOENT") return null
    throw error
  }
}

export async function writeRuntimeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  const temp = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  const handle = await open(temp, "wx")
  const errors: unknown[] = []
  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, "utf8")
    await handle.sync()
  } catch (error) {
    errors.push(error)
  } finally {
    try { await handle.close() } catch (error) { errors.push(error) }
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) {
    throw new AggregateError(errors, `Runtime temporary write and close failed: ${errors.map(error => error instanceof Error ? error.message : String(error)).join("; ")}`, { cause: errors[0] })
  }
  await rename(temp, filePath)
}

function isNodeFileError(error: unknown): error is NodeJS.ErrnoException { return error instanceof Error && "code" in error }
