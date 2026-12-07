import { TFile, type App } from 'obsidian';
import { appendUniqueSuffix, hasMatchingPodwiseFrontmatter, resolveNotePath } from './paths';
import type { PodwiseApiClient } from './api';
import type { ObsidianSyncPayload, PodwisePluginSettings } from './types';

export interface SyncRunResult {
  syncedCount: number;
  updatedCount: number;
  createdCount: number;
}

async function ensureFolderExists(app: App, folderPath: string): Promise<void> {
  const parts = folderPath.split('/').filter((segment) => segment.length > 0);
  let current = '';
  for (const part of parts) {
    current = current.length === 0 ? part : `${current}/${part}`;
    if (app.vault.getAbstractFileByPath(current) == null) {
      await app.vault.createFolder(current);
    }
  }
}

function findExistingNoteByPodwiseId(app: App, podwiseId: string, podwiseType: string): TFile | null {
  for (const file of app.vault.getMarkdownFiles()) {
    const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
    if (
      frontmatter != null &&
      String(frontmatter.podwise_id ?? '') === podwiseId &&
      String(frontmatter.podwise_type ?? '') === podwiseType
    ) {
      return file;
    }
  }
  return null;
}

async function writePayloadToVault(
  app: App,
  item: ObsidianSyncPayload,
  settings: PodwisePluginSettings,
): Promise<{ filePath: string; action: 'created' | 'updated' }> {
  const existing = findExistingNoteByPodwiseId(app, item.podwiseId, item.podwiseType);
  if (existing != null && settings.conflictPolicy === 'update') {
    await app.vault.modify(existing, item.markdown);
    return { filePath: existing.path, action: 'updated' };
  }

  const { folder, filePath } = resolveNotePath(item, settings);
  await ensureFolderExists(app, folder);

  const existingAtPath = app.vault.getAbstractFileByPath(filePath);
  if (existingAtPath instanceof TFile && settings.conflictPolicy === 'update') {
    const cachedFrontmatter = app.metadataCache.getFileCache(existingAtPath)?.frontmatter;
    const matchesCached =
      cachedFrontmatter != null &&
      String(cachedFrontmatter.podwise_id ?? '') === item.podwiseId &&
      String(cachedFrontmatter.podwise_type ?? '') === item.podwiseType;
    // 元数据缓存尚未建好时直接读 frontmatter 确认归属，绝不覆盖同名但不同 podwise_id 或用户手动笔记。
    const matchesFile =
      matchesCached ||
      (cachedFrontmatter == null &&
        hasMatchingPodwiseFrontmatter(await app.vault.read(existingAtPath), item.podwiseId, item.podwiseType));
    if (matchesFile) {
      await app.vault.modify(existingAtPath, item.markdown);
      return { filePath: existingAtPath.path, action: 'updated' };
    }
  }

  const uniquePath = appendUniqueSuffix(
    filePath,
    (candidate) => app.vault.getAbstractFileByPath(candidate) != null,
  );
  await app.vault.create(uniquePath, item.markdown);
  return { filePath: uniquePath, action: 'created' };
}

export async function runPodwiseSync(
  app: App,
  api: PodwiseApiClient,
  settings: PodwisePluginSettings,
): Promise<SyncRunResult> {
  let cursor: number | undefined;
  let syncedCount = 0;
  let createdCount = 0;
  let updatedCount = 0;
  const vaultName = app.vault.getName();

  // 分页拉取并逐批 ACK，防止单次同步中断导致整批重来。
  for (let page = 0; page < 25; page++) {
    const batch = await api.pullSyncItems(cursor, 20);
    if (batch.items.length > 0) {
      const ackItems: Array<{ syncItemId: number; vaultId: string; vaultName: string; filePath: string }> = [];
      for (const item of batch.items) {
        const result = await writePayloadToVault(app, item, settings);
        if (result.action === 'created') createdCount++;
        else updatedCount++;
        syncedCount++;
        ackItems.push({
          syncItemId: item.syncItemId,
          vaultId: settings.vaultId,
          vaultName,
          filePath: result.filePath,
        });
      }
      await api.ackSyncItems(ackItems);
    }

    if (!batch.hasMore || batch.nextCursor == null) {
      break;
    }
    cursor = batch.nextCursor;
  }

  return { syncedCount, createdCount, updatedCount };
}
