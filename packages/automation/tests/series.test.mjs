import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  addEpisode,
  formatOutboxFolderName,
  initSeries,
  listEpisodes,
  runDailyEpisode,
} from '../src/index.mjs';

test('series_runner manages series.json lifecycle (init, add, list)', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-series-crud-'));
  try {
    const seriesPath = path.join(tmpDir, 'series.json');
    const initRes = await initSeries(seriesPath, {
      seriesName: 'Cosmic Shorts',
      cast: ['nova', 'atlas'],
      visualStyle: 'cinema-dark',
      engine: 'remotion',
    });
    assert.equal(initRes.ok, true);
    assert.equal(initRes.series.seriesName, 'Cosmic Shorts');
    assert.deepEqual(initRes.series.cast, ['nova', 'atlas']);

    const ep1 = await addEpisode(seriesPath, {title: 'Black Holes', prompt: 'black holes'});
    const ep2 = await addEpisode(seriesPath, {title: 'Why Rockets Stage', prompt: 'why rockets use stages'});
    assert.equal(ep1.episode.number, 1);
    assert.equal(ep1.episode.id, 'ep-01');
    assert.equal(ep2.episode.number, 2);

    const listed = await listEpisodes(seriesPath);
    assert.equal(listed.summary.total, 2);
    assert.equal(listed.summary.pending, 2);
    assert.equal(listed.summary.done, 0);
    assert.equal(listed.episodes[0].prompt, 'black holes');
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('runDailyEpisode expands 2-word prompt via director, writes outbox/YYYY-MM-DD-epXX-slug, builds YouTube package & updates series.json', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-series-run-'));
  try {
    const seriesPath = path.join(tmpDir, 'series.json');
    await initSeries(seriesPath, {
      seriesName: 'Cosmic Lab',
      cast: ['nova', 'atlas'],
      visualStyle: 'cinema-dark',
      engine: 'drawn',
      fps: 15,
    });
    await addEpisode(seriesPath, {title: 'Black Holes', prompt: 'black holes'});

    const fixedDate = new Date('2026-12-14T09:00:00Z');
    assert.equal(
      formatOutboxFolderName({number: 1, title: 'Black Holes'}, fixedDate),
      '2026-12-14-ep01-black-holes',
    );

    const res = await runDailyEpisode(seriesPath, {
      date: fixedDate,
      provider: 'heuristic',
      maxShortSeconds: 2.4,
      shortEngine: 'drawn',
      shortRenderFn: async (renderOpts) => {
        const {renderDrawnVideo} = await import('../../../bin/drawn_render.mjs');
        return await renderDrawnVideo({...renderOpts, engine: 'drawn'});
      },
      runPipelineFn: async ({manifest, outDir, outVideo}) => {
        const audioDir = path.join(outDir, 'audio');
        await fsp.mkdir(audioDir, {recursive: true});
        const mixWav = path.join(audioDir, 'mix.wav');
        const ff = spawnSync(
          'ffmpeg',
          ['-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2.4', '-ar', '44100', '-ac', '1', mixWav],
          {encoding: 'utf8'},
        );
        assert.equal(ff.status, 0, ff.stderr);

        const captions = {
          duration: 2.4,
          fps: 15,
          cues: [
            {start: 0, end: 1.2, text: manifest.scenes[0]?.text || 'Black holes bend time.', emotion: 'excited'},
            {start: 1.2, end: 2.4, text: manifest.scenes[1]?.text || 'Nothing escapes the horizon.', emotion: 'surprised'},
          ],
        };
        const captionsJson = path.join(audioDir, 'captions.json');
        await fsp.writeFile(captionsJson, JSON.stringify(captions, null, 2));
        await fsp.writeFile(outVideo, 'stub-16x9-mp4');
        return {
          ok: true,
          video: outVideo,
          audio: {mix: mixWav, captionsJson},
        };
      },
    });

    assert.equal(res.ok, true);
    assert.equal(res.skipped, false);
    assert.ok(res.outDir.endsWith(path.join('outbox', '2026-12-14-ep01-black-holes')));
    assert.ok(fs.existsSync(res.artifacts.manifest));
    assert.ok(fs.existsSync(res.artifacts.thumbnail));
    assert.ok(fs.existsSync(res.artifacts.metadataJson));
    assert.ok(fs.existsSync(res.artifacts.metadataMd));
    assert.ok(fs.existsSync(res.artifacts.short9x16));

    const manifest = JSON.parse(await fsp.readFile(res.artifacts.manifest, 'utf8'));
    assert.ok(manifest.scenes.length >= 4, 'Director should expand 2-word prompt into multi-scene retention script');

    const after = await listEpisodes(seriesPath);
    assert.equal(after.summary.done, 1);
    assert.equal(after.summary.pending, 0);
    assert.equal(after.episodes[0].status, 'done');

    // Second run with no pending episodes skips cleanly
    const second = await runDailyEpisode(seriesPath);
    assert.equal(second.ok, true);
    assert.equal(second.skipped, true);
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('runDailyEpisode marks episode failed cleanly without corrupting series.json', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-series-fail-'));
  try {
    const seriesPath = path.join(tmpDir, 'series.json');
    await initSeries(seriesPath, {seriesName: 'Fail Test'});
    await addEpisode(seriesPath, {title: 'Broken Run', prompt: 'quantum tunneling'});

    const res = await runDailyEpisode(seriesPath, {
      noThrow: true,
      expandFn: async () => ({title: 'Broken Run', scenes: [{id: 'hook', title: 'Hook', text: 'Test'}]}),
      runPipelineFn: async () => {
        throw new Error('simulated render crash');
      },
    });

    assert.equal(res.ok, false);
    assert.match(res.error, /simulated render crash/);

    const listed = await listEpisodes(seriesPath);
    assert.equal(listed.summary.failed, 1);
    assert.equal(listed.episodes[0].status, 'failed');
    assert.match(listed.episodes[0].error, /simulated render crash/);
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('bin/emotion.mjs CLI profile, expand, and series init|add|list work end-to-end', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-cli-test-'));
  try {
    const cli = path.resolve('bin/emotion.mjs');
    const prof = spawnSync(process.execPath, [cli, 'profile', '--json'], {encoding: 'utf8'});
    assert.equal(prof.status, 0, prof.stderr);
    const profJson = JSON.parse(prof.stdout);
    assert.equal(profJson.ok, true);
    assert.ok(profJson.selection.codec);
    assert.ok(profJson.selection.remotionConcurrency >= 1);

    const seriesPath = path.join(tmpDir, 'series.json');
    const sInit = spawnSync(process.execPath, [cli, 'series', 'init', seriesPath, '--name', 'CLI Series'], {encoding: 'utf8'});
    assert.equal(sInit.status, 0, sInit.stderr);
    const sAdd = spawnSync(process.execPath, [cli, 'series', 'add', seriesPath, '--prompt', 'nuclear fusion', '--title', 'Nuclear Fusion'], {encoding: 'utf8'});
    assert.equal(sAdd.status, 0, sAdd.stderr);
    const sList = spawnSync(process.execPath, [cli, 'series', 'list', seriesPath], {encoding: 'utf8'});
    assert.equal(sList.status, 0, sList.stderr);
    const listJson = JSON.parse(sList.stdout);
    assert.equal(listJson.summary.total, 1);
    assert.equal(listJson.episodes[0].title, 'Nuclear Fusion');

    const expOut = path.join(tmpDir, 'expanded.json');
    const exp = spawnSync(process.execPath, [cli, 'expand', 'nuclear fusion', '--offline', '--out', expOut], {encoding: 'utf8'});
    assert.equal(exp.status, 0, exp.stderr);
    assert.ok(fs.existsSync(expOut));
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('drawn_render.mjs falls back cleanly to libx264 when hardware encoder fails without unhandledRejection', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-drawn-fallback-'));
  let unhandled = null;
  const onUnhandled = (reason) => {
    unhandled = reason;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const {renderDrawnVideo} = await import('../../../bin/drawn_render.mjs');
    const outMp4 = path.join(tmpDir, 'fallback.mp4');
    const res = await renderDrawnVideo({
      engine: 'drawn',
      out: outMp4,
      ratio: '9:16',
      fps: 15,
      durationSeconds: 1.5,
      title: 'Fallback Test',
      encoder: {
        hardwareAccelerated: true,
        codec: 'h264_nvenc',
        ffmpegArgs: ['-c:v', 'broken_nonexistent_encoder_fallback_test'],
      },
    });
    assert.equal(res.ok, true);
    assert.ok(fs.existsSync(outMp4));
    assert.equal(unhandled, null);

    const probe = spawnSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'json', outMp4],
      {encoding: 'utf8'},
    );
    assert.equal(probe.status, 0, probe.stderr);
    const streams = JSON.parse(probe.stdout).streams;
    assert.equal(streams[0].codec_name, 'h264');
    assert.equal(streams[0].width, 1080);
    assert.equal(streams[0].height, 1920);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});
