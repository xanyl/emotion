import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildThumbnailHook,
  extractShort,
  generateThumbnail,
  generateYoutubeMetadata,
  selectShortBeats,
  sliceCaptionsAndVisemes,
} from '../src/index.mjs';

function readPngDimensions(buf) {
  // PNG signature (8 bytes) + IHDR length (4) + "IHDR" (4) + width (4 BE) + height (4 BE)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('thumbnail.mjs generates 1280x720 high-CTR PNG with CharacterRig2D & hook text', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-yt-thumb-'));
  try {
    const outPath = path.join(tmpDir, 'thumbnail.png');
    const manifest = {
      title: 'Why Rockets Use Stages',
      character: 'nova',
      emotion: 'excited',
      seriesName: 'Orbital Lab',
      episodeNumber: 3,
      scenes: [
        {id: 'hook', title: 'Dead Weight Problem', emotion: 'surprised', speaker: 'nova'},
        {id: 'stat', archetype: 'callout_stat', statValue: '90%', statLabel: 'FUEL MASS'},
      ],
    };

    const res = await generateThumbnail({manifest, outPath});
    assert.equal(res.ok, true);
    assert.equal(res.width, 1280);
    assert.equal(res.height, 720);
    assert.ok(fs.existsSync(outPath));

    const buf = await fsp.readFile(outPath);
    const dims = readPngDimensions(buf);
    assert.equal(dims.width, 1280);
    assert.equal(dims.height, 720);
    assert.ok(buf.length > 20_000, 'Thumbnail PNG should contain rich visual content');
    assert.equal(res.episodeLabel, 'EP 03 · ORBITAL LAB');
    assert.equal(res.version, 3);
    assert.equal(res.formatPill, '8S · 2 BEATS');
    assert.ok(res.hookText.split(/\s+/).length <= 4);
    assert.equal(buildThumbnailHook('How the James Webb Telescope Sees Back in Time'), 'JAMES WEBB TELESCOPE SEES');

    // Explicit formatPill & showFormatPill:false
    const customPillRes = await generateThumbnail({
      manifest,
      formatPill: '45s Deep Dive',
      outPath: path.join(tmpDir, 'thumbnail-custom-pill.png'),
    });
    assert.equal(customPillRes.formatPill, '45S DEEP DIVE');

    const noPillRes = await generateThumbnail({
      manifest,
      showFormatPill: false,
      outPath: path.join(tmpDir, 'thumbnail-no-pill.png'),
    });
    assert.equal(noPillRes.formatPill, '');

    // Badge text must trim on word boundary without trailing stop words or mid-word truncation
    const longBadgeRes = await generateThumbnail({
      manifest: {
        ...manifest,
        emotion: 'curious',
        scenes: [
          {id: 'hook', title: 'Why Rockets Use Stages', emotion: 'curious'},
          {id: 'stat', archetype: 'callout_stat', statValue: '90%', statLabel: 'Liftoff mass that is propellant'},
        ],
      },
      outPath: path.join(tmpDir, 'thumbnail-long-badge.png'),
    });
    assert.equal(longBadgeRes.badgeText, '90% LIFTOFF MASS');
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('metadata.mjs writes youtube-metadata.json and youtube-metadata.md with A/B/C titles & 00:00 chapters', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-yt-meta-'));
  try {
    const manifest = {
      title: 'Why Rockets Use Stages',
      subtitle: 'The Tsiolkovsky rocket equation in 30 seconds.',
      seriesName: 'Orbital Lab',
      episodeNumber: 3,
      scenes: [
        {id: 'hook', title: 'The Tank Trap', start: 0, end: 4, duration: 4},
        {id: 'math', title: 'The Rocket Equation', start: 4, end: 11, duration: 7},
        {id: 'climax', title: 'Staging Payoff', archetype: 'callout_stat', statValue: '4x', statLabel: 'Delta-V', start: 11, end: 16, duration: 5},
      ],
    };
    const res = await generateYoutubeMetadata({
      manifest,
      series: {seriesName: 'Orbital Lab', episodeNumber: 3, youtubePlaylistUrl: 'https://youtube.com/playlist?list=PL123'},
      outDir: tmpDir,
    });

    assert.equal(res.ok, true);
    assert.ok(fs.existsSync(res.jsonPath));
    assert.ok(fs.existsSync(res.mdPath));

    const parsed = JSON.parse(await fsp.readFile(res.jsonPath, 'utf8'));
    assert.equal(parsed.titles.length, 3);
    assert.deepEqual(parsed.titles.map((t) => t.variant), ['A', 'B', 'C']);
    assert.equal(parsed.chapters[0].time, '00:00');
    assert.equal(parsed.chapters.length, 3);
    assert.ok(parsed.tags.length >= 5);
    assert.ok(parsed.hashtags.length >= 1 && parsed.hashtags.length <= 15);
    assert.ok(parsed.pinnedComment.includes('?'), 'pinnedComment should contain a question CTA');
    assert.ok(parsed.pinnedComment.includes('Orbital Lab'), 'pinnedComment should include series hook');
    assert.ok(parsed.pinnedComment.includes('https://youtube.com/playlist?list=PL123'), 'pinnedComment should include playlist hook');
    assert.ok(parsed.shortsPitch?.pitch?.includes('#Shorts'));
    assert.ok(parsed.description.includes('00:00'));
    assert.ok(parsed.seriesLink.includes('Orbital Lab'));

    const md = await fsp.readFile(res.mdPath, 'utf8');
    assert.ok(md.includes('## A/B/C Title Options'));
    assert.ok(md.includes('## Pinned Comment CTA'));
    assert.ok(md.includes('## Shorts Pitch'));

    // Strict deduplication across reruns: feeding generated metadata back must be idempotent
    const rerunRes = await generateYoutubeMetadata({
      manifest: {
        ...manifest,
        youtube: {
          description: parsed.description,
          pinnedComment: parsed.pinnedComment,
          tags: [...parsed.tags, '#Rockets', 'ROCKETS'],
        },
      },
      series: {seriesName: 'Orbital Lab', episodeNumber: 3, youtubePlaylistUrl: 'https://youtube.com/playlist?list=PL123'},
      outDir: path.join(tmpDir, 'rerun'),
    });
    assert.equal((rerunRes.metadata.description.match(/Chapters:/gi) || []).length, 1);
    assert.equal((rerunRes.metadata.description.match(/Key beats in this episode:/gi) || []).length, 1);
    assert.equal((rerunRes.metadata.description.match(/Series:/gi) || []).length, 1);
    assert.equal(
      (rerunRes.metadata.pinnedComment.match(/youtube\.com\/playlist\?list=PL123/gi) || []).length,
      1,
      'playlist URL must not duplicate on rerun',
    );
    assert.equal(rerunRes.metadata.description, parsed.description);

    // Hashtag hygiene: cap <= 15 unique hashtags even with >20 input hashtags & duplicates
    const manyHashtags = Array.from({length: 22}, (_, i) => `#Topic${i + 1}`).concat(['#topic1', '#TOPIC2']);
    const capRes = await generateYoutubeMetadata({
      manifest: {
        ...manifest,
        youtube: {
          description: `Deep dive.\n\n${manyHashtags.join(' ')}`,
          hashtags: manyHashtags,
        },
      },
      outDir: path.join(tmpDir, 'cap'),
    });
    const descHashtags = capRes.metadata.description.match(/#[A-Za-z0-9_]+/g) || [];
    assert.ok(descHashtags.length <= 15, `Expected <= 15 hashtags in description, got ${descHashtags.length}`);
    assert.ok(capRes.metadata.hashtags.length <= 15);
    assert.equal(new Set(descHashtags.map((h) => h.toLowerCase())).size, descHashtags.length);
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('shorts_extractor.mjs slices captions/words, masters audio, and renders native 9:16 (1080x1920) MP4', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-yt-short-'));
  try {
    // Create a 3.6s deterministic mono WAV via ffmpeg lavfi
    const wavPath = path.join(tmpDir, 'mix.wav');
    const ff = spawnSync(
      'ffmpeg',
      ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3.6', '-ar', '44100', '-ac', '1', wavPath],
      {encoding: 'utf8'},
    );
    assert.equal(ff.status, 0, ff.stderr);

    const manifest = {
      title: 'Why Rockets Use Stages',
      engine: 'drawn',
      fps: 15,
      character: 'nova',
      speaker: 'nova',
      scenes: [
        {id: 'hook', title: 'Hook Beat', text: 'Drop the dead weight.', emotion: 'excited', start: 0, end: 1.2},
        {id: 'mid', title: 'Middle Beat', text: 'Middle filler scene.', emotion: 'neutral', start: 1.2, end: 2.4},
        {id: 'climax', title: 'Climax Stat', text: 'Ninety percent is fuel!', archetype: 'callout_stat', statValue: '90%', emotion: 'surprised', start: 2.4, end: 3.6},
      ],
    };

    const captions = {
      duration: 3.6,
      fps: 15,
      cues: [
        {
          start: 0.0,
          end: 1.2,
          text: 'Drop the dead weight.',
          emotion: 'excited',
          words: [
            {word: 'Drop', start: 0.0, end: 0.3},
            {word: 'the', start: 0.3, end: 0.5},
            {word: 'dead', start: 0.5, end: 0.8},
            {word: 'weight.', start: 0.8, end: 1.2},
          ],
        },
        {start: 1.2, end: 2.4, text: 'Middle filler scene.', emotion: 'neutral'},
        {
          start: 2.4,
          end: 3.6,
          text: 'Ninety percent is fuel!',
          emotion: 'surprised',
          words: [
            {word: 'Ninety', start: 2.4, end: 2.7},
            {word: 'percent', start: 2.7, end: 3.0},
            {word: 'is', start: 3.0, end: 3.2},
            {word: 'fuel!', start: 3.2, end: 3.6},
          ],
        },
      ],
    };

    const beatSel = selectShortBeats(manifest, captions);
    assert.equal(beatSel.segments.length, 2);
    assert.equal(beatSel.segments[0].scene.id, 'hook');
    assert.equal(beatSel.segments[1].scene.id, 'climax');

    const sliced = sliceCaptionsAndVisemes({segments: beatSel.segments, captions, fps: 15});
    assert.equal(sliced.captions.cues.length, 2);
    assert.equal(sliced.captions.cues[0].start, 0);
    assert.equal(sliced.captions.cues[1].start, 1.2);
    assert.ok(sliced.captions.cues[1].words[0].start >= 1.2);

    const shortOut = path.join(tmpDir, 'short-9x16.mp4');
    const res = await extractShort({
      manifest,
      captions,
      audio: wavPath,
      fps: 15,
      out: shortOut,
    });

    assert.equal(res.ok, true);
    assert.equal(res.ratio, '9:16');
    assert.equal(res.width, 1080);
    assert.equal(res.height, 1920);
    assert.ok(fs.existsSync(shortOut));

    // Verify native 1080x1920 via ffprobe
    const probe = spawnSync(
      'ffprobe',
      ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', shortOut],
      {encoding: 'utf8'},
    );
    assert.equal(probe.status, 0, probe.stderr);
    const info = JSON.parse(probe.stdout);
    const vStream = info.streams.find((s) => s.codec_type === 'video');
    const aStream = info.streams.find((s) => s.codec_type === 'audio');
    assert.ok(vStream);
    assert.ok(aStream);
    assert.equal(vStream.width, 1080);
    assert.equal(vStream.height, 1920);

    // Also verify explicit shortRange selection
    const rangeSel = selectShortBeats({
      ...manifest,
      shortRange: {sceneIds: ['mid', 'climax']},
    }, captions);
    assert.deepEqual(rangeSel.segments.map((s) => s.scene.id), ['mid', 'climax']);
    assert.equal(rangeSel.segments[0].newStart, 0);

    // Snaps to measured cue boundaries (never slices mid-cue when pre-TTS scene estimates or maxSeconds differ)
    const preTtsManifest = {
      ...manifest,
      shortRange: {sceneIds: ['hook', 'mid', 'climax']},
      scenes: [
        {id: 'hook', start: 0, end: 1.0},
        {id: 'mid', start: 1.0, end: 2.0},
        {id: 'climax', start: 2.0, end: 3.0},
      ],
    };
    const snapped = selectShortBeats(preTtsManifest, captions, 2.8);
    assert.equal(snapped.segments.length, 2);
    assert.equal(snapped.totalDuration, 2.4);
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});
