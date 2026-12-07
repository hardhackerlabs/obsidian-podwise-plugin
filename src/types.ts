export type ConflictPolicy = 'update' | 'keep-both';

export interface PodwisePluginSettings {
  token: string;
  vaultId: string;
  episodesFolder: string;
  clipsFolder: string;
  organizeByPodcast: boolean;
  conflictPolicy: ConflictPolicy;
  syncOnStartup: boolean;
  syncIntervalMinutes: number;
  apiBaseUrl: string;
  webBaseUrl: string;
  lastSyncedAt: string | null;
  connectedVaultName: string | null;
  syncedPaths: Record<string, string>;
}

export const DEFAULT_SETTINGS: PodwisePluginSettings = {
  token: '',
  vaultId: '',
  episodesFolder: 'Podwise',
  clipsFolder: 'Podwise/Clips',
  organizeByPodcast: true,
  conflictPolicy: 'update',
  syncOnStartup: true,
  syncIntervalMinutes: 15,
  apiBaseUrl: 'https://app.podwise.ai',
  webBaseUrl: 'https://web.podwise.ai',
  lastSyncedAt: null,
  connectedVaultName: null,
  syncedPaths: {},
};

export interface PendingPkceSession {
  state: string;
  verifier: string;
  createdAt: number;
}

export type ObsidianSyncItemType = 'episode' | 'episode_mindmap' | 'clip';

export interface ObsidianSyncPayload {
  syncItemId: number;
  itemType: ObsidianSyncItemType;
  itemId: string;
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  title: string;
  suggestedFilename: string;
  podwiseId: string;
  podwiseType: 'document' | 'mindmap' | 'clip';
  markdown: string;
  createdAt: string;
}

export interface ObsidianPullResponse {
  items: ObsidianSyncPayload[];
  nextCursor: number | null;
  hasMore: boolean;
}

export interface ObsidianStatusResponse {
  connected: boolean;
  vaultName: string | null;
  lastSyncedAt: string | null;
  pendingCount: number;
  planEligible: boolean;
}

export interface ObsidianExchangeResponse {
  token: string;
  vaultName: string | null;
  connectedAt: string;
}
