import { Platform, requestUrl } from 'obsidian';
import type {
  ObsidianExchangeResponse,
  ObsidianPullResponse,
  ObsidianStatusResponse,
} from './types';

export class PodwiseApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PodwiseApiError';
  }
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/g, '');
}

export function getPlatformName(): string {
  if (Platform.isIosApp) return 'ios';
  if (Platform.isAndroidApp) return 'android';
  if (Platform.isMacOS) return 'macos';
  if (Platform.isWin) return 'windows';
  if (Platform.isLinux) return 'linux';
  return Platform.isMobile ? 'mobile' : 'desktop';
}

export class PodwiseApiClient {
  constructor(
    private getApiBaseUrl: () => string,
    private getToken: () => string,
  ) {}

  private async requestJson<T>(
    method: 'GET' | 'POST',
    path: string,
    options?: { body?: unknown; auth?: boolean },
  ): Promise<T> {
    const baseUrl = normalizeBaseUrl(this.getApiBaseUrl());
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options?.auth !== false) {
      const token = this.getToken().trim();
      if (!token) {
        throw new PodwiseApiError(401, 'unauthorized', 'Podwise is not connected.');
      }
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await requestUrl({
      url: `${baseUrl}${path}`,
      method,
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      throw: false,
    });

    if (response.status === 204) {
      return undefined as T;
    }

    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = response.json as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    if (response.status >= 400) {
      const code = typeof parsed?.error === 'string' ? parsed.error : `http-${response.status}`;
      const message =
        typeof parsed?.message === 'string'
          ? parsed.message
          : response.text || `Request failed with status ${response.status}`;
      throw new PodwiseApiError(response.status, code, message);
    }

    return parsed as T;
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    verifier?: string | null;
    vaultId: string;
    vaultName: string;
    pluginVersion: string;
  }): Promise<ObsidianExchangeResponse> {
    return this.requestJson<ObsidianExchangeResponse>('POST', '/api/obsidian/auth/exchange', {
      auth: false,
      body: {
        code: params.code,
        verifier: params.verifier ?? null,
        vaultId: params.vaultId,
        vaultName: params.vaultName,
        platform: getPlatformName(),
        pluginVersion: params.pluginVersion,
      },
    });
  }

  async getStatus(): Promise<ObsidianStatusResponse> {
    return this.requestJson<ObsidianStatusResponse>('GET', '/api/obsidian/auth/status');
  }

  async disconnect(): Promise<void> {
    await this.requestJson<void>('POST', '/api/obsidian/auth/disconnect');
  }

  async pullSyncItems(cursor?: number, limit = 20): Promise<ObsidianPullResponse> {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor != null && cursor > 0) {
      query.set('cursor', String(cursor));
    }
    return this.requestJson<ObsidianPullResponse>('GET', `/api/obsidian/sync?${query.toString()}`);
  }

  async ackSyncItems(
    items: Array<{
      syncItemId: number;
      vaultId: string;
      vaultName: string;
      filePath: string;
    }>,
  ): Promise<{ ackedCount: number }> {
    return this.requestJson<{ ackedCount: number }>('POST', '/api/obsidian/sync/ack', {
      body: { items },
    });
  }
}
