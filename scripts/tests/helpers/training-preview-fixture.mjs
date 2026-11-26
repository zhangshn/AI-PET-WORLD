import { crc32, deflateSync } from 'node:zlib'
import { previewIdentityHash } from '../../../src/server/ai-console/training-preview-history-v1.mjs'

function pngChunk(kind, data) {
  const content = Buffer.concat([Buffer.from(kind), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(content))
  return Buffer.concat([length, content, checksum])
}

export function previewPng() {
  const width = 256
  const height = 192
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2 // RGB
  const scanlines = Buffer.alloc(height * (1 + width * 3))
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function createPreviewFrames({
  frameCount, put, outputRoot, identity, config, plan, bindings,
}) {
  return Array.from({ length: frameCount }, (_, index) => {
    const raw = previewPng()
    const image = { ...put(`${outputRoot}/training-previews/${index}.png`, raw), bytes: raw.length }
    return structuredClone({
      schemaVersion: 'training-preview-diagnostic-record-v1', purpose: 'not_reviewed_diagnostic_only',
      formalOutput: false, checkpointSelectionEligible: false, qualificationEvidence: false, runtimePublicationEligible: false,
      ...identity, modelCapabilityVersion: config.modelCapabilityVersion, ...bindings,
      configurationSha256: previewIdentityHash(config), programBindingsSha256: previewIdentityHash(plan.programBindings),
      worldId: 'training-world:fixture', tick: 0, split: 'train', sampleId: 'train-0', epoch: index + 1, trainOrdinal: 0, trainIndex: 0,
      optimizerSteps: { generator: index * 48, discriminator: index * 48 + 1 },
      phase: 'after_discriminator_update_before_generator_update', forwardSequence: index + 1, image,
    })
  })
}

export function createPreviewCommit({ collection, frames, put, outputRoot, parent }) {
  const directory = `${outputRoot}/training-previews`
  return () => {
    collection.entries = frames.map((frame, index) => ({
      record: put(`${directory}/${index}.json`, frame),
      image: { path: frame.image.path, sha256: frame.image.sha256 },
    }))
    parent.trainingPreviewManifest = put(`${directory}/manifest.json`, collection)
  }
}
