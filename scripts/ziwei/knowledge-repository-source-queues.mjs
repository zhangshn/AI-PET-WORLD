import { fail, assertList, assertString } from "./knowledge-repository-assertions.mjs"

export function checkRepositorySourceQueues({
  sourceReferenceLayerIndex,
  sourceReferenceLayerRecordCounts,
  sourceReferenceReviewQueue,
  contentExpansionPriorityQueue,
  theorySourceReferenceDetails,
  theorySourceReferenceIds,
  ZIWEI_SOURCE_REFERENCE_INDEX_TOTAL_RECORD_COUNT,
  assertSourceReferences
}) {
  assertSourceReferenceLayerIndex(sourceReferenceLayerIndex, sourceReferenceLayerRecordCounts)
  assertSourceReferenceReviewQueue(sourceReferenceReviewQueue, sourceReferenceLayerIndex)
  assertContentExpansionPriorityQueue(contentExpansionPriorityQueue, sourceReferenceLayerIndex)

  function assertSourceReferenceLayerIndex(index, recordCounts) {
    assertList("source-reference-layer-index", index, "items", 22)

    if (index.length !== recordCounts.size) {
      fail(
        `source reference layer index count mismatch: ${index.length} !== ${recordCounts.size}`
      )
    }

    if (ZIWEI_SOURCE_REFERENCE_INDEX_TOTAL_RECORD_COUNT !== 2938) {
      fail(
        `source reference layer index total mismatch: ${ZIWEI_SOURCE_REFERENCE_INDEX_TOTAL_RECORD_COUNT} !== 2938`
      )
    }

    const layerIds = new Set()
    let summedRecordCount = 0

    index.forEach((item, indexPosition) => {
      assertString(item.layerId, item.layerId, "layerId", 5)
      assertString(item.layerId, item.label, "label", 2)
      assertString(item.layerId, item.layerKind, "layerKind", 5)
      assertString(item.layerId, item.recordKind, "recordKind", 3)
      assertString(item.layerId, item.theoryBoundary, "theoryBoundary", 12)
      assertString(item.layerId, item.verificationEntry, "verificationEntry", 12)
      assertList(item.layerId, item.notes, "notes", 1)
      assertSourceReferences(item.layerId, item.sourceReferences, 4)
      assertList(item.layerId, item.sourceIds, "sourceIds", 4)

      if (layerIds.has(item.layerId)) {
        fail(`duplicated source reference layer id: ${item.layerId}`)
      }
      layerIds.add(item.layerId)

      if (!recordCounts.has(item.layerId)) {
        fail(`source reference layer index contains unknown layer id ${item.layerId}`)
      }

      const expectedRecordCount = recordCounts.get(item.layerId)
      if (item.recordCount !== expectedRecordCount) {
        fail(
          `${item.layerId}: source reference layer record count mismatch ${item.recordCount} !== ${expectedRecordCount}`
        )
      }

      const sourceIds = item.sourceReferences.map((reference) => reference.sourceId)
      if (item.sourceIds.join("|") !== sourceIds.join("|")) {
        fail(`${item.layerId}: sourceIds must mirror sourceReferences order`)
      }

      sourceIds.forEach((sourceId) => {
        if (!theorySourceReferenceIds.has(sourceId)) {
          fail(
            `${item.layerId}: source reference index item ${indexPosition} points to unknown theory source ${sourceId}`
          )
        }
      })

      summedRecordCount += item.recordCount
    })

    recordCounts.forEach((_value, layerId) => {
      if (!layerIds.has(layerId)) {
        fail(`source reference layer index missing layer id ${layerId}`)
      }
    })

    if (summedRecordCount !== ZIWEI_SOURCE_REFERENCE_INDEX_TOTAL_RECORD_COUNT) {
      fail(
        `source reference layer index summed count mismatch: ${summedRecordCount} !== ${ZIWEI_SOURCE_REFERENCE_INDEX_TOTAL_RECORD_COUNT}`
      )
    }
  }

  function assertSourceReferenceReviewQueue(queue, layerIndex) {
    assertList("source-reference-review-queue", queue, "items", 12)

    if (queue.length !== theorySourceReferenceDetails.length) {
      fail(
        `source reference review queue count mismatch: ${queue.length} !== ${theorySourceReferenceDetails.length}`
      )
    }

    const queueSourceIds = new Set()
    const layerRecordCountBySourceId = new Map()
    const layerIdsBySourceId = new Map()

    layerIndex.forEach((layer) => {
      layer.sourceIds.forEach((sourceId) => {
        layerRecordCountBySourceId.set(
          sourceId,
          (layerRecordCountBySourceId.get(sourceId) ?? 0) + layer.recordCount
        )

        const layerIds = layerIdsBySourceId.get(sourceId) ?? []
        layerIds.push(layer.layerId)
        layerIdsBySourceId.set(sourceId, layerIds)
      })
    })

    queue.forEach((item) => {
      assertString(item.queueId, item.queueId, "queueId", 12)
      assertString(item.queueId, item.sourceId, "sourceId", 5)
      assertString(item.queueId, item.sourceTitle, "sourceTitle", 2)
      assertString(item.queueId, item.sourceKind, "sourceKind", 5)
      assertString(item.queueId, item.sourceReliability, "sourceReliability", 3)
      assertString(item.queueId, item.reviewTier, "reviewTier", 5)
      assertString(item.queueId, item.priority, "priority", 2)
      assertList(item.queueId, item.reviewFocus, "reviewFocus", 2)
      assertList(item.queueId, item.downgradeBoundary, "downgradeBoundary", 2)
      assertString(item.queueId, item.nextAction, "nextAction", 8)

      if (!theorySourceReferenceIds.has(item.sourceId)) {
        fail(`${item.queueId}: review queue points to unknown source ${item.sourceId}`)
      }

      if (queueSourceIds.has(item.sourceId)) {
        fail(`duplicated source reference review queue source id: ${item.sourceId}`)
      }
      queueSourceIds.add(item.sourceId)

      const expectedLayerIds = layerIdsBySourceId.get(item.sourceId) ?? []
      if (item.citedByLayerIds.join("|") !== expectedLayerIds.join("|")) {
        fail(`${item.queueId}: citedByLayerIds mismatch`)
      }

      const expectedRecordCount = layerRecordCountBySourceId.get(item.sourceId) ?? 0
      if (item.citedRecordCount !== expectedRecordCount) {
        fail(
          `${item.queueId}: citedRecordCount mismatch ${item.citedRecordCount} !== ${expectedRecordCount}`
        )
      }
    })

    theorySourceReferenceIds.forEach((sourceId) => {
      if (!queueSourceIds.has(sourceId)) {
        fail(`source reference review queue missing ${sourceId}`)
      }
    })

    assertReviewQueueItem(queue, "project.star-catalog", {
      tier: "hard-rule",
      priority: "P0",
      hardRule: true,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "project.pattern-catalog", {
      tier: "hard-rule",
      priority: "P0",
      hardRule: true,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "project.transformation-rules", {
      tier: "hard-rule",
      priority: "P0",
      hardRule: true,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "project.brightness-table", {
      tier: "hard-rule",
      priority: "P0",
      hardRule: true,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "project.dynamic-flow-rules", {
      tier: "hard-rule",
      priority: "P0",
      hardRule: true,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "project.content-dictionary", {
      tier: "dictionary-baseline",
      priority: "P1",
      hardRule: false,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "internal.synthesis-reading-order", {
      tier: "synthesis-boundary",
      priority: "P1",
      hardRule: false,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "classic.ziwei-doushu-quanshu", {
      tier: "lineage-reference",
      priority: "P2",
      hardRule: false,
      minCitedRecordCount: 1
    })
    assertReviewQueueItem(queue, "human.calibration-notes", {
      tier: "manual-review",
      priority: "P3",
      hardRule: false,
      minCitedRecordCount: 0
    })
    assertReviewQueueItem(queue, "external.modern-reference-metadata", {
      tier: "metadata-only",
      priority: "P3",
      hardRule: false,
      minCitedRecordCount: 0
    })
  }

  function assertContentExpansionPriorityQueue(queue, layerIndex) {
    assertList("content-expansion-priority-queue", queue, "items", 12)

    const layerIds = new Set(layerIndex.map((layer) => layer.layerId))
    const itemIds = new Set()
    const priorityCounts = new Map()

    queue.forEach((item) => {
      assertString(item.itemId, item.itemId, "itemId", 12)
      assertString(item.itemId, item.title, "title", 4)
      assertString(item.itemId, item.priority, "priority", 2)
      assertString(item.itemId, item.domain, "domain", 5)
      assertString(item.itemId, item.goal, "goal", 12)
      assertList(item.itemId, item.relatedSourceIds, "relatedSourceIds", 1)
      assertList(item.itemId, item.deliverables, "deliverables", 2)
      assertList(item.itemId, item.acceptanceChecks, "acceptanceChecks", 2)
      assertList(item.itemId, item.copyrightBoundary, "copyrightBoundary", 1)

      if (itemIds.has(item.itemId)) {
        fail(`duplicated content expansion priority item id: ${item.itemId}`)
      }
      itemIds.add(item.itemId)
      priorityCounts.set(item.priority, (priorityCounts.get(item.priority) ?? 0) + 1)

      item.relatedLayerIds.forEach((layerId) => {
        if (!layerIds.has(layerId)) {
          fail(`${item.itemId}: unknown related layer id ${layerId}`)
        }
      })

      item.relatedSourceIds.forEach((sourceId) => {
        if (!theorySourceReferenceIds.has(sourceId)) {
          fail(`${item.itemId}: unknown related source id ${sourceId}`)
        }
      })
    })

    queue.forEach((item) => {
      item.blockedBy.forEach((blockedByItemId) => {
        if (!itemIds.has(blockedByItemId)) {
          fail(`${item.itemId}: blockedBy points to unknown item ${blockedByItemId}`)
        }
      })
    })

    assertPriorityCount(priorityCounts, "P0", 3)
    assertPriorityCount(priorityCounts, "P1", 4)
    assertPriorityCount(priorityCounts, "P2", 4)
    assertPriorityCount(priorityCounts, "P3", 1)

    assertPriorityItem(queue, "content-expansion.p0.algorithm-source-drift-audit", "P0")
    assertPriorityItem(queue, "content-expansion.p0.pattern-breakage-detail", "P0")
    assertPriorityItem(queue, "content-expansion.p0.dynamic-flow-inheritance", "P0")
    assertPriorityItem(queue, "content-expansion.p1-star-detail-deepening", "P1")
    assertPriorityItem(queue, "content-expansion.p2-classic-term-index", "P2")
    assertPriorityItem(queue, "content-expansion.p3-human-calibration-samples", "P3")
  }

  function assertPriorityCount(priorityCounts, priority, expectedCount) {
    const actualCount = priorityCounts.get(priority) ?? 0
    if (actualCount !== expectedCount) {
      fail(`content expansion ${priority} count mismatch ${actualCount} !== ${expectedCount}`)
    }
  }

  function assertPriorityItem(queue, itemId, priority) {
    const item = queue.find((entry) => {
      return entry.itemId === itemId
    })

    if (!item) {
      fail(`content expansion priority queue missing ${itemId}`)
    }

    if (item.priority !== priority) {
      fail(`${itemId}: priority mismatch ${item.priority} !== ${priority}`)
    }
  }

  function assertReviewQueueItem(queue, sourceId, expected) {
    const item = queue.find((entry) => {
      return entry.sourceId === sourceId
    })

    if (!item) {
      fail(`source reference review queue missing expected source ${sourceId}`)
    }

    if (item.reviewTier !== expected.tier) {
      fail(`${sourceId}: review tier mismatch ${item.reviewTier} !== ${expected.tier}`)
    }

    if (item.priority !== expected.priority) {
      fail(`${sourceId}: priority mismatch ${item.priority} !== ${expected.priority}`)
    }

    if (item.canActAsHardRule !== expected.hardRule) {
      fail(`${sourceId}: hard rule flag mismatch`)
    }

    if (item.citedRecordCount < expected.minCitedRecordCount) {
      fail(
        `${sourceId}: citedRecordCount ${item.citedRecordCount} is below ${expected.minCitedRecordCount}`
      )
    }
  }
}
