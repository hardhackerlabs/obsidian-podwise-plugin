import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import type PodwisePlugin from './main';
import { normalizeSyncIntervalMinutes } from './paths';
import type { ConflictPolicy } from './types';

export class PodwiseSettingTab extends PluginSettingTab {
  private manualCode = '';

  constructor(
    app: App,
    private plugin: PodwisePlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    const connected = this.plugin.isConnected();

    new Setting(containerEl).setName('Account').setHeading();

    if (connected) {
      const vaultLabel = this.plugin.settings.connectedVaultName || this.app.vault.getName();
      const syncedLabel =
        this.plugin.settings.lastSyncedAt != null
          ? `Last synced: ${new Date(this.plugin.settings.lastSyncedAt).toLocaleString()}`
          : 'Not synced yet';

      new Setting(containerEl)
        .setName('Connected to Podwise')
        .setDesc(`Vault: ${vaultLabel} · ${syncedLabel}`)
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
                this.display();
              }
            }),
        )
        .addButton((button) =>
          button
            .setButtonText('Disconnect')
            .setWarning()
            .onClick(async () => {
              button.setDisabled(true);
              await this.plugin.disconnect();
              this.display();
            }),
        );
    } else {
      new Setting(containerEl)
        .setName('Connect Podwise')
        .setDesc('Sign in with your Podwise account to enable 1-tap export, Process & Export, and Clip auto-sync.')
        .addButton((button) =>
          button
            .setButtonText('Connect in browser')
            .setCta()
            .onClick(async () => {
              await this.plugin.startBrowserConnect();
            }),
        );

      new Setting(containerEl)
        .setName('Or paste pairing code')
        .setDesc('Generate a pairing code in Podwise (Settings → Connections → Obsidian) and paste it here.')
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
              await this.plugin.completePairingCode(this.manualCode, null);
              this.manualCode = '';
              this.display();
            } finally {
              button.setDisabled(false);
            }
          }),
        );
    }

    new Setting(containerEl).setName('Folders and files').setHeading();

    new Setting(containerEl)
      .setName('Episodes folder')
      .setDesc('Folder inside your vault where synced episode notes and mindmaps are saved.')
      .addText((text) =>
        text
          .setPlaceholder('Podwise')
          .setValue(this.plugin.settings.episodesFolder)
          .onChange(async (value) => {
            this.plugin.settings.episodesFolder = value.trim() || 'Podwise';
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName('Clips folder')
      .setDesc('Folder inside your vault where synced clips are saved.')
      .addText((text) =>
        text
          .setPlaceholder('Podwise/Clips')
          .setValue(this.plugin.settings.clipsFolder)
          .onChange(async (value) => {
            this.plugin.settings.clipsFolder = value.trim() || 'Podwise/Clips';
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName('Organize by podcast')
      .setDesc('Place notes inside a subfolder named after each podcast.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.organizeByPodcast).onChange(async (value) => {
          this.plugin.settings.organizeByPodcast = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('When a note already exists')
      .setDesc('How to handle re-exported episodes or clips matched by Podwise ID.')
      .addDropdown((dropdown) =>
        dropdown
          .addOption('update', 'Update existing note')
          .addOption('keep-both', 'Create a separate copy')
          .setValue(this.plugin.settings.conflictPolicy)
          .onChange(async (value) => {
            this.plugin.settings.conflictPolicy = value as ConflictPolicy;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl).setName('Automatic sync').setHeading();

    new Setting(containerEl)
      .setName('Sync on startup')
      .setDesc('Automatically pull queued Podwise exports shortly after Obsidian opens.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.syncOnStartup).onChange(async (value) => {
          this.plugin.settings.syncOnStartup = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Auto-sync interval')
      .setDesc('How often to check for new Podwise exports while Obsidian is open.')
      .addDropdown((dropdown) =>
        dropdown
          .addOption('0', 'Off')
          .addOption('5', 'Every 5 minutes')
          .addOption('15', 'Every 15 minutes')
          .addOption('30', 'Every 30 minutes')
          .addOption('60', 'Every hour')
          .addOption('360', 'Every 6 hours')
          .setValue(String(normalizeSyncIntervalMinutes(this.plugin.settings.syncIntervalMinutes)))
          .onChange(async (value) => {
            this.plugin.settings.syncIntervalMinutes = normalizeSyncIntervalMinutes(value);
            await this.plugin.saveSettings();
            this.plugin.resetAutoSyncTimer();
          }),
      );
  }
}
