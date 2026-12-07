# Podwise for Obsidian

Official Obsidian plugin for [Podwise](https://podwise.ai). Automatically sync podcast summaries, outlines, mindmaps, transcripts, and clips directly into your Obsidian vault across desktop and mobile.

## Features

- **Process & Export to Obsidian**: Queue episodes to automatically sync into your vault as soon as Podwise finishes AI processing.
- **1-tap Export**: Send processed episodes (Document or Mindmap) and Clips straight from Podwise iOS, Android, or Web without using the OS share sheet.
- **Clip Auto-Send**: Automatically sync newly created Clips into your vault once ready.
- **Works with any Obsidian sync method**: Uses Obsidian's native Vault API (`app.vault`), so it works seamlessly with Obsidian Sync, iCloud, Git, Dropbox, and local vaults on Desktop, iOS, and Android.
- **Deduplication by `podwise_id`**: Updating or re-exporting an episode updates the existing note even if you moved or renamed it.

## Setup

1. Install and enable the **Podwise** plugin in Obsidian.
2. Open **Settings → Podwise** and click **Connect in browser** (or paste a pairing code generated in Podwise under **Settings → Connections → Obsidian**).
3. Configure your target folders and sync interval.

## Development

```bash
pnpm install
pnpm run dev
pnpm run build
pnpm test
```
