import assert from 'node:assert/strict';
import test from 'node:test';
import { validateWorkerTerminal as shared } from '../lib/ai-painter-parameter60-owned-worker-v1.mjs';
import { validateWorkerTerminal as p48v1 } from '../diagnose-ai-painter-parameter48-causal-gpu-v1.mjs';
import { validateWorkerTerminal as p48v2 } from '../diagnose-ai-painter-parameter48-causal-gpu-v2.mjs';
import { validateWorkerTerminal as p88 } from '../diagnose-ai-painter-parameter88-causal-gpu-v1.mjs';
import { validateWorkerTerminal as p90 } from '../diagnose-ai-painter-parameter90-causal-gpu-v1.mjs';
import { validateWorkerTerminal as p60 } from '../diagnose-ai-painter-parameter60-causal-gpu.mjs';
import { validateWorkerTerminal as p0 } from '../diagnose-ai-painter-parameter0-training-causal-gpu-v1.mjs';

function terminal(cpu = false) {
  return {
    status: cpu ? 'cpu_preflight_passed_not_gpu_or_root_cause' : 'diagnostic_not_reproduced',
    trainingAllowed: false, stage4Qualified: false, historicalReplayAllowed: false,
    counts: {
      optimizerConstruction: 0, optimizerUpdates: 0, discriminatorAutograd: 0,
      generatorForwards: cpu ? 0 : 1, generatorAutogradAttempts: cpu ? 0 : 5,
      generatorAutogradCompleted: cpu ? 0 : 5, cudaCalls: 0, localFp64WeightVjp: 0,
    },
  };
}

test('four actual diagnostic entry exports share the five-gradient validator', () => {
  for (const validate of [p48v1, p48v2, p88, p90]) assert.equal(validate, shared);
  assert.notEqual(p60, shared);
  assert.notEqual(p0, shared);
});

test('CPU, completed, non-reproduced and failed diagnostic observations preserve input', () => {
  const cpu = terminal(true), notReproduced = terminal();
  const complete = terminal();
  complete.status = 'diagnostic_target_evidence_complete';
  complete.counts.localFp64WeightVjp = 5;
  complete.counts.localFp64WeightVjpAttempts = 5;
  const failed = terminal();
  failed.status = 'diagnostic_failed_closed';
  failed.counts.generatorAutogradAttempts = 2;
  failed.counts.generatorAutogradCompleted = 1;
  for (const [value, isCpu] of [[cpu, true], [notReproduced, false], [complete, false], [failed, false]]) {
    const before = structuredClone(value);
    assert.equal(shared(value, isCpu), undefined);
    assert.deepEqual(value, before);
    assert.equal(value.trainingAllowed, false);
    assert.equal(value.stage4Qualified, false);
  }
});

test('diagnostic receipts cannot claim training, historical replay or optimizer work', () => {
  for (const key of ['trainingAllowed', 'stage4Qualified', 'historicalReplayAllowed']) {
    const value = terminal(); value[key] = true;
    assert.throws(() => shared(value, false), key);
  }
  for (const key of ['optimizerConstruction', 'optimizerUpdates', 'discriminatorAutograd']) {
    const value = terminal(); value.counts[key] = 1;
    assert.throws(() => shared(value, false), key);
  }
});

test('CPU receipt rejects any forward, autograd attempt or CUDA call', () => {
  for (const key of ['generatorForwards', 'generatorAutogradAttempts', 'cudaCalls']) {
    const value = terminal(true); value.counts[key] = 1;
    assert.throws(() => shared(value, true), key);
  }
});

test('malformed and unfinished observations fail without modifying their input', () => {
  for (const value of [null, undefined, false, 'receipt', {}, { counts: {} }])
    assert.throws(() => shared(value, false));
  const value = terminal(); value.status = 'diagnostic_target_gate_observed';
  const before = structuredClone(value);
  assert.throws(() => shared(value, false));
  assert.deepEqual(value, before);
});

test('counts reject nonintegers, negatives, excess and completion beyond attempts', () => {
  for (const key of ['generatorForwards', 'generatorAutogradAttempts', 'generatorAutogradCompleted', 'localFp64WeightVjp']) {
    for (const bad of [-1, 0.5, NaN, Infinity, '1', 6]) {
      const value = terminal(); value.counts[key] = bad;
      assert.throws(() => shared(value, false), key + ':' + String(bad));
    }
  }
  const value = terminal(); value.status = 'diagnostic_failed_closed';
  value.counts.generatorAutogradAttempts = 1; value.counts.generatorAutogradCompleted = 2;
  assert.throws(() => shared(value, false));
});

test('complete evidence requires five completed gradients and five local VJPs', () => {
  for (const key of ['generatorAutogradAttempts', 'generatorAutogradCompleted', 'localFp64WeightVjp']) {
    const value = terminal(); value.status = 'diagnostic_target_evidence_complete';
    value.counts.localFp64WeightVjp = 5; value.counts[key] = 4;
    assert.throws(() => shared(value, false), key);
  }
  const value = terminal(); value.counts.localFp64WeightVjp = 1;
  assert.throws(() => shared(value, false));
});

test('local VJP attempt count must cover completed work and stay inside the limit', () => {
  for (const attempts of [-1, 0.5, NaN, Infinity, 4, 6]) {
    const value = terminal(); value.status = 'diagnostic_target_evidence_complete';
    value.counts.localFp64WeightVjp = 5; value.counts.localFp64WeightVjpAttempts = attempts;
    assert.throws(() => shared(value, false));
  }
});

test('four-gradient predecessor keeps its separate acceptance boundary', () => {
  const value = terminal(); value.counts.generatorAutogradAttempts = 4;
  value.counts.generatorAutogradCompleted = 4;
  assert.doesNotThrow(() => p60(value, false));
  assert.throws(() => shared(value, false));
  assert.throws(() => p60(terminal(), false));
});
