import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  createPreviewHandler,
  createPreviewServer,
  startPreviewServer,
} from '../../../bin/preview_server.mjs';
import {addEpisode, initSeries} from '../src/index.mjs';
import {detectHardwareProfile} from '../../core/src/hardware.mjs';

function rawHttpRequest({host = '127.0.0.1', port, method = 'GET', reqPath = '/', headers = {}}) {
  return new Promise((resolve, reject) => {
    const req = http.request({host, port, method, path: reqPath, headers}, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('preview_server serves tabbed dark dashboard HTML with valid client JS, 13 emotions, and X, A-H visemes', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-preview-ui-'));
  const srv = await startPreviewServer({port: 0, projectDir: tmpDir});
  try {
    assert.equal(srv.host, '127.0.0.1');
    assert.ok(srv.port > 0);

    const res = await fetch(`${srv.url}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
    const html = await res.text();

    assert.match(html, /eMotion Local Studio Dashboard/);
    assert.match(html, /Studio &amp; Outbox Inspector/);
    assert.match(html, /Hardware &amp; Voice Telemetry/);
    assert.match(html, /Rig, Emotion &amp; Viseme Workbench/);

    for (const emo of [
      'neutral', 'happy', 'excited', 'warm', 'curious', 'sad', 'angry',
      'dramatic', 'surprised', 'skeptical', 'whisper', 'thinking', 'worried',
    ]) {
      assert.ok(html.includes(`'${emo}'`), `Missing emotion ${emo} in workbench`);
    }

    for (const v of ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      assert.ok(html.includes(`code: '${v}'`), `Missing Preston Blair viseme ${v}`);
    }

    // Verify embedded client <script> parses cleanly without syntax errors
    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch && scriptMatch[1], 'Embedded <script> block missing');
    assert.doesNotThrow(() => new vm.Script(scriptMatch[1]));

    // Backward-compatible createPreviewServer export check
    const legacy = createPreviewServer({port: 0, projectDir: tmpDir});
    const bound = await legacy.listen();
    assert.ok(bound.port > 0);
    await legacy.close();
    assert.equal(typeof createPreviewHandler, 'function');
  } finally {
    await srv.close();
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('preview_server Studio & Outbox API lists series statuses, adds episode, expands storyboard, and inspects artifacts', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-preview-studio-'));
  const seriesPath = path.join(tmpDir, 'series.json');
  const outboxDir = path.join(tmpDir, 'outbox');
  const epDir = path.join(outboxDir, '2026-12-15-ep01-black-holes');
  await fsp.mkdir(path.join(epDir, 'qa'), {recursive: true});

  await initSeries(seriesPath, {seriesName: 'Cosmic Explainer', cast: ['nova', 'atlas']});
  await addEpisode(seriesPath, {title: 'Black Holes', prompt: 'black holes'});
  await addEpisode(seriesPath, {title: 'Failed Run', prompt: 'broken topic'});
  const rawSeries = JSON.parse(await fsp.readFile(seriesPath, 'utf8'));
  rawSeries.episodes[0].status = 'done';
  rawSeries.episodes[0].outDir = epDir;
  rawSeries.episodes[1].status = 'failed';
  rawSeries.episodes[1].error = 'simulated error';
  await fsp.writeFile(seriesPath, JSON.stringify(rawSeries, null, 2));

  await fsp.writeFile(
    path.join(epDir, 'manifest.json'),
    JSON.stringify({title: 'Black Holes', ratio: '16:9', fps: 30, engine: 'remotion', scenes: [{id: 'hook', archetype: 'hook_kinetic'}]}),
  );
  await fsp.writeFile(path.join(epDir, 'final-16x9.mp4'), Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
  await fsp.writeFile(path.join(epDir, 'short-9x16.mp4'), Buffer.from('PORTRAIT_MP4_BYTES_0123456789'));
  await fsp.writeFile(path.join(epDir, 'thumbnail.png'), Buffer.from('PNG_THUMB_STUB'));
  await fsp.writeFile(path.join(epDir, 'qa', 'contact-sheet.png'), Buffer.from('PNG_QA_STUB'));
  await fsp.writeFile(path.join(epDir, 'qa', 'qa-report.json'), JSON.stringify({passed: true, failures: []}));
  await fsp.writeFile(
    path.join(epDir, 'youtube-metadata.json'),
    JSON.stringify({title: 'Why Black Holes Bend Time', pinnedComment: 'What topic next?', tags: ['space', 'physics']}),
  );

  const srv = await startPreviewServer({port: 0, seriesPath, outboxDir});
  try {
    const studioRes = await fetch(`${srv.url}/api/studio`);
    assert.equal(studioRes.status, 200);
    const studio = await studioRes.json();
    assert.equal(studio.ok, true);
    assert.equal(studio.series.summary.done, 1);
    assert.equal(studio.series.summary.failed, 1);
    assert.equal(studio.outbox.count, 1);
    const ep = studio.outbox.episodes[0];
    assert.equal(ep.folder, '2026-12-15-ep01-black-holes');
    assert.equal(ep.artifacts.video16x9.exists, true);
    assert.equal(ep.artifacts.short9x16.exists, true);
    assert.equal(ep.artifacts.thumbnail.exists, true);
    assert.equal(ep.artifacts.contactSheet.exists, true);
    assert.equal(ep.youtubeMetadata.pinnedComment, 'What topic next?');

    // Add curated episode via POST /api/series/add
    const badAdd = await fetch(`${srv.url}/api/series/add`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({prompt: '   '}),
    });
    assert.equal(badAdd.status, 400);

    const addRes = await fetch(`${srv.url}/api/series/add`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({prompt: 'why rockets use stages', title: 'Rocket Stages'}),
    });
    assert.equal(addRes.status, 201);
    const addJson = await addRes.json();
    assert.equal(addJson.ok, true);
    assert.equal(addJson.episode.status, 'pending');
    assert.equal(addJson.totalEpisodes, 3);

    // Expand prompt storyboard via POST /api/expand
    const expRes = await fetch(`${srv.url}/api/expand`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({prompt: 'why rockets use stages', offline: true}),
    });
    assert.equal(expRes.status, 200);
    const expJson = await expRes.json();
    assert.equal(expJson.ok, true);
    assert.ok(Array.isArray(expJson.manifest.scenes));
    assert.ok(expJson.manifest.scenes.length >= 4);
    assert.equal(expJson.manifest.scenes[0].archetype, 'hook_kinetic');
  } finally {
    await srv.close();
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('preview_server supports HTTP Range requests (200, 206, suffix, open-end, HEAD, 416) for MP4 streaming', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-preview-range-'));
  const outboxDir = path.join(tmpDir, 'outbox');
  const epDir = path.join(outboxDir, '2026-12-15-ep01-range');
  await fsp.mkdir(epDir, {recursive: true});

  const payload16 = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'); // 36 bytes
  const payload9 = Buffer.from('SHORT9X16_PAYLOAD_BYTES');
  await fsp.writeFile(path.join(epDir, 'final-16x9.mp4'), payload16);
  await fsp.writeFile(path.join(epDir, 'short-9x16.mp4'), payload9);

  const srv = await startPreviewServer({port: 0, outboxDir});
  try {
    const videoPath = '/outbox/2026-12-15-ep01-range/final-16x9.mp4';
    const shortPath = '/outbox/2026-12-15-ep01-range/short-9x16.mp4';

    // Full 200 GET
    const full = await rawHttpRequest({port: srv.port, reqPath: videoPath});
    assert.equal(full.status, 200);
    assert.equal(full.headers['accept-ranges'], 'bytes');
    assert.equal(full.headers['content-type'], 'video/mp4');
    assert.equal(full.body.toString(), payload16.toString());

    // Partial 206 closed range
    const part1 = await rawHttpRequest({port: srv.port, reqPath: videoPath, headers: {Range: 'bytes=0-9'}});
    assert.equal(part1.status, 206);
    assert.equal(part1.headers['content-range'], 'bytes 0-9/36');
    assert.equal(part1.headers['content-length'], '10');
    assert.equal(part1.body.toString(), '0123456789');

    // Partial 206 open-ended range on short-9x16.mp4
    const part2 = await rawHttpRequest({port: srv.port, reqPath: shortPath, headers: {Range: 'bytes=10-'}});
    assert.equal(part2.status, 206);
    assert.equal(part2.headers['content-range'], `bytes 10-${payload9.length - 1}/${payload9.length}`);
    assert.equal(part2.body.toString(), payload9.subarray(10).toString());

    // Partial 206 suffix range
    const suffix = await rawHttpRequest({port: srv.port, reqPath: videoPath, headers: {Range: 'bytes=-6'}});
    assert.equal(suffix.status, 206);
    assert.equal(suffix.headers['content-range'], 'bytes 30-35/36');
    assert.equal(suffix.body.toString(), 'UVWXYZ');

    // HEAD with Range
    const headRes = await rawHttpRequest({port: srv.port, method: 'HEAD', reqPath: videoPath, headers: {Range: 'bytes=2-5'}});
    assert.equal(headRes.status, 206);
    assert.equal(headRes.headers['content-range'], 'bytes 2-5/36');
    assert.equal(headRes.body.length, 0);

    // Out-of-bounds 416
    const oob = await rawHttpRequest({port: srv.port, reqPath: videoPath, headers: {Range: 'bytes=999-1020'}});
    assert.equal(oob.status, 416);
    assert.equal(oob.headers['content-range'], 'bytes */36');
  } finally {
    await srv.close();
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('preview_server enforces strict 403 path traversal & symlink containment outside outboxDir', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-preview-sec-'));
  const outboxDir = path.join(tmpDir, 'outbox');
  const epDir = path.join(outboxDir, 'ep01');
  await fsp.mkdir(epDir, {recursive: true});
  const secretFile = path.join(tmpDir, 'secret-outside.txt');
  await fsp.writeFile(secretFile, 'TOP_SECRET_DO_NOT_SERVE');
  await fsp.symlink(secretFile, path.join(epDir, 'escape-link.txt'));

  const srv = await startPreviewServer({port: 0, outboxDir, projectDir: tmpDir});
  try {
    const traversalPaths = [
      '/outbox/../secret-outside.txt',
      '/outbox/../../etc/passwd',
      '/outbox/%2e%2e/secret-outside.txt',
      '/outbox/%2e%2e%2fsecret-outside.txt',
      '/outbox/..%5csecret-outside.txt',
      '/outbox/ep01/escape-link.txt',
      '/../secret-outside.txt',
    ];
    for (const reqPath of traversalPaths) {
      const res = await rawHttpRequest({port: srv.port, reqPath});
      assert.equal(res.status, 403, `Expected 403 for ${reqPath}, got ${res.status}`);
    }

    // Outside outboxDir (e.g. direct /secret-outside.txt) must never leak
    const directRes = await rawHttpRequest({port: srv.port, reqPath: '/secret-outside.txt'});
    assert.notEqual(directRes.status, 200);
  } finally {
    await srv.close();
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('preview_server GET /api/profile returns live telemetry and Dell G5 5587 4GB GTX 1050 Ti safety mode', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-preview-hw-'));
  const srvLive = await startPreviewServer({port: 0, outboxDir: tmpDir});
  try {
    const liveRes = await fetch(`${srvLive.url}/api/profile`);
    assert.equal(liveRes.status, 200);
    const live = await liveRes.json();
    assert.equal(live.ok, true);
    assert.ok(live.telemetry.os);
    assert.ok(live.telemetry.encoder);
    assert.equal(live.telemetry.fallbackEncoder, 'libx264');
    assert.ok(live.telemetry.remotionConcurrency >= 1);
    assert.ok(live.telemetry.recommendedOllamaModel);
  } finally {
    await srvLive.close();
  }

  // Simulated Dell G5 5587 (Windows 11, GTX 1050 Ti 4GB VRAM)
  const g5Profile = detectHardwareProfile({
    platform: 'win32',
    arch: 'x64',
    cpus: 12,
    totalMemoryBytes: 16 * 1024 ** 3,
    freeMemoryBytes: 8 * 1024 ** 3,
    skipEncoderProbe: true,
    runCommand: (cmd) => {
      if (cmd === 'ffmpeg') return {ok: true, stdout: ' V....D h264_nvenc\n V....D libx264', stderr: ''};
      if (cmd === 'nvidia-smi') return {ok: true, stdout: 'NVIDIA GeForce GTX 1050 Ti, 4096, 3500, 551.23', stderr: ''};
      return {ok: false, stdout: '', stderr: ''};
    },
  });

  const srvG5 = await startPreviewServer({
    port: 0,
    outboxDir: tmpDir,
    hardwareProfileFn: () => g5Profile,
  });
  try {
    const g5Res = await fetch(`${srvG5.url}/api/profile`);
    assert.equal(g5Res.status, 200);
    const g5 = await g5Res.json();
    assert.equal(g5.telemetry.encoder, 'h264_nvenc');
    assert.equal(g5.telemetry.fallbackEncoder, 'libx264');
    assert.equal(g5.telemetry.lowVramSafetyMode, true);
    assert.ok(g5.telemetry.remotionConcurrency <= 2);
    assert.equal(g5.telemetry.recommendedOllamaModel, 'qwen2.5:3b');
  } finally {
    await srvG5.close();
    await fsp.rm(tmpDir, {recursive: true, force: true});
  }
});

test('bin/emotion.mjs CLI help and preview --help expose --port, --host, --series, --outbox', () => {
  const cli = path.resolve('bin/emotion.mjs');
  const mainHelp = spawnSync(process.execPath, [cli, '--help'], {encoding: 'utf8'});
  assert.equal(mainHelp.status, 0, mainHelp.stderr);
  assert.match(mainHelp.stdout, /preview \[dir\]/);
  assert.match(mainHelp.stdout, /--series/);
  assert.match(mainHelp.stdout, /--outbox/);

  const prevHelp = spawnSync(process.execPath, [cli, 'preview', '--help'], {encoding: 'utf8'});
  assert.equal(prevHelp.status, 0, prevHelp.stderr);
  assert.match(prevHelp.stdout, /--port/);
  assert.match(prevHelp.stdout, /--host/);
  assert.match(prevHelp.stdout, /--series/);
  assert.match(prevHelp.stdout, /--outbox/);
});
