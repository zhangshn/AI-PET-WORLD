// Local source validation requires the installed acquisition, including its original rasters.
import test from 'node:test'
import assert from 'node:assert/strict'
import { qualifyNaturalWorldSources } from '../lib/real-earth-region-governance.mjs'
import { buildEarthGeospatialCompleteMapConditions } from '../lib/natural-world-geospatial-generator.mjs'
import {
  assertMeasuredResult, naturalWorldInput, qualifyNaturalWorldSources as readGeometryFixture,
} from './helpers/southern-dry-path-sources.mjs'

test('the installed measurement and production generator reproduce the southern path regression', async () => {
  const request = { root: process.cwd(), input: naturalWorldInput }
  const measured = qualifyNaturalWorldSources(request)
  const fixture = readGeometryFixture(request)
  const { assignment, newSourcePackage, routeNaturalnessProfile } = measured
  assert.deepEqual(fixture.contract, measured.contract)
  assert.equal(fixture.sourcePackageIdentity, measured.sourcePackageIdentity)
  assert.deepEqual(fixture.assignment, {
    measurementWindowId: assignment.measurementWindowId,
    fingerprints: { direct: assignment.fingerprints.direct },
    metrics: assignment.metrics,
    monsoonSeason: assignment.monsoonSeason,
    regionalLandscapeType: assignment.regionalLandscapeType,
  })
  assert.deepEqual(fixture.newSourcePackage, {
    packageId: newSourcePackage.packageId,
    scope: newSourcePackage.scope,
    identity: {
      countryOrTerritory: newSourcePackage.identity.countryOrTerritory,
      realEarthRegionId: newSourcePackage.identity.realEarthRegionId,
    },
    measurement: { classHistogram: newSourcePackage.measurement.classHistogram },
  })
  assert.deepEqual(fixture.routeNaturalnessProfile, {
    profileId: routeNaturalnessProfile.profileId,
    status: routeNaturalnessProfile.status,
    anonymousGenerationEnvelope: routeNaturalnessProfile.anonymousGenerationEnvelope,
  })
  const proposal = await buildEarthGeospatialCompleteMapConditions({ naturalWorldInput })
  assert.deepEqual(proposal.sourceInputReads, measured.inputReads)
  assert(proposal.sourceInputReads.some(row => row.path.startsWith('.runtime/')))
  assert(proposal.sourceInputReads.every(row => row.fileSha256 === row.expectedFileSha256 && row.bytes > 0))
  assertMeasuredResult(proposal)
})
