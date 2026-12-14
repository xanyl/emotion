/**
 * @module @emotion-studio/core/hardware
 * Cross-platform (Windows, Linux, macOS) hardware profiler & FFmpeg/Remotion/Ollama auto-tuner.
 * 100% free & open-source — optimizes cleanly for low-VRAM GPUs (e.g. Dell G5 5587 4GB GTX 1050 Ti)
 * as well as Apple Silicon VideoToolbox, Linux VAAPI, and high-VRAM workstations.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const GB = 1024 ** 3;
const MB = 1024 ** 2;

function defaultRunCommand(cmd, args = [], timeout = 5000) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout,
    windowsHide: true,
  });
  return {
    ok: res.status === 0 && !res.error,
    code: res.status ?? -1,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
    error: res.error ? res.error.message : null,
  };
}

function normalizeOsFamily(platform) {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'macos';
  if (platform === 'linux') return 'linux';
  return 'other';
}

function parseNvidiaSmiOutput(stdout) {
  if (!stdout) return [];
  const gpus = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(',').map((s) => s.trim());
    if (parts.length < 2) continue;
    const name = parts[0];
    const vramTotalMB = Number.parseFloat(parts[1]);
    const vramFreeMB = parts[2] !== undefined ? Number.parseFloat(parts[2]) : Number.NaN;
    const driverVersion = parts[3] || null;
    if (!name) continue;
    const safeTotalMB = Number.isFinite(vramTotalMB) && vramTotalMB > 0 ? Math.round(vramTotalMB) : 0;
    const safeFreeMB = Number.isFinite(vramFreeMB) && vramFreeMB >= 0 ? Math.round(vramFreeMB) : null;
    gpus.push({
      vendor: 'nvidia',
      name,
      vramTotalMB: safeTotalMB,
      vramFreeMB: safeFreeMB,
      vramGB: Number((safeTotalMB / 1024).toFixed(2)),
      driverVersion,
    });
  }
  return gpus;
}

function parseFfmpegEncoders(stdout) {
  const encoders = new Set();
  if (!stdout) return encoders;
  for (const rawLine of stdout.split(/\r?\n/)) {
    // Format: " V....D h264_nvenc           NVIDIA NVENC H.264 encoder (codec h264)"
    const match = rawLine.match(/^\s*[VAS\.][F\.][S\.][X\.][B\.][D\.]\s+([a-zA-Z0-9_]+)(?:\s+|$)/);
    if (match) {
      encoders.add(match[1]);
    }
  }
  return encoders;
}

function parseWindowsVideoControllers(stdout) {
  if (!stdout) return [];
  const gpus = [];
  const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Expect "Name|AdapterRAM" or CSV-like
    const parts = line.split('|').map((s) => s.trim());
    const name = parts[0];
    if (!name || /^name$/i.test(name)) continue;
    const ramBytes = Number.parseFloat(parts[1] || '0');
    const vramTotalMB = Number.isFinite(ramBytes) && ramBytes > 0 ? Math.round(ramBytes / MB) : 0;
    const lower = name.toLowerCase();
    const vendor = lower.includes('nvidia')
      ? 'nvidia'
      : lower.includes('amd') || lower.includes('radeon')
        ? 'amd'
        : lower.includes('intel')
          ? 'intel'
          : 'unknown';
    gpus.push({
      vendor,
      name,
      vramTotalMB,
      vramFreeMB: null,
      vramGB: Number((vramTotalMB / 1024).toFixed(2)),
      driverVersion: null,
    });
  }
  return gpus;
}

/**
 * Detect host CPU, RAM, OS, GPU/VRAM, and available FFmpeg hardware encoders.
 * Accepts dependency injection options for deterministic cross-platform testing.
 *
 * @param {Object} [options]
 * @param {string} [options.platform]
 * @param {string} [options.arch]
 * @param {number} [options.cpus]
 * @param {number} [options.totalMemoryBytes]
 * @param {number} [options.freeMemoryBytes]
 * @param {string} [options.cpuModel]
 * @param {string} [options.ffmpegPath]
 * @param {Function} [options.runCommand]
 * @param {Function} [options.fsExists]
 * @param {Object} [options.env]
 * @returns {Object} Hardware profile object
 */
