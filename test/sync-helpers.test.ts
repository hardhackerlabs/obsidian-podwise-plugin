import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendUniqueSuffix,
  hasMatchingPodwiseFrontmatter,
  normalizeFolderPath,
  normalizeSyncIntervalMinutes,
  resolveNotePath,
  sanitizeSegment,
} from '../src/paths.ts';
import { createPkceChallenge, createPkcePair } from '../src/pkce.ts';

test('normalizeFolderPath strips leading, trailing, and dot segments', () => {
  assert.equal(normalizeFolderPath('/Podwise//Episodes/../Notes/', 'Podwise'), 'Podwise/Episodes/Notes');
  assert.equal(normalizeFolderPath('   ', 'Podwise'), 'Podwise');
});

test('sanitizeSegment strips invalid filename and Obsidian link characters', () => {
  assert.equal(sanitizeSegment('Episode #1: [A/B] *test*?', 'fallback'), 'Episode 1 A B test');
  assert.equal(sanitizeSegment('***', 'fallback'), 'fallback');
});

test('resolveNotePath routes episodes and clips with optional podcast subfolder', () => {
  const episodePath = resolveNotePath(
    {
      itemType: 'episode',
      itemId: 'ep-1',
      podcastTitle: 'Lex Fridman: Podcast',
      suggestedFilename: 'AI & Future',
    },
    { episodesFolder: 'Podwise', clipsFolder: 'Podwise/Clips', organizeByPodcast: true },
  );
  assert.deepEqual(episodePath, {
    folder: 'Podwise/Lex Fridman Podcast',
    filePath: 'Podwise/Lex Fridman Podcast/AI & Future.md',
  });

  const flatClipPath = resolveNotePath(
    {
      itemType: 'clip',
      itemId: '42',
      podcastTitle: 'Show',
      suggestedFilename: 'Great Quote',
    },
    { episodesFolder: 'Podwise', clipsFolder: 'Inbox/Clips', organizeByPodcast: false },
  );
  assert.deepEqual(flatClipPath, {
    folder: 'Inbox/Clips',
    filePath: 'Inbox/Clips/Great Quote.md',
  });
});

test('appendUniqueSuffix finds first unused numbered filename', () => {
  const existing = new Set(['Podwise/Note.md', 'Podwise/Note (2).md']);
  assert.equal(appendUniqueSuffix('Podwise/Note.md', (p) => existing.has(p)), 'Podwise/Note (3).md');
  assert.equal(appendUniqueSuffix('Podwise/Fresh.md', (p) => existing.has(p)), 'Podwise/Fresh.md');
});

test('createPkcePair produces valid S256 verifier and challenge', async () => {
  const pair = await createPkcePair();
  assert.ok(pair.verifier.length >= 32);
  assert.equal(await createPkceChallenge(pair.verifier), pair.challenge);
});

test('normalizeSyncIntervalMinutes enforces presets and 5-minute minimum', () => {
  assert.equal(normalizeSyncIntervalMinutes(0), 0);
  assert.equal(normalizeSyncIntervalMinutes(-5), 0);
  assert.equal(normalizeSyncIntervalMinutes('abc'), 0);
  assert.equal(normalizeSyncIntervalMinutes(1), 5);
  assert.equal(normalizeSyncIntervalMinutes(1.5), 5);
  assert.equal(normalizeSyncIntervalMinutes(5), 5);
  assert.equal(normalizeSyncIntervalMinutes(12), 15);
  assert.equal(normalizeSyncIntervalMinutes(30), 30);
  assert.equal(normalizeSyncIntervalMinutes(60), 60);
  assert.equal(normalizeSyncIntervalMinutes(360), 360);
  assert.equal(normalizeSyncIntervalMinutes(999), 360);
});

test('hasMatchingPodwiseFrontmatter distinguishes owned notes from collisions', () => {
  const owned = '---\npodwise_id: "ep-1:document"\npodwise_type: "document"\n---\n# Summary\n';
  const differentEpisode = '---\npodwise_id: "ep-2:document"\npodwise_type: "document"\n---\n# Summary\n';
  const manualNote = '# My personal note\nNo frontmatter here.';

  assert.equal(hasMatchingPodwiseFrontmatter(owned, 'ep-1:document', 'document'), true);
  assert.equal(hasMatchingPodwiseFrontmatter(owned, 'ep-1:document', 'mindmap'), false);
  assert.equal(hasMatchingPodwiseFrontmatter(differentEpisode, 'ep-1:document', 'document'), false);
  assert.equal(hasMatchingPodwiseFrontmatter(manualNote, 'ep-1:document', 'document'), false);
});
