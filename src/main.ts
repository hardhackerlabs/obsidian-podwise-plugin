import { Notice, Plugin, type ObsidianProtocolData } from 'obsidian';
import { PodwiseApiClient, PodwiseApiError } from './api';
import {
  CONNECT_ERROR_NOTICE_DURATION_MS,
  CONNECT_SUCCESS_NOTICE_DURATION_MS,
  formatConnectedNotice,
  resolveAuthCallbackParams,
} from './auth-callback';
import { normalizeSyncIntervalMinutes } from './paths';
import { createPkcePair, generateRandomToken } from './pkce';
import { PodwiseSettingTab } from './settings';
import { runPodwiseSync } from './sync';
import { DEFAULT_SETTINGS, type PendingPkceSession, type PodwisePluginSettings } from './types';

export default class PodwisePlugin extends Plugin {
  settings: PodwisePluginSettings = { ...DEFAULT_SETTINGS };
  private api!: PodwiseApiClient;
  private syncing = false;
  private intervalId: number | null = null;
  private pendingPkce: PendingPkceSession | null = null;
  private settingTab: PodwiseSettingTab | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.api = new PodwiseApiClient(
      () => this.settings.apiBaseUrl,
      () => this.settings.token,
    );

    this.settingTab = new PodwiseSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);

    this.addRibbonIcon('podcast', 'Sync Podwise exports', () => {
      void this.syncNow({ notifyIfEmpty: true });
    });

    this.addCommand({
      id: 'sync-now',
      name: 'Sync now',
      callback: () => {
        void this.syncNow({ notifyIfEmpty: true });
      },
    });

    this.addCommand({
      id: 'connect-account',
      name: 'Connect account',
      callback: () => {
        void this.startBrowserConnect();
      },
    });

    this.registerObsidianProtocolHandler('podwise-auth', (params) => {
      void this.handleAuthCallback(params);
    });

    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        let changed = false;
        for (const [key, trackedPath] of Object.entries(this.settings.syncedPaths)) {
          if (trackedPath === oldPath) {
            this.settings.syncedPaths[key] = file.path;
            changed = true;
          }
        }
        if (changed) {
          void this.saveSettings();
        }
      }),
    );

    this.registerEvent(
      this.app.vault.on('delete', (file) => {
        let changed = false;
        for (const [key, trackedPath] of Object.entries(this.settings.syncedPaths)) {
          if (trackedPath === file.path) {
            delete this.settings.syncedPaths[key];
            changed = true;
          }
        }
        if (changed) {
          void this.saveSettings();
        }
      }),
    );

    this.resetAutoSyncTimer();

    if (this.isConnected() && this.settings.syncOnStartup) {
      // 等元数据缓存初始化完成后再同步，确保 podwise_id 去重准确命中已有笔记。
      this.app.workspace.onLayoutReady(() => {
        window.setTimeout(() => {
          void this.syncNow({ notifyIfEmpty: false });
        }, 3000);
      });
    }
  }

  onunload(): void {
    this.clearAutoSyncTimer();
  }

  isConnected(): boolean {
    return this.settings.token.trim().length > 0;
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<PodwisePluginSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
      syncedPaths:
        loaded?.syncedPaths != null && typeof loaded.syncedPaths === 'object' && !Array.isArray(loaded.syncedPaths)
          ? { ...loaded.syncedPaths }
          : {},
    };
    const normalizedInterval = normalizeSyncIntervalMinutes(this.settings.syncIntervalMinutes);
    let dirty = false;
    if (this.settings.syncIntervalMinutes !== normalizedInterval) {
      this.settings.syncIntervalMinutes = normalizedInterval;
      dirty = true;
    }
    if (!this.settings.vaultId) {
      this.settings.vaultId = generateRandomToken(16);
      dirty = true;
    }
    if (dirty) {
      await this.saveSettings();
    }
  }

  private refreshSettingTab(): void {
    try {
      if (typeof this.settingTab?.update === 'function') {
        this.settingTab.update();
      }
    } catch {
      // Never block pairing completion or notices if the settings tab cannot refresh.
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  clearAutoSyncTimer(): void {
    if (this.intervalId != null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  resetAutoSyncTimer(): void {
    this.clearAutoSyncTimer();
    const minutes = normalizeSyncIntervalMinutes(this.settings.syncIntervalMinutes);
    if (!this.isConnected() || minutes <= 0) return;
    this.intervalId = this.registerInterval(
      window.setInterval(() => {
        void this.syncNow({ notifyIfEmpty: false });
      }, minutes * 60 * 1000),
    );
  }

  async startBrowserConnect(): Promise<void> {
    const { state, verifier, challenge } = await createPkcePair();
    this.pendingPkce = { state, verifier, createdAt: Date.now() };
    const webBase = this.settings.webBaseUrl.trim().replace(/\/+$/g, '');
    const url = new URL(`${webBase}/connections/obsidian/connect`);
    url.searchParams.set('challenge', challenge);
    url.searchParams.set('state', state);
    url.searchParams.set('vault', this.app.vault.getName());
    window.open(url.toString(), '_blank');
  }

  private async handleAuthCallback(params: ObsidianProtocolData): Promise<void> {
    const resolved = resolveAuthCallbackParams(params, this.pendingPkce);
    if (!resolved.ok) {
      if (resolved.clearPending) {
        this.pendingPkce = null;
      }
      new Notice(resolved.notice, CONNECT_ERROR_NOTICE_DURATION_MS);
      return;
    }
    this.pendingPkce = null;
    await this.completePairingCode(resolved.code, resolved.verifier);
  }

  async completePairingCode(code: string, verifier: string | null): Promise<boolean> {
    const connectingNotice = new Notice('Connecting to Podwise...', 0);
    let noticeDismissed = false;
    const dismissConnectingNotice = () => {
      if (noticeDismissed) return;
      noticeDismissed = true;
      connectingNotice.hide();
    };

    try {
      const exchanged = await this.api.exchangeAuthorizationCode({
        code: code.trim(),
        verifier,
        vaultId: this.settings.vaultId,
        vaultName: this.app.vault.getName(),
        pluginVersion: this.manifest.version,
      });
      this.settings.token = exchanged.token;
      this.settings.connectedVaultName = exchanged.vaultName || this.app.vault.getName();
      await this.saveSettings();
      this.resetAutoSyncTimer();
      this.refreshSettingTab();
      dismissConnectingNotice();
      new Notice(
        formatConnectedNotice(this.settings.connectedVaultName || this.app.vault.getName()),
        CONNECT_SUCCESS_NOTICE_DURATION_MS,
      );
      await this.syncNow({ notifyIfEmpty: false });
      return true;
    } catch (error) {
      dismissConnectingNotice();
      const message = error instanceof Error ? error.message : 'Unable to connect to Podwise.';
      new Notice(`Podwise connection failed: ${message}`, CONNECT_ERROR_NOTICE_DURATION_MS);
      return false;
    } finally {
      dismissConnectingNotice();
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.isConnected()) {
        await this.api.disconnect();
      }
    } catch {
      // 远端可能已被用户从 Podwise 端断开，继续清理本地凭据。
    }
    this.settings.token = '';
    this.settings.connectedVaultName = null;
    await this.saveSettings();
    this.clearAutoSyncTimer();
    this.refreshSettingTab();
    new Notice('Disconnected from Podwise.');
  }

  async syncNow(options: { notifyIfEmpty: boolean }): Promise<void> {
    if (!this.isConnected()) {
      if (options.notifyIfEmpty) {
        new Notice('Connect your Podwise account in plugin settings first.');
      }
      return;
    }
    if (this.syncing) return;
    this.syncing = true;
    try {
      const result = await runPodwiseSync(this.app, this.api, this.settings);
      this.settings.lastSyncedAt = new Date().toISOString();
      await this.saveSettings();
      this.refreshSettingTab();
      if (result.syncedCount > 0) {
        const noun = result.syncedCount === 1 ? 'note' : 'notes';
        new Notice(`Podwise synced ${result.syncedCount} ${noun}.`);
      } else if (options.notifyIfEmpty) {
        new Notice('Podwise is up to date.');
      }
    } catch (error) {
      if (error instanceof PodwiseApiError && error.status === 401) {
        this.settings.token = '';
        await this.saveSettings();
        this.clearAutoSyncTimer();
        this.refreshSettingTab();
        new Notice('Podwise connection expired or disconnected. Reconnect in settings.');
      } else if (error instanceof PodwiseApiError && error.status === 403) {
        if (options.notifyIfEmpty) {
          new Notice('Podwise sync requires an active paid plan.');
        }
      } else if (options.notifyIfEmpty) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        new Notice(`Podwise sync failed: ${message}`);
      }
    } finally {
      this.syncing = false;
    }
  }
}