export function detectHardwareProfile(options = {}) {
  const platform = options.platform || os.platform();
  const osFamily = normalizeOsFamily(platform);
  const arch = options.arch || os.arch();
  const hostCpus = options.cpus === undefined ? os.cpus() : null;
  const cpuCores = typeof options.cpus === 'number'
    ? Math.max(1, options.cpus)
    : Math.max(1, Array.isArray(hostCpus) && hostCpus.length ? hostCpus.length : 1);
  const cpuModel = options.cpuModel || (Array.isArray(hostCpus) && hostCpus[0]?.model) || 'Unknown CPU';

  const totalMemoryBytes = typeof options.totalMemoryBytes === 'number'
    ? options.totalMemoryBytes
    : os.totalmem();
  const freeMemoryBytes = typeof options.freeMemoryBytes === 'number'
    ? options.freeMemoryBytes
    : os.freemem();

  const totalRamMB = Math.round(totalMemoryBytes / MB);
  const freeRamMB = Math.round(freeMemoryBytes / MB);
  const totalRamGB = Number((totalMemoryBytes / GB).toFixed(2));
  const freeRamGB = Number((freeMemoryBytes / GB).toFixed(2));

  const runCmd = options.runCommand || defaultRunCommand;
  const fsExists = options.fsExists || ((p) => fs.existsSync(p));
  const ffmpegPath = options.ffmpegPath || 'ffmpeg';

  // 1. Probe FFmpeg encoders
  const ffEncRes = runCmd(ffmpegPath, ['-hide_banner', '-encoders'], 5000);
  const ffmpegAvailable = Boolean(ffEncRes.ok);
  const encoderSet = parseFfmpegEncoders(ffEncRes.stdout);

  // 2. Probe NVIDIA GPU via nvidia-smi (Windows, Linux, legacy macOS)
  let gpus = [];
  const nvidiaRes = runCmd(
    'nvidia-smi',
    ['--query-gpu=name,memory.total,memory.free,driver_version', '--format=csv,noheader,nounits'],
    4000,
  );
  if (nvidiaRes.ok && nvidiaRes.stdout) {
    gpus = parseNvidiaSmiOutput(nvidiaRes.stdout);
  }

  // 3. OS-specific GPU & hardware encoder detection
  let vaapiDevices = [];
  if (osFamily === 'windows' && gpus.length === 0) {
    const psRes = runCmd(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        'Get-CimInstance Win32_VideoController | ForEach-Object { "$($_.Name)|$($_.AdapterRAM)" }',
      ],
      4000,
    );
    if (psRes.ok && psRes.stdout) {
      gpus = parseWindowsVideoControllers(psRes.stdout);
    }
  } else if (osFamily === 'macos' && gpus.length === 0) {
    const isAppleSilicon = arch === 'arm64' || /apple/i.test(cpuModel);
    gpus = [
      {
        vendor: isAppleSilicon ? 'apple' : 'intel',
        name: isAppleSilicon ? `Apple Silicon (${cpuModel})` : cpuModel,
        // Apple Silicon shares unified memory with GPU
        vramTotalMB: isAppleSilicon ? totalRamMB : 0,
        vramFreeMB: isAppleSilicon ? freeRamMB : null,
        vramGB: isAppleSilicon ? totalRamGB : 0,
        unifiedMemory: isAppleSilicon,
        driverVersion: null,
      },
    ];
  } else if (osFamily === 'linux') {
    for (const dev of ['/dev/dri/renderD128', '/dev/dri/renderD129']) {
      if (fsExists(dev)) {
        vaapiDevices.push(dev);
      }
    }
    if (gpus.length === 0) {
      const lspciRes = runCmd('lspci', ['-nn'], 3000);
      if (lspciRes.ok && lspciRes.stdout) {
        for (const line of lspciRes.stdout.split(/\r?\n/)) {
          if (/VGA compatible controller|3D controller|Display controller/i.test(line)) {
            const lower = line.toLowerCase();
            const vendor = lower.includes('nvidia')
              ? 'nvidia'
              : lower.includes('amd') || lower.includes('ati') || lower.includes('radeon')
                ? 'amd'
                : lower.includes('intel')
                  ? 'intel'
                  : 'unknown';
            gpus.push({
              vendor,
              name: line.replace(/^.*?:\s*/, '').trim(),
              vramTotalMB: 0,
              vramFreeMB: null,
              vramGB: 0,
              driverVersion: null,
            });
          }
        }
      }
    }
  }

  // Pick primary discrete GPU (prefer NVIDIA over integrated)
  const primaryGpu =
    gpus.find((g) => g.vendor === 'nvidia') ||
    gpus.find((g) => g.vendor === 'apple') ||
    gpus[0] ||
    {
      vendor: 'cpu',
      name: 'Software CPU Rasterizer',
      vramTotalMB: 0,
      vramFreeMB: null,
      vramGB: 0,
      driverVersion: null,
    };

  const probeEncoderUsable = (codecArgs) => {
    if (!ffmpegAvailable || options.skipEncoderProbe === true) return true;
    const probeRes = runCmd(
      ffmpegPath,
      [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=64x64:d=0.04',
        ...codecArgs,
        '-f',
        'null',
        '-',
      ],
      3000,
    );
    return Boolean(probeRes.ok);
  };

  const hasNvidia = gpus.some((g) => g.vendor === 'nvidia');
  const hasAppleVideoToolbox = osFamily === 'macos' && encoderSet.has('h264_videotoolbox');
  const hasNvenc =
    encoderSet.has('h264_nvenc') &&
    hasNvidia &&
    probeEncoderUsable(['-frames:v', '1', '-c:v', 'h264_nvenc']);
  const hasVaapiDevice = vaapiDevices.length > 0 || options.assumeVaapiDevice === true;
  const hasVaapi =
    osFamily === 'linux' &&
    encoderSet.has('h264_vaapi') &&
    hasVaapiDevice &&
    (options.assumeVaapiDevice === true ||
      options.skipEncoderProbe === true ||
      Boolean(
        ffmpegAvailable &&
          runCmd(
            ffmpegPath,
            [
              '-v',
              'error',
              '-vaapi_device',
              vaapiDevices[0],
              '-f',
              'lavfi',
              '-i',
              'color=c=black:s=64x64:d=0.04',
              '-vf',
              'format=nv12,hwupload',
              '-frames:v',
              '1',
              '-c:v',
              'h264_vaapi',
              '-f',
              'null',
              '-',
            ],
            3000,
          ).ok,
      ));
  const hasQsv = encoderSet.has('h264_qsv') && gpus.some((g) => g.vendor === 'intel');
  const hasAmf = encoderSet.has('h264_amf') && gpus.some((g) => g.vendor === 'amd');
  const hasLibx264 = encoderSet.has('libx264') || ffmpegAvailable;

  const vramMB = primaryGpu.vramTotalMB || 0;
  const lowVram = vramMB > 0 && vramMB <= 4096 && !primaryGpu.unifiedMemory;
  const lowRam = totalRamGB <= 8;

  const profile = {
    platform,
    osFamily,
    arch,
    cpuModel,
    cpuCores,
    totalRamMB,
    freeRamMB,
    totalRamGB,
    freeRamGB,
    gpus,
    primaryGpu,
    gpu: primaryGpu,
    vramMB,
    vramGB: primaryGpu.vramGB || 0,
    lowVram,
    lowRam,
    vaapiDevices,
    ffmpegAvailable,
    availableEncoders: Array.from(encoderSet).sort(),
    capabilities: {
      nvenc: hasNvenc,
      videotoolbox: hasAppleVideoToolbox,
      vaapi: hasVaapi,
      qsv: hasQsv,
      amf: hasAmf,
      libx264: hasLibx264,
    },
  };

  // Attach default recommendations so callers of detectHardwareProfile get an immediately actionable summary
  const selection = selectVideoEncoder(profile, 'auto');
  return {
    ...profile,
    recommendedEncoder: selection.codec,
    remotionConcurrency: selection.remotionConcurrency,
    recommendedOllamaModel: selection.recommendedOllamaModel,
  };
}

