import type { PendingPkceSession } from './types';

export const PKCE_TTL_MS = 15 * 60 * 1000;
export const CONNECT_SUCCESS_NOTICE_DURATION_MS = 6000;
export const CONNECT_ERROR_NOTICE_DURATION_MS = 8000;

export type AuthCallbackResolution =
  | {
      ok: true;
      code: string;
      verifier: string;
    }
  | {
      ok: false;
      clearPending: boolean;
      notice: string;
    };

export function resolveAuthCallbackParams(
  params: Record<string, string | undefined>,
  pending: PendingPkceSession | null,
  now = Date.now(),
): AuthCallbackResolution {
  const error = typeof params.error === 'string' ? params.error.trim() : '';
  if (error.length > 0) {
    const description =
      typeof params.error_description === 'string' ? params.error_description.trim() : '';
    const cancelled =
      error === 'access_denied' || error === 'cancelled' || error === 'canceled';
    return {
      ok: false,
      clearPending: true,
      notice: cancelled
        ? description
          ? `Podwise connection cancelled: ${description}`
          : 'Podwise connection cancelled.'
        : description
          ? `Podwise connection failed: ${description}`
          : `Podwise connection failed (${error}).`,
    };
  }

  const code = typeof params.code === 'string' ? params.code.trim() : '';
  if (code.length === 0) {
    return {
      ok: false,
      clearPending: false,
      notice: 'Podwise connection failed: missing authorization code.',
    };
  }

  const state = typeof params.state === 'string' ? params.state.trim() : '';
  const expired = pending != null && now - pending.createdAt > PKCE_TTL_MS;
  if (pending == null || expired || state.length === 0 || pending.state !== state) {
    return {
      ok: false,
      clearPending: expired,
      notice: 'Podwise connection expired. Please try connecting again.',
    };
  }

  return {
    ok: true,
    code,
    verifier: pending.verifier,
  };
}

export function formatConnectedNotice(vaultName: string | null | undefined): string {
  const trimmed = typeof vaultName === 'string' ? vaultName.trim() : '';
  return trimmed.length > 0
    ? `Podwise connected successfully (${trimmed}).`
    : 'Podwise connected successfully.';
}
