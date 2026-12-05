import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { readEarthRunManifest, readVerifiedRasterSource, decodeRasterBytes, writeGzipAtomic } from '../lib/earth-raster-evidence.mjs';
import {scoreCandidate, compareRankings, createHydrologyProfileComparison, assertDisjointMeasurementWindows} from '../lib/earth-window-ranking.mjs';

function createRasterDirectory(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'earth-raster-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent);
    assert(path.basename(root).startsWith('earth-raster-'));
    fs.rmSync(root, { recursive: true });
  });
  return root;
}

test('run evidence identifies the manifest bytes used even if the pointer advances', t => {
  const root = createRasterDirectory(t);
  const pointer = path.join(root, 'latest.json');
  const bytes = Buffer.from('{ "runId": "first", "value": 9 }\n');
  fs.writeFileSync(path.join(root, 'first.json'), bytes);
  fs.writeFileSync(pointer, JSON.stringify({runPath: 'first.json', runId: 'first'}));
  const result = readEarthRunManifest(root, pointer, 'measurement_window');
  fs.writeFileSync(pointer, JSON.stringify({runPath: 'second.json', runId: 'second'}));
  fs.appendFileSync(path.join(root, 'first.json'), ' ');
  assert.deepEqual(result, {
    manifest: {runId: 'first', value: 9},
    evidence: {role: 'measurement_window', runId: 'first', path: 'first.json',
      sha256: createHash('sha256').update(bytes).digest('hex')},
  });
});

test('run selection checks a declared identity and preserves path-only historical pointers', t => {
  const root = createRasterDirectory(t);
  const pointer = path.join(root, 'latest.json');
  fs.writeFileSync(path.join(root, 'first.json'), JSON.stringify({runId: 'first'}));
  for (const runId of ['other', null]) {
    fs.writeFileSync(pointer, JSON.stringify({runPath: 'first.json', runId}));
    assert.throws(() => readEarthRunManifest(root, pointer, 'measurement_window'), /run identity mismatch/);
  }
  fs.writeFileSync(pointer, JSON.stringify({runPath: 'first.json'}));
  assert.equal(readEarthRunManifest(root, pointer, 'measurement_window').evidence.runId, 'first');
});

test('raster publication preserves unrelated temporary evidence and publishes complete gzip bytes', t => {
  const root = createRasterDirectory(t);
  const file = path.join(root, 'window.gz');
  t.mock.method(Date, 'now', () => 12345);
  const other = `${file}.${process.pid}.12345.tmp`;
  fs.writeFileSync(other, 'pending raster');
  for (const bytes of [Buffer.from([1, 2]), Buffer.from([3, 4, 5])]) {
    writeGzipAtomic(file, bytes);
    assert.deepEqual(fs.readFileSync(file), gzipSync(bytes, { level: 9 }));
    assert.equal(fs.readFileSync(other, 'utf8'), 'pending raster');
    assert.equal(fs.readdirSync(root).length, 2);
  }
});

test('raster decoding uses the bytes authenticated before a source refresh', t => {
  const root = createRasterDirectory(t);
  const name = 'window.gz', file = path.join(root, name);
  const first = gzipSync(Buffer.from([1, 2]));
  const sha = createHash('sha256').update(first).digest('hex');
  fs.writeFileSync(file, first);
  const verified = readVerifiedRasterSource(root, name, sha);
  fs.writeFileSync(file, gzipSync(Buffer.from([3, 4])));
  assert.deepEqual([...decodeRasterBytes(verified, 2, 'wrong grid size')], [1, 2]);
  assert.throws(() => readVerifiedRasterSource(root, name, sha), /evidence hash mismatch/);
  assert.throws(() => readVerifiedRasterSource(root, 'missing.gz', sha), /evidence missing/);
});

test('raster decoding enforces the declared byte count on empty, short, and oversized grids', () => {
  const empty = gzipSync(Buffer.alloc(0)), two = gzipSync(Buffer.from([1, 2]));
  assert.equal(decodeRasterBytes(empty, 0, 'wrong grid size').length, 0);
  for (const [raw, size] of [[empty, 1], [two, 0], [two, 1], [two, 3], [two, NaN]]) {
    assert.throws(() => decodeRasterBytes(raw, size, 'wrong grid size'), /wrong grid size/);
  }
});

test('source pixel windows may share edges and corners; the first intersecting slots are identified', () => {
  const slot = (slotId, left, top) => ({slotId, sourcePixelWindow: {left, top, width: 2, height: 2}});
  const touching = [slot('A', 0, 0), slot('B', 2, 0), slot('C', 2, 2)];
  assertDisjointMeasurementWindows(touching, assert);
  const intersecting = [...touching, slot('D', 1, 0)];
  assert.throws(() => assertDisjointMeasurementWindows(intersecting, assert), /selected windows overlap: A and D/);
  assert.throws(() => assertDisjointMeasurementWindows(intersecting, assert, 'selected measurement windows'),
    /selected measurement windows overlap: A and D/);
});