function computeRemotionConcurrency(profile) {
  const cores = Math.max(1, Number(profile?.cpuCores || 2));
  const vramMB = Number(profile?.vramMB ?? profile?.primaryGpu?.vramTotalMB ?? 0);
  const totalRamGB = Number(profile?.totalRamGB || 8);
  const unified = Boolean(profile?.primaryGpu?.unifiedMemory);

  // Strict low-VRAM / low-RAM safety cap: Dell G5 5587 (4GB GTX 1050 Ti) or <=8GB RAM hosts
  // run headless Chromium + FFmpeg reliably only at concurrency <= 2 to avoid OOM/GPU stalls.
  const isLowVramDiscrete = vramMB > 0 && vramMB <= 4096 && !unified;
  const isLowRam = totalRamGB <= 8.5;

  if (isLowVramDiscrete || isLowRam) {
    if (totalRamGB <= 4.5 || cores <= 2) return 1;
    return Math.min(2, Math.max(1, Math.floor(cores / 2)));
  }

  if (vramMB > 4096 && vramMB < 8192 && !unified) {
    return Math.min(4, Math.max(2, Math.floor(cores / 2)));
  }

  if (totalRamGB < 16) {
    return Math.min(4, Math.max(2, Math.floor(cores / 2)));
  }

  return Math.min(8, Math.max(2, Math.floor(cores * 0.75)));
}

