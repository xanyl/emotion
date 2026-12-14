import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  detectHardwareProfile,
  selectVideoEncoder,
  formatHardwareSummary,
  fetchFreeMediaAsset,
  buildOfflineSvgFallback,
} from '../src/index.mjs';

const GB = 1024 ** 3;

describe('hardware profiler & encoder selector', () => {
  it('detects Dell G5 5587 Windows 11 + 4GB GTX 1050 Ti and tunes safely for low VRAM', () => {
    const profile = detectHardwareProfile({
      platform: 'win32',
      arch: 'x64',
      cpus: 8,
      cpuModel: 'Intel(R) Core(TM) i7-8750H CPU @ 2.20GHz',
      totalMemoryBytes: 8 * GB,
      freeMemoryBytes: 4 * GB,
      runCommand: (cmd) => {
        if (cmd === 'nvidia-smi') {
          return {
            ok: true,
            stdout: 'NVIDIA GeForce GTX 1050 Ti, 4096, 3512, 551.86',
            stderr: '',
          };
        }
        if (cmd === 'ffmpeg') {
          return {
            ok: true,
            stdout: [
              ' V..... libx264              libx264 H.264',
              ' V..... h264_nvenc           NVIDIA NVENC H.264 encoder',
            ].join('\n'),
            stderr: '',
          };
        }
        return { ok: false, stdout: '', stderr: '' };
      },
    });

    assert.equal(profile.platform, 'win32');
    assert.equal(profile.osFamily, 'windows');
    assert.equal(profile.vramMB, 4096);
    assert.equal(profile.lowVram, true);
    assert.equal(profile.capabilities.nvenc, true);

    const enc = selectVideoEncoder(profile, 'auto');
    assert.equal(enc.codec, 'h264_nvenc');
    assert.equal(enc.fallbackCodec, 'libx264');
    assert.ok(enc.ffmpegArgs.includes('h264_nvenc'));
    assert.ok(enc.fallbackArgs.includes('libx264'));
    assert.ok(enc.remotionConcurrency <= 2, `Expected concurrency <= 2, got ${enc.remotionConcurrency}`);
    assert.ok(
      ['qwen2.5:3b', 'deepseek-r1:7b'].includes(enc.recommendedOllamaModel),
      `Unexpected model: ${enc.recommendedOllamaModel}`,
    );

    const summary = formatHardwareSummary(profile, enc);
    assert.match(summary, /GTX 1050 Ti/);
    assert.match(summary, /h264_nvenc/);
  });

  it('recommends qwen2.5:14b and higher concurrency for >=8GB VRAM NVIDIA GPUs', () => {
    const profile = detectHardwareProfile({
      platform: 'linux',
      arch: 'x64',
      cpus: 16,
      totalMemoryBytes: 32 * GB,
      freeMemoryBytes: 24 * GB,
      runCommand: (cmd) => {
        if (cmd === 'nvidia-smi') {
          return { ok: true, stdout: 'NVIDIA GeForce RTX 4070, 12288, 11800, 550.54', stderr: '' };
        }
        if (cmd === 'ffmpeg') {
          return {
            ok: true,
            stdout: ' V..... libx264\n V..... h264_nvenc\n',
            stderr: '',
          };
        }
        return { ok: false, stdout: '', stderr: '' };
      },
    });

    assert.equal(profile.lowVram, false);
    const enc = selectVideoEncoder(profile);
    assert.equal(enc.codec, 'h264_nvenc');
    assert.equal(enc.recommendedOllamaModel, 'qwen2.5:14b');
    assert.ok(enc.remotionConcurrency > 2);
  });

  it('selects h264_videotoolbox on macOS Apple Silicon with libx264 fallback', () => {
    const profile = detectHardwareProfile({
      platform: 'darwin',
      arch: 'arm64',
      cpus: 10,
      cpuModel: 'Apple M2 Pro',
      totalMemoryBytes: 16 * GB,
      freeMemoryBytes: 9 * GB,
      runCommand: (cmd) => {
        if (cmd === 'ffmpeg') {
          return {
            ok: true,
            stdout: ' V..... libx264\n V..... h264_videotoolbox\n',
            stderr: '',
          };
        }
        return { ok: false, stdout: '', stderr: '' };
      },
    });

    assert.equal(profile.osFamily, 'macos');
    assert.equal(profile.capabilities.videotoolbox, true);
    const enc = selectVideoEncoder(profile);
    assert.equal(enc.codec, 'h264_videotoolbox');
    assert.equal(enc.fallbackCodec, 'libx264');
    assert.equal(enc.recommendedOllamaModel, 'qwen2.5:14b');
  });

  it('detects Linux VAAPI and falls back cleanly to libx264 when CPU preference is requested', () => {
    const profile = detectHardwareProfile({
      platform: 'linux',
      arch: 'x64',
      cpus: 4,
      totalMemoryBytes: 8 * GB,
      freeMemoryBytes: 5 * GB,
      fsExists: (p) => p === '/dev/dri/renderD128',
      runCommand: (cmd) => {
        if (cmd === 'ffmpeg') {
          return { ok: true, stdout: ' V..... libx264\n V..... h264_vaapi\n', stderr: '' };
        }
        if (cmd === 'lspci') {
          return { ok: true, stdout: '00:02.0 VGA compatible controller: Intel Corporation UHD Graphics', stderr: '' };
        }
        return { ok: false, stdout: '', stderr: '' };
      },
    });

    assert.equal(profile.capabilities.vaapi, true);
    const vaapiEnc = selectVideoEncoder(profile, 'auto');
    assert.equal(vaapiEnc.codec, 'h264_vaapi');
    assert.ok(vaapiEnc.remotionConcurrency <= 2);

    const cpuEnc = selectVideoEncoder(profile, 'cpu');
    assert.equal(cpuEnc.codec, 'libx264');
    assert.equal(cpuEnc.hardwareAccelerated, false);
  });

  it('disables nvenc on headless Linux without GPU even when ffmpeg -encoders lists h264_nvenc', () => {
    const profile = detectHardwareProfile({
      platform: 'linux',
      arch: 'x64',
      cpus: 4,
      totalMemoryBytes: 16 * GB,
      freeMemoryBytes: 12 * GB,
      fsExists: () => false,
      runCommand: (cmd, args) => {
        if (cmd === 'nvidia-smi' || cmd === 'lspci') {
          return { ok: false, stdout: '', stderr: 'not found' };
        }
        if (cmd === 'ffmpeg' && args.includes('-encoders')) {
          return {
            ok: true,
            stdout: [
              ' V....D libx264              libx264 H.264',
              ' V....D h264_nvenc           NVIDIA NVENC H.264 encoder',
              ' V....D h264_vaapi           VAAPI H.264 encoder',
            ].join('\n'),
            stderr: '',
          };
        }
        return { ok: false, stdout: '', stderr: 'Cannot load libcuda.so.1' };
      },
    });

    assert.equal(profile.capabilities.nvenc, false);
    assert.equal(profile.capabilities.vaapi, false);
    assert.ok(profile.availableEncoders.includes('h264_nvenc'));
    const enc = selectVideoEncoder(profile);
    assert.equal(enc.codec, 'libx264');
    assert.equal(enc.hardwareAccelerated, false);
  });

  it('disables nvenc when NVIDIA GPU is present but ffmpeg encoder probe fails (missing libcuda)', () => {
    const profile = detectHardwareProfile({
      platform: 'linux',
      arch: 'x64',
      cpus: 8,
      totalMemoryBytes: 16 * GB,
      freeMemoryBytes: 10 * GB,
      runCommand: (cmd, args) => {
        if (cmd === 'nvidia-smi') {
          return { ok: true, stdout: 'NVIDIA GeForce GTX 1050 Ti, 4096, 3512, 551.86', stderr: '' };
        }
        if (cmd === 'ffmpeg' && args.includes('-encoders')) {
          return { ok: true, stdout: ' V....D libx264\n V....D h264_nvenc\n', stderr: '' };
        }
        return { ok: false, stdout: '', stderr: '[h264_nvenc] Cannot load libcuda.so.1' };
      },
    });

    assert.equal(profile.capabilities.nvenc, false);
    const enc = selectVideoEncoder(profile);
    assert.equal(enc.codec, 'libx264');
  });

  it('runs detectHardwareProfile() on the current host without throwing', () => {
    const live = detectHardwareProfile();
    assert.ok(live.platform);
    assert.ok(live.cpuCores >= 1);
    assert.ok(live.totalRamGB > 0);
    assert.ok(['libx264', 'h264_nvenc', 'h264_videotoolbox', 'h264_vaapi', 'h264_qsv', 'h264_amf'].includes(live.recommendedEncoder));
  });
});

