# Podwise for Obsidian

Official plugin for [Podwise](https://podwise.ai). Automatically sync podcast summaries, outlines, mindmaps, transcripts, and clips directly into your vault across desktop and mobile.

## Features

- **Process & Export**: Queue podcast episodes in Podwise to automatically sync into your vault once AI processing finishes.
- **1-tap Export**: Send processed episodes (Document or Mindmap) and Clips straight from Podwise iOS, Android, or Web without using the OS share sheet.
- **Clip Auto-Send**: Automatically sync newly created Clips into your vault once ready.
- **Works with any sync method**: Writes standard Markdown files using the native Vault API (`app.vault`), so it works seamlessly with Obsidian Sync, iCloud, Git, Dropbox, and local vaults on Desktop, iOS, and Android.
- **Deduplication by `podwise_id`**: Updating or re-exporting an episode updates the matching note (even if moved or renamed) without overwriting unrelated notes.

## Requirements

- A paid [Podwise](https://podwise.ai) account is required to pair and sync with this plugin.

## Setup

1. Install and enable the **Podwise** plugin in Obsidian.
2. Open **Settings → Podwise** and click **Connect in browser** (or paste a one-time pairing code generated in Podwise under **Settings → Connections → Obsidian**).
3. Configure your Episodes folder, Clips folder, podcast subfolder preference, and auto-sync interval.

## Network & Privacy Disclosure

This plugin connects to Podwise's servers (`https://app.podwise.ai` and `https://web.podwise.ai`) solely to pair your account and pull queued exports:

- **Account pairing**: Sends a one-time pairing code (with PKCE verification for browser login), a locally generated vault ID, your vault name, and plugin version to receive a scoped sync token stored locally in the plugin's `data.json`.
- **Syncing notes**: Polls `/api/obsidian/sync` for exports you explicitly queued in Podwise (manual exports, Process & Export tasks, or Clip auto-send), writes the Markdown files locally into your vault, and sends back an acknowledgment containing the synced item ID, vault ID/name, and relative target file path.
- **No vault scanning or telemetry**: The plugin never uploads your existing vault notes, analytics, or unrelated vault data to Podwise.

## Development

```bash
pnpm install
pnpm run dev
pnpm run build
pnpm test
```
