import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PKCE_TTL_MS,
  formatConnectedNotice,
  resolveAuthCallbackParams,
} from '../src/auth-callback.ts';

const pendingSession = {
  state: 'expected-state',
  verifier: 'pkce-verifier-value',
  createdAt: 1_000_000,
};

test('resolveAuthCallbackParams accepts a valid code and matching state', () => {
  const result = resolveAuthCallbackParams(
    { code: ' obs_code_123 ', state: ' expected-state ' },
    pendingSession,
    pendingSession.createdAt + 10_000,
  );
  assert.deepEqual(result, {
    ok: true,
    code: 'obs_code_123',
    verifier: 'pkce-verifier-value',
  });
});

test('resolveAuthCallbackParams handles cancelled and error callbacks without succeeding', () => {
  const cancelled = resolveAuthCallbackParams(
    { error: 'access_denied' },
    pendingSession,
    pendingSession.createdAt + 1_000,
  );
  assert.deepEqual(cancelled, {
    ok: false,
    clearPending: true,
    notice: 'Podwise connection cancelled.',
  });

  const failedWithDescription = resolveAuthCallbackParams(
    { error: 'server_error', error_description: 'Paid plan required' },
    pendingSession,
    pendingSession.createdAt + 1_000,
  );
  assert.deepEqual(failedWithDescription, {
    ok: false,
    clearPending: true,
    notice: 'Podwise connection failed: Paid plan required',
  });
});

test('resolveAuthCallbackParams rejects missing code, missing/mismatched state, and expired PKCE', () => {
  const missingCode = resolveAuthCallbackParams(
    { state: 'expected-state' },
    pendingSession,
    pendingSession.createdAt + 1_000,
  );
  assert.deepEqual(missingCode, {
    ok: false,
    clearPending: false,
    notice: 'Podwise connection failed: missing authorization code.',
  });

  const missingState = resolveAuthCallbackParams(
    { code: 'obs_code_123' },
    pendingSession,
    pendingSession.createdAt + 1_000,
  );
  assert.deepEqual(missingState, {
    ok: false,
    clearPending: false,
    notice: 'Podwise connection expired. Please try connecting again.',
  });

  const wrongState = resolveAuthCallbackParams(
    { code: 'obs_code_123', state: 'wrong-state' },
    pendingSession,
    pendingSession.createdAt + 1_000,
  );
  assert.deepEqual(wrongState, {
    ok: false,
    clearPending: false,
    notice: 'Podwise connection expired. Please try connecting again.',
  });

  const expired = resolveAuthCallbackParams(
    { code: 'obs_code_123', state: 'expected-state' },
    pendingSession,
    pendingSession.createdAt + PKCE_TTL_MS + 1,
  );
  assert.deepEqual(expired, {
    ok: false,
    clearPending: true,
    notice: 'Podwise connection expired. Please try connecting again.',
  });
});

test('formatConnectedNotice includes vault name when available', () => {
  assert.equal(formatConnectedNotice('My Vault'), 'Podwise connected successfully (My Vault).');
  assert.equal(formatConnectedNotice('   '), 'Podwise connected successfully.');
  assert.equal(formatConnectedNotice(null), 'Podwise connected successfully.');
});