const candidate = () => ({metrics: {
  relativeRelief: 0.4, relativeElevation: 0.6, normalizedSlope: {mean: 0.2},
  drainageLikelihoodRatio: 0.3,
  reconstructedLandCoverRatio: {treeCover: 0.5, grassland: 0.1, bareOrSparse: 0.2},
  humanRemovalRatio: 0.1,
}});
const roundedScore = (type, season) => Number(scoreCandidate(candidate(), {
  regionalLandscapeType: type, monsoonSeason: season,
}).toFixed(12));

test('measured landscape families retain their distinct existing ranking', () => {
  for (const [type, expected] of [['unknown', 0.185], ['mountain', 1.305], ['valley', 1.245],
    ['swamp', 1.555], ['grassland', 1.145], ['forest', 0.685]]) {
    assert.equal(roundedScore(type), expected, type);
  }
});

test('overlapping landscape descriptors accumulate and seasonal adjustments remain separate', () => {
  assert.equal(roundedScore('forest-valley-grassland'), 2.705);
  assert.equal(roundedScore('unknown', 'wet_season'), 0.305);
  assert.equal(roundedScore('unknown', 'dry_season'), 0.585);
  assert.equal(roundedScore('unknown', 'transition'), 0.185);
});

test('ranking ties resolve by distance, previous-window distance, fit, then stable candidate ID', () => {
  const row = {minimumDistanceFromAnySelected: 2, distanceFromCurrentSlot123Window: 3, riverFloodplainFit: 4, candidateId: 'b'};
  for (const key of ['minimumDistanceFromAnySelected', 'distanceFromCurrentSlot123Window', 'riverFloodplainFit']) {
    assert(compareRankings({...row, [key]: row[key] + 1}, row) < 0, key);
    assert(compareRankings(row, {...row, [key]: row[key] + 1}) > 0, key);
  }
  assert(compareRankings({...row, candidateId: 'a'}, row) < 0);
  assert.equal(compareRankings(row, {...row}), 0);
  assert(compareRankings({...row, minimumDistanceFromAnySelected: 3, riverFloodplainFit: 0}, row) < 0);
});

const make = (overrides = {}) => createHydrologyProfileComparison({
  FEATURE_KEYS: ['flow', 'support'], round: n => Number(n.toFixed(8)),
  assert: (condition, message) => { if (!condition) throw new Error(message); }, ...overrides,
});
const profile = (flow, support = flow) => ({coarseBands: Array.from({length: 8}, () => ({flow, support}))});

test('hydrology comparison preserves eight-band order and mean absolute distance', () => {
  const comparison = make(), left = profile(0.2, 0.4), right = profile(0.6, 0.8);
  assert.deepEqual(comparison.profileFeatures(left), Array.from({length: 8}, () => [0.2, 0.4]).flat());
  assert.equal(comparison.profileDistance(left, right), 0.4);
  assert.equal(comparison.profileDistance(right, left), 0.4);
  assert.equal(comparison.profileDistance(left, left), 0);
});

test('missing bands or nonfinite features are rejected through the original assertion provider', () => {
  const comparison = make();
  assert.throws(() => comparison.profileFeatures({coarseBands: []}), /eight bands/);
  for (const value of [undefined, NaN, Infinity, '0.2']) {
    assert.throws(() => comparison.profileFeatures(profile(value)), /coarse feature missing: flow/);
  }
  const primary = new Error('caller assertion');
  const own = make({assert: condition => { if (!condition) throw primary; }});
  assert.throws(() => own.profileFeatures({}), error => error === primary);
});

test('each caller retains its own feature selection and rounding callback', () => {
  const calls = [], left = profile(0.2, 0.4), right = profile(0.6, 0.8);
  const first = make({FEATURE_KEYS: ['support'], round: value => { calls.push(value); return 'rounded by caller'; }});
  const second = make({FEATURE_KEYS: ['flow']});
  assert.equal(first.profileDistance(left, right), 'rounded by caller');
  assert.equal(calls.length, 1); assert(Math.abs(calls[0] - 0.4) < 1e-12);
  assert.deepEqual(second.profileFeatures(left), Array(8).fill(0.2));
  assert.notEqual(first.profileFeatures, second.profileFeatures);
});

test('pure ranking and comparison do not mutate the supplied measurement objects', () => {
  const input = candidate(), left = profile(0.2), right = profile(0.6);
  const before = structuredClone({input, left, right});
  scoreCandidate(input, {regionalLandscapeType: 'forest'}); make().profileDistance(left, right);
  assert.deepEqual({input, left, right}, before);
});
