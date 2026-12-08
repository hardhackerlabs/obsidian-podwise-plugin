import { App, Notice, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import type PodwisePlugin from './main';
import { normalizeFolderPath, normalizeSyncIntervalMinutes } from './paths';
import type { ConflictPolicy } from './types';

export class PodwiseSettingTab extends PluginSettingTab {
  private manualCode = '';

  constructor(
    app: App,
    private plugin: PodwisePlugin,
  ) {
    super(app, plugin);
  }

  override getControlValue(key: string): unknown {
    switch (key) {
      case 'episodesFolder':
        return this.plugin.settings.episodesFolder;
      case 'clipsFolder':
        return this.plugin.settings.clipsFolder;
      case 'organizeByPodcast':
        return this.plugin.settings.organizeByPodcast;
      case 'conflictPolicy':
        return this.plugin.settings.conflictPolicy;
      case 'syncOnStartup':
        return this.plugin.settings.syncOnStartup;
      case 'syncIntervalMinutes':
        return String(normalizeSyncIntervalMinutes(this.plugin.settings.syncIntervalMinutes));
      default:
        return undefined;
    }
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    switch (key) {
      case 'episodesFolder':
        this.plugin.settings.episodesFolder = normalizeFolderPath(String(value ?? ''), 'Podwise');
        await this.plugin.saveSettings();
        return;
      case 'clipsFolder':
        this.plugin.settings.clipsFolder = normalizeFolderPath(String(value ?? ''), 'Podwise/Clips');
        await this.plugin.saveSettings();
        return;
      case 'organizeByPodcast':
        this.plugin.settings.organizeByPodcast = Boolean(value);
        await this.plugin.saveSettings();
        return;
      case 'conflictPolicy':
        this.plugin.settings.conflictPolicy = value === 'keep-both' ? 'keep-both' : ('update' satisfies ConflictPolicy);
        await this.plugin.saveSettings();
        return;
      case 'syncOnStartup':
        this.plugin.settings.syncOnStartup = Boolean(value);
        await this.plugin.saveSettings();
        return;
      case 'syncIntervalMinutes':
        this.plugin.settings.syncIntervalMinutes = normalizeSyncIntervalMinutes(value);
        await this.plugin.saveSettings();
        this.plugin.resetAutoSyncTimer();
        return;
      default:
        return;
    }
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const connected = this.plugin.isConnected();
    const vaultLabel = this.plugin.settings.connectedVaultName || this.app.vault.getName();
    const syncedLabel =
      this.plugin.settings.lastSyncedAt != null
        ? `Last synced: ${new Date(this.plugin.settings.lastSyncedAt).toLocaleString()}`
        : 'Not synced yet';

    return [
      {
        type: 'group',
        id: 'account',
        heading: 'Account',
        items: connected
          ? [
              {
                id: 'connected-account',
                name: 'Connected to Podwise',
                desc: `Vault: ${vaultLabel} · ${syncedLabel}`,
                render: (setting) => {
                  setting
                    .addButton((button) =>
                      button
                        .setButtonText('Sync now')
                        .setCta()
                        .onClick(async () => {
                          button.setDisabled(true);
                          button.setButtonText('Syncing...');
                          try {
                            await this.plugin.syncNow({ notifyIfEmpty: true });
                          } finally {
                            this.update();
                          }
                        }),
                    )
                    .addButton((button) =>
                      button
                        .setButtonText('Disconnect')
                        .setDestructive()
                        .onClick(async () => {
                          button.setDisabled(true);
                          await this.plugin.disconnect();
                          this.update();
                        }),
                    );
                },
              },
            ]
          : [
              {
                id: 'connect-browser',
                name: 'Connect Podwise',
                desc: 'Sign in with your Podwise account to enable 1-tap export, Process & Export, and Clip auto-sync.',
                render: (setting) => {
                  setting.addButton((button) =>
                    button
                      .setButtonText('Connect in browser')
                      .setCta()
                      .onClick(async () => {
                        await this.plugin.startBrowserConnect();
                      }),
                  );
                },
              },
              {
                id: 'manual-pairing',
                name: 'Or paste pairing code',
                desc: 'Generate a pairing code in Podwise (Settings → Connections → Obsidian) and paste it here.',
                render: (setting) => {
                  setting
                    .addText((text) =>
                      text
                        .setPlaceholder('obs_...')
                        .setValue(this.manualCode)
                        .onChange((value) => {
                          this.manualCode = value.trim();
                        }),
                    )
                    .addButton((button) =>
                      button.setButtonText('Pair').onClick(async () => {
                        if (!this.manualCode) {
                          new Notice('Paste a pairing code from Podwise first.');
                          return;
                        }
                        button.setDisabled(true);
                        try {
                          const connected = await this.plugin.completePairingCode(this.manualCode, null);
                          if (connected) {
                            this.manualCode = '';
                            this.update();
                          }
                        } finally {
                          button.setDisabled(false);
                        }
                      }),
                    );
                },
              },
            ],
      },
      {
        type: 'group',
        id: 'folders-and-files',
        heading: 'Folders and files',
        items: [
          {
            name: 'Episodes folder',
            desc: 'Folder inside your vault where synced episode notes and mindmaps are saved.',
            control: {
              type: 'folder',
              key: 'episodesFolder',
              placeholder: 'Podwise',
              defaultValue: 'Podwise',
            },
          },
          {
            name: 'Clips folder',
            desc: 'Folder inside your vault where synced clips are saved.',
            control: {
              type: 'folder',
              key: 'clipsFolder',
              placeholder: 'Podwise/Clips',
              defaultValue: 'Podwise/Clips',
            },
          },
          {
            name: 'Organize by podcast',
            desc: 'Place notes inside a subfolder named after each podcast.',
            control: {
              type: 'toggle',
              key: 'organizeByPodcast',
              defaultValue: true,
            },
          },
          {
            name: 'When a note already exists',
            desc: 'How to handle re-exported episodes or clips matched by Podwise ID.',
            control: {
              type: 'dropdown',
              key: 'conflictPolicy',
              defaultValue: 'update',
              options: {
                update: 'Update existing note',
                'keep-both': 'Create a separate copy',
              },
            },
          },
        ],
      },
      {
        type: 'group',
        id: 'automatic-sync',
        heading: 'Automatic sync',
        items: [
          {
            name: 'Sync on startup',
            desc: 'Automatically pull queued Podwise exports shortly after Obsidian opens.',
            control: {
              type: 'toggle',
              key: 'syncOnStartup',
              defaultValue: true,
            },
          },
          {
            name: 'Auto-sync interval',
            desc: 'How often to check for new Podwise exports while Obsidian is open.',
            control: {
              type: 'dropdown',
              key: 'syncIntervalMinutes',
              defaultValue: '15',
              options: {
                '0': 'Off',
                '5': 'Every 5 minutes',
                '15': 'Every 15 minutes',
                '30': 'Every 30 minutes',
                '60': 'Every hour',
                '360': 'Every 6 hours',
              },
            },
          },
        ],
      },
    ];
  }
}