function selectOllamaModels(profile) {
  const vramMB = Number(profile?.vramMB ?? profile?.primaryGpu?.vramTotalMB ?? 0);
  const totalRamGB = Number(profile?.totalRamGB || 8);
  const unified = Boolean(profile?.primaryGpu?.unifiedMemory);
  const effectiveVramMB = unified ? Math.round(totalRamGB * 1024 * 0.65) : vramMB;

  if (effectiveVramMB >= 8192) {
    return {
      recommendedOllamaModel: 'qwen2.5:14b',
      ollamaAlternatives: ['qwen2.5:14b', 'deepseek-r1:14b', 'deepseek-r1:7b'],
    };
  }

  if (effectiveVramMB > 4096 && effectiveVramMB < 8192) {
    return {
      recommendedOllamaModel: 'deepseek-r1:7b',
      ollamaAlternatives: ['deepseek-r1:7b', 'qwen2.5:7b', 'qwen2.5:3b'],
    };
  }

  // 4GB VRAM (e.g. GTX 1050 Ti) or low-RAM CPU
  if (vramMB > 0 && vramMB <= 4096) {
    return {
      recommendedOllamaModel: 'qwen2.5:3b',
      ollamaAlternatives: ['qwen2.5:3b', 'deepseek-r1:7b'],
    };
  }

  // CPU-only fallback
  if (totalRamGB >= 16) {
    return {
      recommendedOllamaModel: 'deepseek-r1:7b',
      ollamaAlternatives: ['deepseek-r1:7b', 'qwen2.5:3b'],
    };
  }

  return {
    recommendedOllamaModel: 'qwen2.5:3b',
    ollamaAlternatives: ['qwen2.5:3b', 'llama3.2:3b'],
  };
}

