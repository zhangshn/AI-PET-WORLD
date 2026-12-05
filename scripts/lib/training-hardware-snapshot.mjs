import fs from "node:fs"
import { spawnSync } from "node:child_process"
import os from "node:os"

function numeric(value) {
  return /^\d+(?:\.\d+)?$/u.test(value) && Number.isFinite(Number(value)) ? Number(value) : null
}

function readComputeRows(processResult) {
  const rows = processResult.status === 0 && typeof processResult.stdout === "string" ? processResult.stdout.split(/\r?\n/u).map(row => row.trim()).filter(Boolean) : null
  const knownProcesses = rows !== null && rows.every(row => {
    const process = /^([1-9]\d*)\s*,\s*(.+)$/u.exec(row)
    if (!process || !Number.isSafeInteger(Number(process[1]))) return false
    const executable = process[2].trim()
    return executable !== "" && !/^(?:n\/a|unknown|\[.*\])$/iu.test(executable)
  })
  return knownProcesses ? rows : null
}

const stage4Options = { encoding: "utf8", windowsHide: true, timeout: 30_000 }
export function readStage4GpuMetrics() {
  const result = spawnSync("nvidia-smi", ["--query-gpu=name,utilization.gpu,memory.used,memory.free", "--format=csv,noheader,nounits"], stage4Options)
  const rows = result.status === 0 && typeof result.stdout === "string" ? result.stdout.trim().split(/\r?\n/u) : []
  const fields = rows.length === 1 ? rows[0].split(",").map(field => field.trim()) : []
  const [name, utilization, used, free] = fields.length === 4 ? fields : []
  return { name: name || null, utilizationPercent: numeric(utilization), memoryUsedMiB: numeric(used), memoryFreeMiB: numeric(free) }
}

export function readStage4TrainingResources(root, schemaVersion, { requireIdle = true, includeThresholds = false } = {}) {
  const gpu = readStage4GpuMetrics()
  const processes = readComputeRows(spawnSync("nvidia-smi", ["--query-compute-apps=pid,process_name", "--format=csv,noheader,nounits"], stage4Options))
  const pythonComputeProcesses = processes?.filter(row => /python/iu.test(row)) ?? null
  const disk = fs.statfsSync(root)
  const diskFreeBytes = Number(disk.bavail) * Number(disk.bsize)
  const thresholds = { maxIdleUtilizationPercent: 10, minFreeMemoryMiB: 4096, minDiskFreeBytes: 4 * 1024 ** 3 }
  const blockers = []
  if (!gpu.name || gpu.memoryUsedMiB === null || gpu.utilizationPercent === null || gpu.utilizationPercent > 100 || gpu.memoryFreeMiB === null) blockers.push("cuda_unavailable")
  if (requireIdle) {
    if (gpu.utilizationPercent === null || gpu.utilizationPercent > thresholds.maxIdleUtilizationPercent) blockers.push("gpu_not_idle")
    if (gpu.memoryFreeMiB === null || gpu.memoryFreeMiB < thresholds.minFreeMemoryMiB) blockers.push("gpu_memory_insufficient")
    if (pythonComputeProcesses === null) blockers.push("gpu_process_query_unavailable")
    else if (pythonComputeProcesses.length) blockers.push("python_gpu_process_active")
  }
  if (diskFreeBytes < thresholds.minDiskFreeBytes) blockers.push("disk_insufficient")
  return {
    schemaVersion, passed: blockers.length === 0, blockers, cpuLogicalProcessors: os.cpus().length,
    memoryFreeBytes: os.freemem(), diskFreeBytes, gpu: { ...gpu, pythonComputeProcesses },
    ...(includeThresholds ? { thresholds } : {}), recordedAtUtc: new Date().toISOString(),
  }
}

export function readTrainingGpuMetrics(cwd) {
  const result = spawnSync("nvidia-smi", [
    "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits",
  ], { cwd, encoding: "utf8", windowsHide: true, timeout: 5000 })
  if (result.status !== 0) return { available: false, stderr: result.stderr || result.error?.message || "GPU query failed" }
  const rows = result.stdout.trim().split(/\r?\n/u)
  const fields = rows.length === 1 ? rows[0].split(",").map(value => value.trim()) : []
  const [name, utilization, used, total, temperature] = fields
  const utilizationPercent = numeric(utilization)
  const memoryUsedMiB = numeric(used)
  const memoryTotalMiB = numeric(total)
  if (fields.length !== 5 || !name || utilizationPercent === null || utilizationPercent > 100
    || memoryUsedMiB === null || memoryTotalMiB === null || memoryTotalMiB <= 0 || memoryUsedMiB > memoryTotalMiB) {
    return { available: false, stderr: "Expected one GPU with valid utilization and memory readings" }
  }
  return { available: true, name, utilizationPercent, memoryUsedMiB, memoryTotalMiB, temperatureCelsius: numeric(temperature) }
}

export function readTrainingHardwareSnapshot({ includeDeviceIndex = false, includeTimestamp = true } = {}) {
  const options = { encoding: "utf8", windowsHide: true, timeout: 5000 }
  const format = "--format=csv,noheader,nounits"
  const metrics = "name,driver_version,memory.total,memory.used,utilization.gpu,temperature.gpu"
  const query = "--query-gpu=" + (includeDeviceIndex ? "index," : "") + metrics
  const gpuResult = spawnSync("nvidia-smi", [query, format], options)
  const processResult = spawnSync("nvidia-smi", ["--query-compute-apps=pid,process_name", format], options)
  const deviceRows = gpuResult.status === 0 ? gpuResult.stdout.trim().split(/\r?\n/u) : []
  const fields = deviceRows.length === 1 ? deviceRows[0].split(",").map(field => field.trim()) : []
  const deviceIndex = includeDeviceIndex ? numeric(fields.shift()) : null
  const [name, driverVersion, total, used, utilization, temperature] = fields
  const memoryTotalMiB = numeric(total)
  const memoryUsedMiB = numeric(used)
  const utilizationPercent = numeric(utilization)
  const available = (!includeDeviceIndex || Number.isSafeInteger(deviceIndex)) && fields.length === 6 && Boolean(name) && memoryTotalMiB > 0
    && memoryUsedMiB !== null && memoryUsedMiB <= memoryTotalMiB
    && utilizationPercent !== null && utilizationPercent <= 100

  const rows = readComputeRows(processResult)
  const cpus = os.cpus()
  return {
    ...(includeTimestamp ? { recordedAtUtc: new Date().toISOString() } : {}),
    cpu: { model: includeTimestamp ? cpus[0]?.model ?? null : cpus[0]?.model, logicalProcessors: cpus.length },
    memory: { totalBytes: os.totalmem(), freeBytes: os.freemem() },
    gpu: {
      available, ...(includeDeviceIndex ? { deviceIndex } : {}), name: name || null, driverVersion: driverVersion || null,
      memoryTotalMiB, memoryUsedMiB, utilizationPercent, temperatureC: numeric(temperature),
      pythonComputeProcessCount: rows !== null ? rows.filter(row => /python/iu.test(row)).length : null,
      computeProcesses: rows,
    },
  }
}
