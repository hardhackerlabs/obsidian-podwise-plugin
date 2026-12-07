import type { ObsidianSyncPayload, PodwisePluginSettings } from './types';

export function normalizeFolderPath(folder: string, fallback: string): string {
  const cleaned = folder
    .replaceAll('\\', '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    .join('/');
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeSegment(value: string, fallback: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|#^\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

export function getSyncedPathKey(podwiseType: string, podwiseId: string): string {
  return `${podwiseType}:${podwiseId}`;
}

export function resolveNotePath(
  item: Pick<ObsidianSyncPayload, 'itemType' | 'podcastTitle' | 'suggestedFilename' | 'itemId'>,
  settings: Pick<PodwisePluginSettings, 'episodesFolder' | 'clipsFolder' | 'organizeByPodcast'>,
): { folder: string; filePath: string } {
  const baseFolder =
    item.itemType === 'clip'
      ? normalizeFolderPath(settings.clipsFolder, 'Podwise/Clips')
      : normalizeFolderPath(settings.episodesFolder, 'Podwise');
  const podcastSegment = settings.organizeByPodcast
    ? sanitizeSegment(item.podcastTitle, 'Unknown Podcast')
    : null;
  const folder = podcastSegment != null ? `${baseFolder}/${podcastSegment}` : baseFolder;
  const filename = sanitizeSegment(item.suggestedFilename, item.itemId);
  return {
    folder,
    filePath: `${folder}/${filename}.md`,
  };
}

export const SYNC_INTERVAL_OPTIONS = [0, 5, 15, 30, 60, 360] as const;
export type SyncIntervalMinutes = (typeof SYNC_INTERVAL_OPTIONS)[number];

export function normalizeSyncIntervalMinutes(value: unknown): SyncIntervalMinutes {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  const presets = SYNC_INTERVAL_OPTIONS.filter((option) => option > 0);
  let closest = presets[0];
  let bestDiff = Math.abs(numeric - closest);
  for (const preset of presets.slice(1)) {
    const diff = Math.abs(numeric - preset);
    if (diff < bestDiff) {
      closest = preset;
      bestDiff = diff;
    }
  }
  return closest;
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'string') return parsed;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  return trimmed;
}

export function hasMatchingPodwiseFrontmatter(markdown: string, podwiseId: string, podwiseType: string): boolean {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return false;
  const closeIndex = normalized.indexOf('\n---\n', 4);
  const block =
    closeIndex !== -1
      ? normalized.slice(4, closeIndex)
      : normalized.endsWith('\n---')
        ? normalized.slice(4, -4)
        : null;
  if (block == null) return false;

  let foundId: string | null = null;
  let foundType: string | null = null;
  for (const line of block.split('\n')) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    const value = unquoteYamlScalar(line.slice(colon + 1));
    if (key === 'podwise_id') foundId = value;
    else if (key === 'podwise_type') foundType = value;
  }
  return foundId === podwiseId && foundType === podwiseType;
}

export function appendUniqueSuffix(filePath: string, exists: (candidate: string) => boolean): string {
  if (!exists(filePath)) return filePath;
  const stem = filePath.endsWith('.md') ? filePath.slice(0, -3) : filePath;
  for (let index = 2; index <= 999; index++) {
    const candidate = `${stem} (${index}).md`;
    if (!exists(candidate)) return candidate;
  }
  return `${stem} (${Date.now()}).md`;
}
