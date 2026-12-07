import { TFile, TFolder, type App } from 'obsidian';
import {
  appendUniqueSuffix,
  getSyncedPathKey,
  hasMatchingPodwiseFrontmatter,
  normalizeFolderPath,
  resolveNotePath,
} from './paths';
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

async function fileMatchesPodwiseItem(
  app: App,
  file: TFile,
  podwiseId: string,
  podwiseType: string,
): Promise<boolean> {
  const cachedFrontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
  if (cachedFrontmatter != null) {
    return (
      String(cachedFrontmatter.podwise_id ?? '') === podwiseId &&
      String(cachedFrontmatter.podwise_type ?? '') === podwiseType
    );
  }
  return hasMatchingPodwiseFrontmatter(await app.vault.read(file), podwiseId, podwiseType);
}

async function findExistingNoteInFolder(
  app: App,
  folderPath: string,
  podwiseId: string,
  podwiseType: string,
): Promise<TFile | null> {
  const root = app.vault.getAbstractFileByPath(folderPath);
  if (!(root instanceof TFolder)) return null;

  const stack: TFolder[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current == null) continue;
    for (const child of current.children) {
      if (child instanceof TFolder) {
        stack.push(child);
      } else if (child instanceof TFile && child.extension === 'md') {
        if (await fileMatchesPodwiseItem(app, child, podwiseId, podwiseType)) {
          return child;
        }
      }
    }
  }
  return null;
}

async function findExistingNote(
  app: App,
  item: ObsidianSyncPayload,
  settings: PodwisePluginSettings,
): Promise<TFile | null> {
  const pathKey = getSyncedPathKey(item.podwiseType, item.podwiseId);
  const trackedPath = settings.syncedPaths[pathKey];
  if (trackedPath) {
    const trackedFile = app.vault.getAbstractFileByPath(trackedPath);
    if (trackedFile instanceof TFile && (await fileMatchesPodwiseItem(app, trackedFile, item.podwiseId, item.podwiseType))) {
      return trackedFile;
    }
  }

  // 只在插件配置的目标目录内查找，避免枚举整个 vault。
  const baseFolder =
    item.itemType === 'clip'
      ? normalizeFolderPath(settings.clipsFolder, 'Podwise/Clips')
      : normalizeFolderPath(settings.episodesFolder, 'Podwise');
  return findExistingNoteInFolder(app, baseFolder, item.podwiseId, item.podwiseType);
}

async function writePayloadToVault(
  app: App,
  item: ObsidianSyncPayload,
  settings: PodwisePluginSettings,
): Promise<{ filePath: string; action: 'created' | 'updated' }> {
  const pathKey = getSyncedPathKey(item.podwiseType, item.podwiseId);

  if (settings.conflictPolicy === 'update') {
    const existing = await findExistingNote(app, item, settings);
    if (existing != null) {
      await app.vault.modify(existing, item.markdown);
      settings.syncedPaths[pathKey] = existing.path;
      return { filePath: existing.path, action: 'updated' };
    }
  }

  const { folder, filePath } = resolveNotePath(item, settings);
  await ensureFolderExists(app, folder);

  const existingAtPath = app.vault.getAbstractFileByPath(filePath);
  if (
    existingAtPath instanceof TFile &&
    settings.conflictPolicy === 'update' &&
    (await fileMatchesPodwiseItem(app, existingAtPath, item.podwiseId, item.podwiseType))
  ) {
    await app.vault.modify(existingAtPath, item.markdown);
    settings.syncedPaths[pathKey] = existingAtPath.path;
    return { filePath: existingAtPath.path, action: 'updated' };
  }

  const uniquePath = appendUniqueSuffix(
    filePath,
    (candidate) => app.vault.getAbstractFileByPath(candidate) != null,
  );
  await app.vault.create(uniquePath, item.markdown);
  settings.syncedPaths[pathKey] = uniquePath;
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