/**
 * Select the optimal FFmpeg video encoder, safe fallback args, Remotion concurrency,
 * and recommended local Ollama model for a detected hardware profile.
 *
 * @param {Object} profile - Result from detectHardwareProfile()
 * @param {string|Object} [preference='auto'] - 'auto' | 'nvenc' | 'videotoolbox' | 'vaapi' | 'libx264' | 'cpu' | options obj
 * @returns {Object} Encoder selection and tuning settings
 */
export function selectVideoEncoder(profile = {}, preference = 'auto') {
  const prefObj = typeof preference === 'string' ? { prefer: preference } : (preference || {});
  const prefer = String(prefObj.prefer || 'auto').toLowerCase();
  const caps = profile.capabilities || {};
  const available = new Set(profile.availableEncoders || []);
  const vramMB = Number(profile.vramMB ?? profile.primaryGpu?.vramTotalMB ?? 0);
  const lowVram = Boolean(profile.lowVram || (vramMB > 0 && vramMB <= 4096 && !profile.primaryGpu?.unifiedMemory));
  const lowRam = Boolean(profile.lowRam || Number(profile.totalRamGB || 16) <= 8.5);

  const fallbackCodec = 'libx264';
  const fallbackPreset = lowRam ? 'veryfast' : 'medium';
  const fallbackArgs = ['-c:v', 'libx264', '-preset', fallbackPreset, '-crf', '18', '-pix_fmt', 'yuv420p'];

  const remotionConcurrency = computeRemotionConcurrency(profile);
  const { recommendedOllamaModel, ollamaAlternatives } = selectOllamaModels(profile);

  const hasCapsObj = Boolean(profile && typeof profile === 'object' && 'capabilities' in profile && profile.capabilities);
  const canNvenc = hasCapsObj ? Boolean(caps.nvenc) : available.has('h264_nvenc');
  const canVideoToolbox = hasCapsObj
    ? Boolean(caps.videotoolbox)
    : (profile.osFamily === 'macos' && available.has('h264_videotoolbox'));
  const canVaapi = hasCapsObj
    ? Boolean(caps.vaapi)
    : (profile.osFamily === 'linux' && available.has('h264_vaapi') && (profile.vaapiDevices?.length || 0) > 0);
  const canQsv = hasCapsObj ? Boolean(caps.qsv) : available.has('h264_qsv');
  const canAmf = hasCapsObj ? Boolean(caps.amf) : available.has('h264_amf');

  let codec = fallbackCodec;
  let ffmpegArgs = [...fallbackArgs];
  let preInputArgs = [];
  let vfPrefix = null;
  let hardwareAccelerated = false;
  let notes = 'Software x264 CPU encoding (universal fallback).';

  const wantsCpu = prefer === 'cpu' || prefer === 'libx264' || prefer === 'x264';
  const wantsNvenc = prefer === 'nvenc' || prefer === 'h264_nvenc';
  const wantsVt = prefer === 'videotoolbox' || prefer === 'h264_videotoolbox';
  const wantsVaapi = prefer === 'vaapi' || prefer === 'h264_vaapi';
  const wantsQsv = prefer === 'qsv' || prefer === 'h264_qsv';
  const wantsAmf = prefer === 'amf' || prefer === 'h264_amf';

  if (!wantsCpu) {
    if ((wantsNvenc || prefer === 'auto') && canNvenc) {
      codec = 'h264_nvenc';
      hardwareAccelerated = true;
      // Portable NVENC flags compatible with GTX 1050 Ti (Pascal, 4GB VRAM) and modern RTX GPUs.
      // Avoids high-VRAM lookahead/multipass surfaces on <=4GB cards.
      ffmpegArgs = lowVram
        ? ['-c:v', 'h264_nvenc', '-preset', 'fast', '-cq', '21', '-b:v', '0', '-maxrate', '10M', '-bufsize', '14M', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'h264_nvenc', '-preset', 'fast', '-cq', '19', '-b:v', '0', '-maxrate', '18M', '-bufsize', '24M', '-pix_fmt', 'yuv420p'];
      notes = lowVram
        ? 'NVIDIA NVENC tuned for <=4GB VRAM (low-surface Pascal/Turing safe mode, libx264 fallback ready).'
        : 'NVIDIA NVENC hardware acceleration enabled.';
    } else if ((wantsVt || prefer === 'auto') && canVideoToolbox) {
      codec = 'h264_videotoolbox';
      hardwareAccelerated = true;
      ffmpegArgs = ['-c:v', 'h264_videotoolbox', '-q:v', '65', '-allow_sw', '1', '-pix_fmt', 'yuv420p'];
      notes = 'Apple VideoToolbox hardware H.264 acceleration enabled.';
    } else if ((wantsVaapi || prefer === 'auto') && canVaapi) {
      codec = 'h264_vaapi';
      hardwareAccelerated = true;
      const vaapiDevice = profile.vaapiDevices?.[0] || '/dev/dri/renderD128';
      preInputArgs = ['-vaapi_device', vaapiDevice];
      vfPrefix = 'format=nv12,hwupload';
      ffmpegArgs = ['-c:v', 'h264_vaapi', '-qp', '21'];
      notes = `Linux VAAPI hardware acceleration via ${vaapiDevice}.`;
    } else if ((wantsQsv || prefer === 'auto') && canQsv) {
      codec = 'h264_qsv';
      hardwareAccelerated = true;
      ffmpegArgs = ['-c:v', 'h264_qsv', '-global_quality', '21', '-pix_fmt', 'nv12'];
      notes = 'Intel Quick Sync (QSV) hardware acceleration enabled.';
    } else if ((wantsAmf || prefer === 'auto') && canAmf) {
      codec = 'h264_amf';
      hardwareAccelerated = true;
      ffmpegArgs = ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '20', '-qp_p', '22', '-pix_fmt', 'yuv420p'];
      notes = 'AMD AMF hardware acceleration enabled.';
    }
  }

  let profileTier = 'cpu';
  if (profile.primaryGpu?.vendor === 'apple') {
    profileTier = 'apple-silicon';
  } else if (lowVram) {
    profileTier = 'low-vram-gpu';
  } else if (vramMB >= 8192) {
    profileTier = 'high-gpu';
  } else if (vramMB > 4096) {
    profileTier = 'mid-gpu';
  } else if (lowRam) {
    profileTier = 'cpu-low-ram';
  }

  return {
    codec,
    hardwareAccelerated,
    ffmpegArgs,
    preInputArgs,
    vfPrefix,
    fallbackCodec,
    fallbackArgs,
    remotionConcurrency,
    recommendedOllamaModel,
    ollamaAlternatives,
    profileTier,
    notes,
  };
}

/**
 * Format a concise human-readable hardware summary for `emotion profile` / `emotion doctor`.
 * @param {Object} profile
 * @param {Object} [selection]
 * @returns {string}
 */
export function formatHardwareSummary(profile, selection = selectVideoEncoder(profile)) {
  const gpuLabel = profile.primaryGpu?.name
    ? `${profile.primaryGpu.name}${profile.vramMB ? ` (${profile.vramGB} GB VRAM)` : ''}`
    : 'CPU only';
  return [
    `OS: ${profile.osFamily} (${profile.platform}/${profile.arch})`,
    `CPU: ${profile.cpuCores} cores (${profile.cpuModel})`,
    `RAM: ${profile.totalRamGB} GB total / ${profile.freeRamGB} GB free`,
    `GPU: ${gpuLabel}`,
    `Encoder: ${selection.codec} (fallback: ${selection.fallbackCodec})`,
    `Remotion Concurrency: ${selection.remotionConcurrency}`,
    `Recommended Ollama Model: ${selection.recommendedOllamaModel}`,
    `Tier: ${selection.profileTier} — ${selection.notes}`,
  ].join('\n');
}
