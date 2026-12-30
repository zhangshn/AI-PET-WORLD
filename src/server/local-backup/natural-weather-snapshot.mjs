import {parentPort} from 'node:worker_threads'
import {inspectWorldWeatherHandoff} from '../../../scripts/lib/world-weather-handoff.mjs'

// The console may outlive changes to the historical contract readers. Use one
// fresh, fixed native module graph for a read; no command, path or grant from HTTP.
if (parentPort) {
  try {
    const {inspectWorldWeatherSuccessor}=await import('../../../scripts/lib/world-weather-successor.mjs')
    parentPort.postMessage(await inspectWorldWeatherSuccessor())
  }catch{
    try {
      parentPort.postMessage(await inspectWorldWeatherHandoff())
    }catch{
      parentPort.postMessage(null)
    }
  }
}