describe('free media & SVG asset fetcher', () => {
  it('fetches and caches Wikimedia Commons images with zero API keys', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-assets-wiki-'));
    try {
      let calls = 0;
      const mockFetch = async (url) => {
        calls += 1;
        if (url.includes('commons.wikimedia.org/w/api.php')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              query: {
                pages: {
                  '101': {
                    title: 'File:Black_hole_Messier_87.jpg',
                    imageinfo: [
                      {
                        mime: 'image/jpeg',
                        thumburl: 'https://upload.wikimedia.org/mock/m87.jpg',
                        extmetadata: {
                          LicenseShortName: { value: 'CC BY 4.0' },
                          Artist: { value: 'EHT Collaboration' },
                        },
                      },
                    ],
                  },
                },
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'image/jpeg' },
          arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
        };
      };

      const first = await fetchFreeMediaAsset({
        query: 'black hole messier 87',
        kind: 'image',
        outDir: tmpDir,
        fetchImpl: mockFetch,
      });
      assert.equal(first.ok, true);
      assert.equal(first.cached, false);
      assert.equal(first.fallback, false);
      assert.equal(first.source, 'wikimedia-commons');
      assert.ok(first.dataUrl.startsWith('data:image/jpeg;base64,'));
      assert.equal(calls, 2);

      // Second call must hit local disk cache without touching network
      const second = await fetchFreeMediaAsset({
        query: 'black hole messier 87',
        kind: 'image',
        outDir: tmpDir,
        fetchImpl: () => {
          throw new Error('Should not fetch when cached');
        },
      });
      assert.equal(second.cached, true);
      assert.equal(second.path, first.path);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('fetches Iconify SVG icons and provides rich offline SVG fallback on failure', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-assets-icon-'));
    try {
      const iconRes = await fetchFreeMediaAsset({
        query: 'rocket',
        kind: 'icon',
        outDir: tmpDir,
        fetchImpl: async (url) => {
          if (url.includes('/search?')) {
            return { ok: true, status: 200, json: async () => ({ icons: ['mdi:rocket-launch'] }) };
          }
          return {
            ok: true,
            status: 200,
            text: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2L15 8H9Z"/></svg>',
          };
        },
      });
      assert.equal(iconRes.source, 'iconify');
      assert.equal(iconRes.mimeType, 'image/svg+xml');
      assert.equal(iconRes.fallback, false);

      // Offline / network error fallback
      const fbRes = await fetchFreeMediaAsset({
        query: 'quantum tunneling',
        kind: 'broll',
        outDir: tmpDir,
        fetchImpl: async () => {
          throw new Error('Network unreachable');
        },
      });
      assert.equal(fbRes.ok, true);
      assert.equal(fbRes.fallback, true);
      assert.equal(fbRes.source, 'offline-svg-fallback');
      assert.equal(fbRes.mimeType, 'image/svg+xml');
      const svgContent = await fsp.readFile(fbRes.path, 'utf8');
      assert.ok(svgContent.includes('<svg'));
      assert.ok(buildOfflineSvgFallback('test', 'icon').includes('<svg'));
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
