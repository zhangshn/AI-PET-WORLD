import assert from 'node:assert/strict';
import test from 'node:test';
import {createPreparationFailureClassifier} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs';
import {classifyPreparationFailure as decode1} from '../run-ai-painter-decode1-entry-weight-quality-v1.mjs';
import {classifyPreparationFailure as ecology} from '../run-ai-painter-ecology-decode1-quality-v1.mjs';
import {classifyPreparationFailure as terrain} from '../run-ai-painter-ecology-terrain-detail-quality-v1.mjs';
import {classifyPreparationFailure as objects} from '../run-ai-painter-object-support-structure-quality-v1.mjs';

const refusalCases = [
  ['active execution refused', 'active_execution'],
  ['concurrent active execution refused', 'active_execution'],
  ['unknown or active guard refused', 'owned_guard'],
  ['same live CPU call required', 'cpu_live_proof'],
  ['same retained CPU call must confirm all fixture links removed', 'cpu_fixture_cleanup'],
  ['GPU qualification cannot be consumed twice', 'qualification_consumed'],
  ['consumed qualification cannot retry', 'qualification_consumed'],
  ['consumed qualification without accepted result cannot retry', 'qualification_consumed'],
  ['CPU preparation deadline', 'cpu_deadline'],
  ['existing Run requires its exact registered preparation request', 'existing_run'],
  ['existing model/CPU/consumed namespace refused', 'existing_run'],
  ['source file ceiling', 'source_limit'],
  ['unique source closure ceiling', 'source_limit'],
];
const ioCodes = ['ENOENT', 'EACCES', 'EPERM', 'EBUSY', 'EEXIST', 'ETIMEDOUT', 'ENOSPC', 'EIO', 'OWNED_GUARD_BUSY'];

// All imports are inactive facades. Only scalar error classification runs here.
for (const [name, classify] of Object.entries({decode1, ecology, terrain, objects})) {
  test(`${name}: preparation refusal reasons retain their public error codes`, () => {
    for (const [message, reason] of refusalCases) {
      const result = classify(new Error(message), 'preparation');
      assert.equal(result.errorCode, 'decode1_preparation_' + reason);
      assert.equal(result.primaryError.reason, reason);
      assert.equal(result.rawStackRecorded, false);
    }
    for (const reason of ['key_missing', 'key_short', 'key_conflict', 'load_failed', 'root_mismatch', 'loader_source_mismatch', 'loader_version_mismatch', 'state_changed'])
      assert.equal(classify(new Error('local_v2_deployment_' + reason), 'preparation').errorCode,
        'decode1_preparation_stable_configuration_' + reason);
  });

  test(`${name}: IO codes remain failures with bounded metadata`, () => {
    for (const code of ioCodes) {
      const result = classify(Object.assign(new Error('private path F:/secret'), {code}), 'qualification');
      assert.equal(result.errorCode, 'decode1_qualification_io_' + code.toLowerCase());
      assert.equal(result.primaryError.code, code);
      assert(!JSON.stringify(result).includes('F:/secret'));
    }
  });

  test(`${name}: unknown errors cannot leak raw messages or stacks`, () => {
    for (const error of [null, undefined, 'PRIVATE_TEXT', {message: 'PRIVATE_TEXT', stack: 'PRIVATE_STACK'},
      Object.assign(new Error('PRIVATE_TEXT'), {code: 'PRIVATE_CODE', name: 'PRIVATE_NAME'})]) {
      const result = classify(error, 'arguments');
      assert.equal(result.errorCode, 'decode1_arguments_runtime_exception');
      assert.equal(result.primaryError.type, 'Error');
      assert.equal(result.primaryError.code, null);
      assert.equal(result.messageRecorded, false);
      assert.equal(result.primaryError.untrustedMessageSuppressed, true);
      assert(!JSON.stringify(result).includes('PRIVATE_'));
    }
  });

  test(`${name}: error metadata preserves allowed fields and rejects oversized values`, () => {
    const result = classify(Object.assign(new TypeError('private failure'), {errno: -5, status: 7, syscall: 'read'}), 'preparation');
    assert.equal(result.primaryError.type, 'TypeError');
    assert.equal(result.primaryError.errno, -5);
    assert.equal(result.primaryError.exitStatus, 7);
    assert.equal(result.primaryError.operation, 'read');
    const invalid = classify({errno: 2 ** 40, status: 256, syscall: 'PRIVATE_OPERATION'}, 'preparation');
    for (const field of ['errno', 'exitStatus', 'operation']) assert.equal(Object.hasOwn(invalid.primaryError, field), false);
  });

  test(`${name}: stage and failure precedence stay unchanged`, () => {
    for (const stage of ['arguments', 'preparation', 'qualification']) {
      const error = Object.assign(new Error('source file ceiling'), {code: 'ENOSPC'});
      assert.equal(classify(error, stage).errorCode, 'decode1_' + stage + '_source_limit');
      assert.equal(classify(Object.assign(new Error('private assertion'), {code: 'ERR_ASSERTION'}), stage).errorCode,
        'decode1_' + stage + '_contract_refused');
    }
  });

  test(`${name}: classifier does not change the original failure`, () => {
    const error = Object.freeze(Object.assign(new Error('original private failure'), {code: 'EIO', errno: -5}));
    const before = Object.getOwnPropertyDescriptors(error);
    classify(error, 'preparation'); classify(error, 'qualification');
    assert.deepEqual(Object.getOwnPropertyDescriptors(error), before);
  });
}

test('factory keeps each entry metadata reader independent and passes the original error', () => {
  const error = new Error('original'), calls = [];
  const first = createPreparationFailureClassifier(value => { calls.push(value); return {reason: 'first reason', code: null, messageRecorded: false}; });
  const second = createPreparationFailureClassifier(value => { calls.push(value); return {reason: 'second reason', code: null, messageRecorded: false}; });
  assert.equal(first(error, 'preparation').errorCode, 'decode1_preparation_first_reason');
  assert.equal(second(error, 'preparation').errorCode, 'decode1_preparation_second_reason');
  assert.deepEqual(calls, [error, error]);
});

test('metadata reader failure is preserved instead of being converted into success', () => {
  const original = new Error('metadata unavailable');
  const classify = createPreparationFailureClassifier(() => { throw original; });
  assert.throws(() => classify(new Error('input'), 'preparation'), error => error === original);
});
