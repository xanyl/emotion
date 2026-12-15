#!/usr/bin/env node
/**
 * Zero-dependency eMotion Local Studio Dashboard & HTTP Preview Server.
 * Serves:
 *  (a) Studio & Outbox Inspector (series.json, outbox/*, HTML5 Range video, thumbnails, QA contact sheets, storyboard expand)
 *  (b) Hardware & Voice Telemetry (GET /api/profile)
 *  (c) Interactive CharacterAvatar Rig, 13 Emotions & Preston Blair X, A-H Viseme Workbench
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {
  addEpisode,
  getStudioOverview,
  initSeries,
  inspectPathSecurity,
  resolveContainedPath,
  resolveStudioPaths,
} from '../packages/automation/src/index.mjs';
import {detectHardwareProfile, selectVideoEncoder} from '../packages/core/src/hardware.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>eMotion Local Studio Dashboard</title>
  <style>
    :root {
      --bg: #050811;
      --bg-elev: #0b1120;
      --card: #0f172a;
      --card-2: #111c33;
      --border: #1e293b;
      --border-hi: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-2: #818cf8;
      --green: #22c55e;
      --amber: #f59e0b;
      --rose: #f43f5e;
      --radius: 14px;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: radial-gradient(1200px 600px at 10% -10%, rgba(56,189,248,0.12), transparent 60%),
                  radial-gradient(900px 500px at 90% 0%, rgba(129,140,248,0.10), transparent 55%),
                  var(--bg);
      color: var(--text);
      min-height: 100vh;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      backdrop-filter: blur(12px);
      background: rgba(5, 8, 17, 0.88);
      border-bottom: 1px solid var(--border);
    }
    .topbar {
      max-width: 1380px;
      margin: 0 auto;
      padding: 14px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .logo {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: linear-gradient(135deg, #38bdf8, #818cf8);
      display: grid;
      place-items: center;
      font-weight: 900;
      color: #020617;
      font-size: 15px;
      box-shadow: 0 0 22px rgba(56,189,248,0.3);
    }
    .brand-title { font-size: 1.05rem; font-weight: 800; letter-spacing: -0.01em; }
    .brand-sub { font-size: 0.78rem; color: var(--muted); }
    .tabs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .tab-btn {
      cursor: pointer;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 14px;
      font-size: 0.86rem;
      font-weight: 700;
      background: var(--bg-elev);
      color: var(--muted);
      transition: all 0.15s ease;
    }
    .tab-btn:hover { color: var(--text); border-color: var(--border-hi); }
    .tab-btn.active {
      background: linear-gradient(135deg, rgba(56,189,248,0.22), rgba(129,140,248,0.22));
      border-color: var(--accent);
      color: var(--text);
    }
    .pill-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .pill {
      font-size: 0.74rem;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--muted);
    }
    .pill.ok { color: #86efac; border-color: rgba(34,197,94,0.35); background: rgba(34,197,94,0.1); }
    .pill.warn { color: #fcd34d; border-color: rgba(245,158,11,0.35); background: rgba(245,158,11,0.1); }
    .pill.fail { color: #fda4af; border-color: rgba(244,63,94,0.35); background: rgba(244,63,94,0.1); }
    .pill.accent { color: #7dd3fc; border-color: rgba(56,189,248,0.35); background: rgba(56,189,248,0.1); }

    main {
      max-width: 1380px;
      margin: 0 auto;
      padding: 20px;
    }
    .view { display: none; }
    .view.active { display: block; }

    .grid-studio {
      display: grid;
      grid-template-columns: 420px 1fr;
      gap: 20px;
      align-items: start;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 16px;
    }
    .grid-workbench {
      display: grid;
      grid-template-columns: 1fr 380px;
      gap: 20px;
      align-items: start;
    }
    @media (max-width: 980px) {
      .grid-studio, .grid-workbench { grid-template-columns: 1fr; }
    }

    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    h2 { margin: 0; font-size: 1rem; font-weight: 800; }
    h3 { margin: 0; font-size: 0.9rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    p { margin: 0; color: var(--muted); font-size: 0.88rem; line-height: 1.45; }

    label {
      font-size: 0.8rem;
      color: var(--muted);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-weight: 600;
    }
    input[type="text"], textarea, select {
      width: 100%;
      padding: 9px 11px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: #020617;
      color: var(--text);
      font-size: 0.88rem;
      font-family: inherit;
    }
    input[type="range"] { width: 100%; accent-color: var(--accent); }
    textarea { resize: vertical; min-height: 62px; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .btn {
      cursor: pointer;
      border: 1px solid var(--border-hi);
      border-radius: 9px;
      padding: 8px 13px;
      font-size: 0.84rem;
      font-weight: 700;
      background: #1e293b;
      color: var(--text);
      transition: all 0.14s ease;
    }
    .btn:hover { border-color: var(--accent); }
    .btn.primary { background: var(--accent); color: #020617; border-color: var(--accent); }
    .btn.secondary { background: rgba(129,140,248,0.18); border-color: rgba(129,140,248,0.45); color: #c7d2fe; }
    .btn.active { background: var(--accent); color: #020617; border-color: var(--accent); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }

    .list { display: flex; flex-direction: column; gap: 8px; max-height: 360px; overflow-y: auto; }
    .ep-item {
      border: 1px solid var(--border);
      background: var(--bg-elev);
      border-radius: 10px;
      padding: 10px 12px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 0.15s ease;
    }
    .ep-item:hover, .ep-item.selected { border-color: var(--accent); background: #0f1b33; }
    .ep-title { font-weight: 700; font-size: 0.9rem; }
    .ep-meta { font-size: 0.78rem; color: var(--muted); display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }

    .media-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
    }
    .media-box {
      background: #020617;
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .media-box video, .media-box img {
      width: 100%;
      border-radius: 8px;
      background: #000;
      max-height: 320px;
      object-fit: contain;
    }
    .empty-box {
      padding: 24px 12px;
      text-align: center;
      color: var(--muted);
      font-size: 0.82rem;
      border: 1px dashed var(--border);
      border-radius: 8px;
    }
    pre {
      margin: 0;
      padding: 12px;
      background: #020617;
      border: 1px solid var(--border);
      border-radius: 10px;
      color: #cbd5e1;
      font-family: var(--mono);
      font-size: 0.76rem;
      overflow: auto;
      max-height: 360px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .scene-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 10px;
    }
    .scene-card {
      background: #020617;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .kv-table { display: grid; grid-template-columns: 165px 1fr; gap: 8px 12px; font-size: 0.85rem; }
    .kv-k { color: var(--muted); font-weight: 600; }
    .kv-v { color: var(--text); font-family: var(--mono); font-size: 0.82rem; word-break: break-word; }

    canvas#cv {
      background: radial-gradient(circle at 50% 42%, #0f172a, #020617 75%);
      border-radius: 12px;
      border: 1px solid var(--border);
      width: 100%;
      max-width: 640px;
      height: auto;
    }
    .chip-grid { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip {
      cursor: pointer;
      border: 1px solid var(--border);
      background: #020617;
      color: var(--muted);
      border-radius: 8px;
      padding: 5px 9px;
      font-size: 0.78rem;
      font-weight: 700;
    }
    .chip.active { background: var(--accent); color: #020617; border-color: var(--accent); }
    .msg { font-size: 0.82rem; min-height: 18px; color: var(--accent); }
    .msg.err { color: var(--rose); }
  </style>
</head>
<body>
  <header>
    <div class="topbar">
      <div class="brand">
        <div class="logo">eM</div>
        <div>
          <div class="brand-title">eMotion Local Studio Dashboard</div>
          <div class="brand-sub" id="topPaths">Loading studio paths...</div>
        </div>
      </div>
      <div class="tabs" role="tablist">
        <button class="tab-btn active" data-tab="studio">Studio &amp; Outbox Inspector</button>
        <button class="tab-btn" data-tab="telemetry">Hardware &amp; Voice Telemetry</button>
        <button class="tab-btn" data-tab="workbench">Rig, Emotion &amp; Viseme Workbench</button>
      </div>
      <div class="pill-bar">
        <span class="pill ok">127.0.0.1 Local-Only</span>
        <button class="btn" id="refreshAllBtn" type="button">Refresh</button>
      </div>
    </div>
  </header>

  <main>
    <!-- TAB A: Studio & Outbox Inspector -->
    <section class="view active" id="tab-studio">
      <div class="grid-studio">
        <div style="display:flex;flex-direction:column;gap:16px;">
          <div class="card">
            <div class="card-header">
              <h2>Curated Series Queue</h2>
              <span class="pill accent" id="seriesCounts">0 episodes</span>
            </div>
            <p id="seriesMetaText">Inspecting series.json...</p>

            <div id="initSeriesPanel" style="display:none;border:1px dashed var(--border-hi);padding:12px;border-radius:10px;gap:10px;flex-direction:column;">
              <div style="font-size:0.84rem;font-weight:700;">No series.json found yet — initialize one:</div>
              <label>Series Name <input id="initName" type="text" value="Tech Explained" /></label>
              <label>Cast (comma-separated) <input id="initCast" type="text" value="nova,atlas" /></label>
              <button class="btn primary" id="initSeriesBtn" type="button">Initialize series.json</button>
            </div>

            <form id="addEpisodeForm" style="display:flex;flex-direction:column;gap:10px;">
              <label>Prompt (2+ words or full brief)
                <textarea id="epPrompt" placeholder="e.g. black holes, why rockets use stages, transformer attention"></textarea>
              </label>
              <div class="row">
                <label style="flex:1;min-width:140px;">Optional Title
                  <input id="epTitle" type="text" placeholder="Auto from prompt" />
                </label>
                <label style="width:120px;">Speaker
                  <select id="epSpeaker">
                    <option value="">Series default</option>
                    <option value="nova">nova</option>
                    <option value="atlas">atlas</option>
                    <option value="narrator">narrator</option>
                    <option value="sage">sage</option>
                    <option value="spark">spark</option>
                  </select>
                </label>
              </div>
              <div class="row">
                <button class="btn primary" id="addEpBtn" type="submit">Add Episode</button>
                <button class="btn secondary" id="expandPreviewBtn" type="button">Preview Storyboard JSON</button>
              </div>
              <div class="msg" id="studioMsg"></div>
            </form>

            <h3>Series Episodes</h3>
            <div class="list" id="seriesList"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2>Outbox Artifacts</h2>
              <span class="pill accent" id="outboxCount">0 folders</span>
            </div>
            <div class="list" id="outboxList"></div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px;">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 id="inspectorTitle">Episode &amp; Storyboard Inspector</h2>
                <p id="inspectorSub">Select an outbox episode on the left or preview a prompt expansion.</p>
              </div>
              <div class="pill-bar" id="inspectorBadges"></div>
            </div>

            <div class="media-grid">
              <div class="media-box">
                <h3>Main Render (16:9 · Range-enabled)</h3>
                <div id="video16Box"><div class="empty-box">No final-16x9.mp4 selected</div></div>
              </div>
              <div class="media-box">
                <h3>Native Short (9:16 · Range-enabled)</h3>
                <div id="video9Box"><div class="empty-box">No short-9x16.mp4 selected</div></div>
              </div>
            </div>

            <div class="media-grid">
              <div class="media-box">
                <h3>YouTube Thumbnail (1280x720)</h3>
                <div id="thumbBox"><div class="empty-box">No thumbnail.png</div></div>
              </div>
              <div class="media-box">
                <h3>QA Contact Sheet</h3>
                <div id="contactBox"><div class="empty-box">No qa/contact-sheet.png</div></div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2>YouTube Metadata (youtube-metadata.json)</h2>
              <span class="pill" id="ytMetaBadge">Not loaded</span>
            </div>
            <div id="ytMetaSummary"></div>
            <pre id="ytMetaJson">{}</pre>
          </div>

          <div class="card">
            <div class="card-header">
              <h2>Retention Storyboard Manifest</h2>
              <span class="pill accent" id="storyboardBadge">0 scenes</span>
            </div>
            <div class="scene-grid" id="storyboardCards"></div>
            <pre id="storyboardJson">{}</pre>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB B: Hardware & Voice Telemetry -->
    <section class="view" id="tab-telemetry">
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <h2>Hardware, FFmpeg &amp; Local LLM Telemetry</h2>
            <p>Live detection via <code>GET /api/profile</code> (zero paid APIs).</p>
          </div>
          <div class="row">
            <span class="pill" id="safetyModePill">Checking VRAM...</span>
            <button class="btn" id="refreshProfileBtn" type="button">Re-probe Hardware</button>
          </div>
        </div>
      </div>
      <div class="grid-2" id="telemetryCards"></div>
    </section>

    <!-- TAB C: Rig, Emotion & Viseme Workbench -->
    <section class="view" id="tab-workbench">
      <div class="grid-workbench">
        <div class="card" style="align-items:center;">
          <div class="card-header" style="width:100%;">
            <h2>CharacterAvatar Live Stage</h2>
            <div class="row">
              <button class="btn" id="autoTalkBtn" type="button">Auto Lip-Sync: Off</button>
              <span class="pill accent" id="wbStatePill">nova · excited · D</span>
            </div>
          </div>
          <canvas id="cv" width="640" height="440"></canvas>
          <p id="wbStatus"></p>
        </div>

        <div class="card">
          <h2>Rig Controls</h2>
          <label>Character Preset
            <div class="row" id="charBtns">
              <button class="btn active" data-char="nova" type="button">Nova (Lead)</button>
              <button class="btn" data-char="chalk" type="button">Chalk (Atlas)</button>
              <button class="btn" data-char="bit" type="button">Bit (Spark)</button>
            </div>
          </label>

          <label>13 Expressive Emotions
            <div class="chip-grid" id="emotionChips"></div>
          </label>

          <label>Preston Blair Visemes (X, A-H)
            <div class="chip-grid" id="visemeBtns"></div>
          </label>

          <label>Mouth Open (<span id="openVal">0.68</span>)
            <input id="mouthOpen" type="range" min="0" max="1" step="0.02" value="0.68" />
          </label>

          <div class="media-box">
            <h3>Active Phoneme Mapping</h3>
            <div id="visemeHint" style="font-size:0.84rem;color:var(--text);">D — Wide Open Vowel (AA, AI, AY)</div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <script>
    (function () {
      const EMOTIONS = [
        'neutral', 'happy', 'excited', 'warm', 'curious', 'sad', 'angry',
        'dramatic', 'surprised', 'skeptical', 'whisper', 'thinking', 'worried'
      ];
      const VISEMES = [
        { code: 'X', hint: 'Rest / Silence' },
        { code: 'A', hint: 'Pressed Bilabial (M, B, P)' },
        { code: 'B', hint: 'Consonant / Sibilant (K, S, T, D, N)' },
        { code: 'C', hint: 'Mid Open Vowel (EH, AE, IY)' },
        { code: 'D', hint: 'Wide Open Vowel (AA, AI, AY)' },
        { code: 'E', hint: 'Rounded Vowel (O, AO, ER)' },
        { code: 'F', hint: 'Tight Pucker (U, OO, W, Q)' },
        { code: 'G', hint: 'Labiodental Lip Bite (F, V)' },
        { code: 'H', hint: 'Alveolar Tongue (L, TH)' }
      ];

      const CHAR_PALETTES = {
        nova: { skin: '#FDE2C8', hair: '#1E293B', outfit: '#0EA5E9', accent: '#38BDF8', stroke: '#0F172A' },
        chalk: { skin: '#F8FAFC', hair: '#334155', outfit: '#8B5CF6', accent: '#A78BFA', stroke: '#1E293B' },
        bit: { skin: '#CBD5E1', hair: '#0F172A', outfit: '#10B981', accent: '#34D399', stroke: '#064E3B' }
      };

      const EMOTION_POSES = {
        neutral:   { browL: 0,   browR: 0,   browY: 0,   eyeY: 1.00, pupX: 0,  pupY: 0,  smile: 0.12, tilt: 0,   aura: '#38BDF8', blush: 0.0, badge: '' },
        happy:     { browL: -6,  browR: 6,   browY: -4,  eyeY: 0.92, pupX: 0,  pupY: -1, smile: 0.85, tilt: -2,  aura: '#22C55E', blush: 0.5, badge: 'happy' },
        excited:   { browL: -10, browR: 10,  browY: -8,  eyeY: 1.15, pupX: 0,  pupY: -2, smile: 1.00, tilt: -3,  aura: '#38BDF8', blush: 0.65, badge: '!' },
        warm:      { browL: -5,  browR: 5,   browY: -3,  eyeY: 0.94, pupX: 0,  pupY: 0,  smile: 0.70, tilt: 3,   aura: '#FB923C', blush: 0.45, badge: 'warm' },
        curious:   { browL: -9,  browR: 3,   browY: -6,  eyeY: 1.08, pupX: 3,  pupY: -2, smile: 0.25, tilt: 6,   aura: '#2DD4BF', blush: 0.0, badge: '?' },
        sad:       { browL: -12, browR: 12,  browY: 3,   eyeY: 0.76, pupX: 0,  pupY: 3,  smile: -0.75, tilt: -4, aura: '#60A5FA', blush: 0.0, badge: '' },
        angry:     { browL: 16,  browR: -16, browY: 5,   eyeY: 0.80, pupX: 0,  pupY: 0,  smile: -0.82, tilt: 2,  aura: '#F43F5E', blush: 0.3, badge: '!' },
        dramatic:  { browL: 12,  browR: -12, browY: 2,   eyeY: 1.10, pupX: 0,  pupY: 0,  smile: -0.25, tilt: -3, aura: '#E11D48', blush: 0.0, badge: 'DRAMATIC' },
        surprised: { browL: -12, browR: 12,  browY: -11, eyeY: 1.28, pupX: 0,  pupY: 0,  smile: 0.05, tilt: 1,   aura: '#FACC15', blush: 0.1, badge: '?!' },
        skeptical: { browL: 10,  browR: -8,  browY: -2,  eyeY: 0.74, pupX: 3,  pupY: 0,  smile: -0.30, tilt: -4, aura: '#FB923C', blush: 0.0, badge: '...' },
        whisper:   { browL: -4,  browR: 4,   browY: -2,  eyeY: 0.85, pupX: 2,  pupY: 1,  smile: 0.15, tilt: 4,   aura: '#94A3B8', blush: 0.1, badge: 'shh' },
        thinking:  { browL: -5,  browR: 8,   browY: -3,  eyeY: 0.88, pupX: 4,  pupY: -3, smile: -0.10, tilt: 5,  aura: '#A855F7', blush: 0.0, badge: '...' },
        worried:   { browL: -13, browR: 13,  browY: -1,  eyeY: 1.05, pupX: -2, pupY: 2,  smile: -0.58, tilt: -3, aura: '#F59E0B', blush: 0.1, badge: '' }
      };

      const state = {
        studio: null,
        selectedFolder: null,
        expandedManifest: null,
        profileData: null,
        wb: { char: 'nova', emotion: 'excited', viseme: 'D', mouthOpen: 0.68, autoTalk: false, frame: 0 }
      };

      function esc(val) {
        return String(val == null ? '' : val)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      async function apiJson(url, opts) {
        const res = await fetch(url, opts);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || ('HTTP ' + res.status));
        }
        return data;
      }

      // Tabs
      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.getAttribute('data-tab');
          document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
          document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'tab-' + target));
          if (target === 'telemetry' && !state.profileData) loadProfile();
        });
      });

      function renderStoryboard(manifest, sourceLabel) {
        const cards = document.getElementById('storyboardCards');
        const pre = document.getElementById('storyboardJson');
        const badge = document.getElementById('storyboardBadge');
        if (!manifest) {
          cards.innerHTML = '';
          pre.textContent = '{}';
          badge.textContent = '0 scenes';
          return;
        }
        const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
        badge.textContent = scenes.length + ' scenes · ' + (sourceLabel || manifest.ratio || '16:9');
        cards.innerHTML = scenes.map((sc, idx) => {
          const arch = sc.archetype || sc.engine || 'scene';
          const extra = sc.formula ? ('Formula: ' + sc.formula)
            : Array.isArray(sc.nodes) ? ('Nodes: ' + sc.nodes.length)
            : sc.statValue ? ('Stat: ' + sc.statValue) : '';
          return '<div class="scene-card">'
            + '<div class="row" style="justify-content:space-between;">'
            + '<span class="pill accent">#' + (idx + 1) + ' ' + esc(arch) + '</span>'
            + '<span style="font-size:0.74rem;color:var(--muted);">' + esc(sc.emotion || 'neutral') + '</span>'
            + '</div>'
            + '<div style="font-weight:700;font-size:0.86rem;">' + esc(sc.title || sc.id) + '</div>'
            + '<div style="font-size:0.8rem;color:var(--muted);">' + esc(sc.text || sc.subtitle || '') + '</div>'
            + (extra ? '<div style="font-size:0.74rem;color:#93c5fd;font-family:var(--mono);">' + esc(extra) + '</div>' : '')
            + '</div>';
        }).join('');
        pre.textContent = JSON.stringify(manifest, null, 2);
      }

      function renderInspector(ep) {
        const titleEl = document.getElementById('inspectorTitle');
        const subEl = document.getElementById('inspectorSub');
        const badgesEl = document.getElementById('inspectorBadges');
        const v16 = document.getElementById('video16Box');
        const v9 = document.getElementById('video9Box');
        const thumb = document.getElementById('thumbBox');
        const contact = document.getElementById('contactBox');
        const ytSummary = document.getElementById('ytMetaSummary');
        const ytJson = document.getElementById('ytMetaJson');
        const ytBadge = document.getElementById('ytMetaBadge');

        if (!ep) {
          titleEl.textContent = 'Episode & Storyboard Inspector';
          subEl.textContent = 'Select an outbox episode or preview a prompt expansion.';
          badgesEl.innerHTML = '';
          v16.innerHTML = '<div class="empty-box">No final-16x9.mp4 selected</div>';
          v9.innerHTML = '<div class="empty-box">No short-9x16.mp4 selected</div>';
          thumb.innerHTML = '<div class="empty-box">No thumbnail.png</div>';
          contact.innerHTML = '<div class="empty-box">No qa/contact-sheet.png</div>';
          ytSummary.innerHTML = '';
          ytJson.textContent = '{}';
          ytBadge.textContent = 'Not loaded';
          return;
        }

        titleEl.textContent = ep.title || ep.folder;
        subEl.textContent = 'Folder: ' + ep.folder + (ep.subtitle ? ' · ' + ep.subtitle : '');
        const qaClass = ep.qa ? (ep.qa.passed ? 'ok' : 'fail') : '';
        badgesEl.innerHTML = [
          '<span class="pill accent">' + esc(ep.ratio || '16:9') + ' @ ' + esc(ep.fps || 30) + 'fps</span>',
          '<span class="pill">' + esc(ep.engine || 'remotion') + '</span>',
          ep.qa ? '<span class="pill ' + qaClass + '">QA: ' + (ep.qa.passed ? 'PASS' : 'FAIL') + '</span>' : ''
        ].join('');

        const arts = ep.artifacts || {};
        v16.innerHTML = arts.video16x9 && arts.video16x9.exists
          ? '<video controls preload="metadata" src="' + esc(arts.video16x9.url) + '"></video>'
          : '<div class="empty-box">No final-16x9.mp4 found</div>';
        v9.innerHTML = arts.short9x16 && arts.short9x16.exists
          ? '<video controls preload="metadata" src="' + esc(arts.short9x16.url) + '"></video>'
          : '<div class="empty-box">No short-9x16.mp4 found</div>';
        thumb.innerHTML = arts.thumbnail && arts.thumbnail.exists
          ? '<img alt="Thumbnail" src="' + esc(arts.thumbnail.url) + '" />'
          : '<div class="empty-box">No thumbnail.png found</div>';
        contact.innerHTML = arts.contactSheet && arts.contactSheet.exists
          ? '<img alt="QA Contact Sheet" src="' + esc(arts.contactSheet.url) + '" />'
          : '<div class="empty-box">No qa/contact-sheet.png found</div>';

        if (ep.youtubeMetadata) {
          ytBadge.textContent = 'youtube-metadata.json';
          const md = ep.youtubeMetadata;
          const tags = Array.isArray(md.tags) ? md.tags.slice(0, 8).join(', ') : '';
          ytSummary.innerHTML = '<div class="kv-table">'
            + '<div class="kv-k">Primary Title</div><div class="kv-v">' + esc(md.title || (md.titles && md.titles[0]) || '') + '</div>'
            + '<div class="kv-k">Pinned Comment</div><div class="kv-v">' + esc(md.pinnedComment || '') + '</div>'
            + '<div class="kv-k">Top Tags</div><div class="kv-v">' + esc(tags) + '</div>'
            + '</div>';
          ytJson.textContent = JSON.stringify(md, null, 2);
        } else {
          ytBadge.textContent = 'Missing';
          ytSummary.innerHTML = '';
          ytJson.textContent = '{}';
        }

        if (ep.manifest) {
          renderStoryboard(ep.manifest, ep.folder);
        } else {
          renderStoryboard(state.expandedManifest, 'Expanded Preview');
        }
      }

      function renderStudio() {
        const data = state.studio;
        if (!data) return;
        const series = data.series;
        const outbox = data.outbox;

        document.getElementById('topPaths').textContent =
          'Series: ' + series.seriesPath + '  |  Outbox: ' + outbox.outboxDir;

        const sum = series.summary || { total: 0, pending: 0, done: 0, failed: 0 };
        document.getElementById('seriesCounts').textContent =
          sum.total + ' total · ' + sum.pending + ' pending · ' + sum.done + ' done · ' + sum.failed + ' failed';

        document.getElementById('initSeriesPanel').style.display = series.exists ? 'none' : 'flex';
        document.getElementById('seriesMetaText').textContent = series.exists
          ? (series.seriesName + ' · Cast: ' + (series.cast || []).join(', ') + ' · ' + series.ratio + ' · ' + series.engine)
          : 'Series file not created yet. Adding an episode will auto-initialize series.json.';

        const seriesList = document.getElementById('seriesList');
        if (!series.episodes || series.episodes.length === 0) {
          seriesList.innerHTML = '<div class="empty-box">No episodes queued yet.</div>';
        } else {
          seriesList.innerHTML = series.episodes.map((ep) => {
            const st = String(ep.status || 'pending').toLowerCase();
            const pillCls = st === 'done' ? 'ok' : st === 'failed' ? 'fail' : 'warn';
            return '<div class="ep-item" data-folder="' + esc(ep.outboxFolder || '') + '">'
              + '<div class="row" style="justify-content:space-between;">'
              + '<span class="ep-title">#' + esc(ep.number) + ' ' + esc(ep.title || ep.prompt) + '</span>'
              + '<span class="pill ' + pillCls + '">' + esc(st) + '</span>'
              + '</div>'
              + '<div class="ep-meta"><span>Prompt: ' + esc(ep.prompt) + '</span></div>'
              + (ep.error ? '<div style="font-size:0.76rem;color:var(--rose);">' + esc(ep.error) + '</div>' : '')
              + '</div>';
          }).join('');
          seriesList.querySelectorAll('.ep-item').forEach((el) => {
            el.addEventListener('click', () => {
              const f = el.getAttribute('data-folder');
              if (!f) return;
              const match = (outbox.episodes || []).find((x) => x.folder === f);
              if (match) {
                state.selectedFolder = match.folder;
                renderOutboxList();
                renderInspector(match);
              }
            });
          });
        }

        renderOutboxList();

        if (state.selectedFolder) {
          const found = (outbox.episodes || []).find((e) => e.folder === state.selectedFolder);
          if (found) renderInspector(found);
        } else if (outbox.episodes && outbox.episodes.length > 0) {
          state.selectedFolder = outbox.episodes[0].folder;
          renderOutboxList();
          renderInspector(outbox.episodes[0]);
        }
      }

      function renderOutboxList() {
        const outbox = state.studio && state.studio.outbox ? state.studio.outbox : { episodes: [] };
        document.getElementById('outboxCount').textContent = (outbox.episodes.length) + ' folders';
        const outboxList = document.getElementById('outboxList');
        if (outbox.episodes.length === 0) {
          outboxList.innerHTML = '<div class="empty-box">Outbox directory has no rendered episode folders yet.</div>';
          return;
        }
        outboxList.innerHTML = outbox.episodes.map((ep) => {
          const a = ep.artifacts || {};
          const flags = [
            a.video16x9 && a.video16x9.exists ? '16:9' : null,
            a.short9x16 && a.short9x16.exists ? '9:16' : null,
            a.thumbnail && a.thumbnail.exists ? 'Thumb' : null,
            a.contactSheet && a.contactSheet.exists ? 'QA' : null,
            a.metadataJson && a.metadataJson.exists ? 'SEO' : null
          ].filter(Boolean);
          const sel = state.selectedFolder === ep.folder ? ' selected' : '';
          return '<div class="ep-item' + sel + '" data-outbox-folder="' + esc(ep.folder) + '">'
            + '<div class="ep-title">' + esc(ep.title) + '</div>'
            + '<div class="ep-meta"><span>' + esc(ep.folder) + '</span><span>' + esc(flags.join(' · ') || 'manifest only') + '</span></div>'
            + '</div>';
        }).join('');
        outboxList.querySelectorAll('[data-outbox-folder]').forEach((el) => {
          el.addEventListener('click', () => {
            const folder = el.getAttribute('data-outbox-folder');
            const match = outbox.episodes.find((e) => e.folder === folder);
            if (match) {
              state.selectedFolder = folder;
              renderOutboxList();
              renderInspector(match);
            }
          });
        });
      }

      async function loadStudio() {
        try {
          state.studio = await apiJson('/api/studio');
          renderStudio();
        } catch (err) {
          document.getElementById('studioMsg').textContent = 'Failed to load studio: ' + err.message;
          document.getElementById('studioMsg').classList.add('err');
        }
      }

      async function loadProfile() {
        try {
          const data = await apiJson('/api/profile');
          state.profileData = data;
          const t = data.telemetry || {};
          const safetyPill = document.getElementById('safetyModePill');
          if (t.lowVramSafetyMode) {
            safetyPill.className = 'pill warn';
            safetyPill.textContent = 'Dell G5 / <=4GB VRAM Safety Mode ACTIVE (Concurrency <= 2)';
          } else {
            safetyPill.className = 'pill ok';
            safetyPill.textContent = 'Tier: ' + (t.profileTier || 'standard') + ' · Concurrency: ' + (t.remotionConcurrency || 2);
          }

          const cards = document.getElementById('telemetryCards');
          cards.innerHTML = ''
            + '<div class="card"><h3>Host &amp; Compute</h3><div class="kv-table">'
            + '<div class="kv-k">Operating System</div><div class="kv-v">' + esc(t.os) + '</div>'
            + '<div class="kv-k">CPU</div><div class="kv-v">' + esc(t.cpuCores + ' cores · ' + t.cpuModel) + '</div>'
            + '<div class="kv-k">Memory</div><div class="kv-v">' + esc(t.totalRamGB + ' GB total / ' + t.freeRamGB + ' GB free') + '</div>'
            + '<div class="kv-k">GPU / VRAM</div><div class="kv-v">' + esc((t.gpu && t.gpu.name ? t.gpu.name : 'CPU') + ' (' + t.vramGB + ' GB / ' + t.vramMB + ' MB)') + '</div>'
            + '</div></div>'

            + '<div class="card"><h3>FFmpeg &amp; Concurrency Safety</h3><div class="kv-table">'
            + '<div class="kv-k">Selected Encoder</div><div class="kv-v">' + esc(t.encoder) + (t.hardwareAccelerated ? ' (Hardware)' : ' (Software)') + '</div>'
            + '<div class="kv-k">Fallback Encoder</div><div class="kv-v">' + esc(t.fallbackEncoder) + '</div>'
            + '<div class="kv-k">Remotion Cap</div><div class="kv-v">' + esc(t.remotionConcurrency) + ' workers</div>'
            + '<div class="kv-k">4GB Safety Mode</div><div class="kv-v">' + esc(t.lowVramSafetyMode ? 'ACTIVE (<=4GB GTX 1050 Ti / Dell G5 5587 cap)' : 'Standby (' + (t.safetyCapReason || 'headroom ok') + ')') + '</div>'
            + '<div class="kv-k">Tuning Notes</div><div class="kv-v">' + esc(t.notes) + '</div>'
            + '</div></div>'

            + '<div class="card"><h3>Local Ollama &amp; Director LLM</h3><div class="kv-table">'
            + '<div class="kv-k">Recommended Model</div><div class="kv-v">' + esc(t.recommendedOllamaModel) + '</div>'
            + '<div class="kv-k">Alternatives</div><div class="kv-v">' + esc((t.ollamaAlternatives || []).join(', ')) + '</div>'
            + '<div class="kv-k">Profile Tier</div><div class="kv-v">' + esc(t.profileTier) + '</div>'
            + '</div></div>'

            + '<div class="card"><h3>Offline Neural Voices Cache</h3><div class="kv-table">'
            + '<div class="kv-k">Voice Cache Dir</div><div class="kv-v">' + esc(t.voices && t.voices.cacheDir) + '</div>'
            + '<div class="kv-k">Cached Models</div><div class="kv-v">' + esc((t.voices && t.voices.cachedModels && t.voices.cachedModels.length) ? t.voices.cachedModels.join(', ') : 'None cached yet (run: emotion setup-voices)') + '</div>'
            + '<div class="kv-k">Fallback Chain</div><div class="kv-v">Kokoro-ONNX v1.0 -> Piper ONNX -> macOS say / Windows SAPI -> espeak-ng</div>'
            + '</div></div>';
        } catch (err) {
          document.getElementById('telemetryCards').innerHTML = '<div class="card"><p style="color:var(--rose);">' + esc(err.message) + '</p></div>';
        }
      }

      document.getElementById('refreshAllBtn').addEventListener('click', () => { loadStudio(); loadProfile(); });
      document.getElementById('refreshProfileBtn').addEventListener('click', loadProfile);

      document.getElementById('initSeriesBtn').addEventListener('click', async () => {
        const msg = document.getElementById('studioMsg');
        msg.classList.remove('err');
        try {
          await apiJson('/api/series/init', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              seriesName: document.getElementById('initName').value.trim() || 'eMotion Series',
              cast: document.getElementById('initCast').value.trim() || 'nova,atlas'
            })
          });
          msg.textContent = 'Initialized series.json';
          await loadStudio();
        } catch (err) {
          msg.textContent = err.message;
          msg.classList.add('err');
        }
      });

      document.getElementById('addEpisodeForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const msg = document.getElementById('studioMsg');
        msg.classList.remove('err');
        const prompt = document.getElementById('epPrompt').value.trim();
        if (!prompt) {
          msg.textContent = 'Please enter a prompt first.';
          msg.classList.add('err');
          return;
        }
        try {
          const res = await apiJson('/api/series/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt,
              title: document.getElementById('epTitle').value.trim() || undefined,
              speaker: document.getElementById('epSpeaker').value || undefined
            })
          });
          msg.textContent = 'Added ' + (res.episode && res.episode.id) + ': ' + (res.episode && res.episode.title);
          document.getElementById('epPrompt').value = '';
          document.getElementById('epTitle').value = '';
          await loadStudio();
        } catch (err) {
          msg.textContent = err.message;
          msg.classList.add('err');
        }
      });

      document.getElementById('expandPreviewBtn').addEventListener('click', async () => {
        const msg = document.getElementById('studioMsg');
        msg.classList.remove('err');
        const prompt = document.getElementById('epPrompt').value.trim();
        if (!prompt) {
          msg.textContent = 'Enter a prompt to preview storyboard expansion.';
          msg.classList.add('err');
          return;
        }
        msg.textContent = 'Expanding prompt into retention manifest...';
        try {
          const res = await apiJson('/api/expand', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt })
          });
          state.expandedManifest = res.manifest;
          renderStoryboard(res.manifest, 'Live Storyboard Preview');
          msg.textContent = 'Expanded "' + prompt + '" into ' + (res.manifest.scenes ? res.manifest.scenes.length : 0) + ' scenes.';
        } catch (err) {
          msg.textContent = err.message;
          msg.classList.add('err');
        }
      });

      // Workbench controls
      const emoWrap = document.getElementById('emotionChips');
      EMOTIONS.forEach((emo) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (emo === state.wb.emotion ? ' active' : '');
        b.textContent = emo;
        b.addEventListener('click', () => {
          state.wb.emotion = emo;
          emoWrap.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.textContent === emo));
          updateWbPill();
        });
        emoWrap.appendChild(b);
      });

      const vWrap = document.getElementById('visemeBtns');
      VISEMES.forEach((v) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (v.code === state.wb.viseme ? ' active' : '');
        b.textContent = v.code;
        b.title = v.hint;
        b.addEventListener('click', () => {
          state.wb.viseme = v.code;
          vWrap.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.textContent === v.code));
          document.getElementById('visemeHint').textContent = v.code + ' — ' + v.hint;
          updateWbPill();
        });
        vWrap.appendChild(b);
      });

      document.querySelectorAll('#charBtns [data-char]').forEach((b) => {
        b.addEventListener('click', () => {
          state.wb.char = b.getAttribute('data-char');
          document.querySelectorAll('#charBtns [data-char]').forEach((x) => x.classList.toggle('active', x === b));
          updateWbPill();
        });
      });

      document.getElementById('mouthOpen').addEventListener('input', (e) => {
        state.wb.mouthOpen = Number(e.target.value);
        document.getElementById('openVal').textContent = state.wb.mouthOpen.toFixed(2);
        updateWbPill();
      });

      document.getElementById('autoTalkBtn').addEventListener('click', (e) => {
        state.wb.autoTalk = !state.wb.autoTalk;
        e.target.textContent = 'Auto Lip-Sync: ' + (state.wb.autoTalk ? 'On' : 'Off');
        e.target.classList.toggle('active', state.wb.autoTalk);
      });

      function updateWbPill() {
        document.getElementById('wbStatePill').textContent =
          state.wb.char + ' · ' + state.wb.emotion + ' · ' + state.wb.viseme;
        document.getElementById('wbStatus').textContent =
          'Character: ' + state.wb.char + ' · Emotion: ' + state.wb.emotion + ' · Viseme: ' + state.wb.viseme + ' · Mouth Open: ' + state.wb.mouthOpen.toFixed(2);
      }

      const TALK_SEQ = ['X', 'A', 'D', 'B', 'C', 'F', 'E', 'H', 'D', 'G', 'B', 'X'];
      function drawWorkbench() {
        const wb = state.wb;
        wb.frame += 1;
        const cv = document.getElementById('cv');
        const c = cv.getContext('2d');
        c.clearRect(0, 0, cv.width, cv.height);

        const pal = CHAR_PALETTES[wb.char] || CHAR_PALETTES.nova;
        const pose = EMOTION_POSES[wb.emotion] || EMOTION_POSES.neutral;
        const t = wb.frame / 60;
        const breath = Math.sin(t * 2.2) * 3;
        const blinkCycle = (t % 3.6);
        const blinkScale = (blinkCycle > 3.38 && blinkCycle < 3.52) ? 0.12 : 1;

        let activeViseme = wb.viseme;
        let activeOpen = wb.mouthOpen;
        if (wb.autoTalk) {
          const step = Math.floor(wb.frame / 7);
          activeViseme = TALK_SEQ[step % TALK_SEQ.length];
          activeOpen = activeViseme === 'X' || activeViseme === 'A' ? 0.1 : 0.65 + 0.25 * Math.sin(wb.frame * 0.35);
        }

        const cx = 320;
        const cy = 200 + breath;

        // Aura glow
        const grad = c.createRadialGradient(cx, cy, 30, cx, cy, 185);
        grad.addColorStop(0, pose.aura + '44');
        grad.addColorStop(1, 'transparent');
        c.fillStyle = grad;
        c.beginPath();
        c.arc(cx, cy, 185, 0, Math.PI * 2);
        c.fill();

        c.save();
        c.translate(cx, cy);
        c.rotate((pose.tilt * Math.PI) / 180);

        // Torso & shoulders
        c.fillStyle = pal.outfit;
        c.strokeStyle = pal.stroke;
        c.lineWidth = 4;
        c.beginPath();
        c.roundRect(-62, 74, 124, 118, 34);
        c.fill();
        c.stroke();

        // Character emblem on chest
        c.fillStyle = pal.accent;
        c.beginPath();
        c.arc(0, 118, 12, 0, Math.PI * 2);
        c.fill();

        // Arms (expressive)
        c.strokeStyle = pal.outfit;
        c.lineWidth = 16;
        c.lineCap = 'round';
        const armWave = wb.emotion === 'excited' || wb.emotion === 'surprised' ? Math.sin(t * 5) * 14 - 28 : 0;
        c.beginPath();
        c.moveTo(-58, 92);
        c.quadraticCurveTo(-102, 124 + armWave, -86, 158 + armWave);
        c.moveTo(58, 92);
        c.quadraticCurveTo(102, 124 - armWave, 86, 158 - armWave);
        c.stroke();

        // Head
        c.fillStyle = pal.skin;
        c.strokeStyle = pal.stroke;
        c.lineWidth = 4.5;
        c.beginPath();
        if (wb.char === 'bit') {
          c.roundRect(-68, -72, 136, 132, 32);
        } else {
          c.arc(0, -6, 68, 0, Math.PI * 2);
        }
        c.fill();
        c.stroke();

        // Hair / Silhouette accent per character
        c.fillStyle = pal.hair;
        if (wb.char === 'nova') {
          c.beginPath();
          c.arc(0, -24, 68, Math.PI, Math.PI * 2);
          c.lineTo(54, -8);
          c.quadraticCurveTo(18, -36, -54, -8);
          c.closePath();
          c.fill();
        } else if (wb.char === 'chalk') {
          c.beginPath();
          c.arc(0, -32, 58, Math.PI * 1.05, Math.PI * 1.95);
          c.fill();
        } else {
          // Bit antenna
          c.strokeStyle = pal.accent;
          c.lineWidth = 4;
          c.beginPath();
          c.moveTo(0, -72);
          c.lineTo(0, -96);
          c.stroke();
          c.fillStyle = pal.accent;
          c.beginPath();
          c.arc(0, -100, 7, 0, Math.PI * 2);
          c.fill();
        }

        // Cheek blush
        if (pose.blush > 0) {
          c.fillStyle = 'rgba(244,63,94,' + (pose.blush * 0.35).toFixed(2) + ')';
          c.beginPath();
          c.ellipse(-34, 14, 11, 6, 0, 0, Math.PI * 2);
          c.ellipse(34, 14, 11, 6, 0, 0, Math.PI * 2);
          c.fill();
        }

        // Eyes
        const eyeH = Math.max(1.8, 12 * pose.eyeY * blinkScale);
        [-24, 24].forEach((ex) => {
          c.fillStyle = '#FFFFFF';
          c.beginPath();
          c.ellipse(ex, -10, 12, eyeH, 0, 0, Math.PI * 2);
          c.fill();
          if (blinkScale > 0.3) {
            c.fillStyle = '#0F172A';
            c.beginPath();
            c.arc(ex + pose.pupX, -10 + pose.pupY, 6, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = '#FFFFFF';
            c.beginPath();
            c.arc(ex + pose.pupX - 2, -12 + pose.pupY, 2.2, 0, Math.PI * 2);
            c.fill();
          }
        });

        // Eyebrows
        c.strokeStyle = pal.hair;
        c.lineWidth = 4.5;
        c.lineCap = 'round';
        const by = -32 + pose.browY;
        const drawBrow = (bx, deg) => {
          c.save();
          c.translate(bx, by);
          c.rotate((deg * Math.PI) / 180);
          c.beginPath();
          c.moveTo(-13, 0);
          c.lineTo(13, 0);
          c.stroke();
          c.restore();
        };
        drawBrow(-24, pose.browL);
        drawBrow(24, pose.browR);

        // Preston Blair Viseme Mouth
        const my = 26;
        const smileCurve = pose.smile * 10;
        c.strokeStyle = '#0F172A';
        c.lineWidth = 3.5;
        if (activeViseme === 'X' || activeViseme === 'A') {
          c.beginPath();
          c.moveTo(-18, my - smileCurve * 0.3);
          c.quadraticCurveTo(0, my + (activeViseme === 'A' ? 2 : smileCurve), 18, my - smileCurve * 0.3);
          c.stroke();
        } else {
          const wMap = { B: 22, C: 24, D: 23, E: 15, F: 10, G: 21, H: 20 };
          const hMap = { B: 6,  C: 12, D: 18, E: 15, F: 10, G: 7,  H: 13 };
          const mw = wMap[activeViseme] || 18;
          const mh = Math.max(4, (hMap[activeViseme] || 12) * Math.max(0.25, activeOpen));
          c.fillStyle = '#7F1D1D';
          c.beginPath();
          c.ellipse(0, my, mw, mh, 0, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          if (activeViseme === 'B' || activeViseme === 'G' || activeViseme === 'H') {
            c.fillStyle = '#FFFFFF';
            c.fillRect(-mw * 0.65, my - mh + 1, mw * 1.3, Math.min(5, mh * 0.7));
          }
          if (activeViseme === 'D' || activeViseme === 'E' || activeViseme === 'H') {
            c.fillStyle = '#FB7185';
            c.beginPath();
            c.ellipse(0, my + mh * 0.48, mw * 0.55, Math.max(3, mh * 0.36), 0, 0, Math.PI * 2);
            c.fill();
          }
        }

        c.restore();

        // Emotion badge in corner
        if (pose.badge) {
          c.fillStyle = pose.aura;
          c.font = 'bold 14px system-ui, sans-serif';
          c.fillText(pose.badge.toUpperCase(), 24, 34);
        }

        requestAnimationFrame(drawWorkbench);
      }

      updateWbPill();
      drawWorkbench();
      loadStudio();
    })();
  </script>
</body>
</html>`;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('Request payload too large');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        const err = new Error('Invalid JSON body');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function getCachedVoiceModels() {
  const cacheDir = path.join(os.homedir(), '.cache', 'emotion', 'voices');
  if (!fs.existsSync(cacheDir)) {
    return {cacheDir, cachedModels: []};
  }
  try {
    const files = fs
      .readdirSync(cacheDir)
      .filter((f) => f.endsWith('.onnx') || f.endsWith('.bin'))
      .sort();
    return {cacheDir, cachedModels: files};
  } catch {
    return {cacheDir, cachedModels: []};
  }
}

function serveOutboxArtifact(req, res, outboxDir, relPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, {ok: false, error: 'Method not allowed'});
    return;
  }

  const check = resolveContainedPath(outboxDir, relPath);
  if (!check.ok) {
    sendJson(res, check.status, {ok: false, error: check.error});
    return;
  }

  const target = check.realPath || check.path;
  if (!fs.existsSync(target)) {
    sendJson(res, 404, {ok: false, error: 'Artifact not found'});
    return;
  }

  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    sendJson(res, 404, {ok: false, error: 'Artifact not accessible'});
    return;
  }

  if (!stat.isFile()) {
    sendJson(res, 404, {ok: false, error: 'Not a file'});
    return;
  }

  const ext = path.extname(target).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const size = stat.size;
  const rangeHeader = req.headers.range;

  if (typeof rangeHeader === 'string' && rangeHeader.trim().toLowerCase().startsWith('bytes=')) {
    const spec = rangeHeader.trim().slice(6).trim();
    if (spec.includes(',') || !spec.includes('-')) {
      res.writeHead(416, {'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes'});
      res.end();
      return;
    }

    const [startRaw, endRaw] = spec.split('-', 2);
    let start;
    let end;

    if (startRaw === '' && endRaw !== '') {
      // Suffix-byte-range: bytes=-N
      const suffix = Number(endRaw);
      if (!Number.isInteger(suffix) || suffix <= 0 || size === 0) {
        res.writeHead(416, {'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes'});
        res.end();
        return;
      }
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(startRaw);
      end = endRaw === '' ? size - 1 : Math.min(size - 1, Number(endRaw));
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
        res.writeHead(416, {'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes'});
        res.end();
        return;
      }
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(target, {start, end}).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Accept-Ranges': 'bytes',
    'Content-Length': size,
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(target).pipe(res);
}

/**
 * Build the HTTP request handler for the eMotion Local Studio Dashboard.
 *
 * @param {Object} [options]
 * @param {string|null} [options.projectDir=null]
 * @param {string|null} [options.seriesPath=null]
 * @param {string|null} [options.outboxDir=null]
 * @param {string} [options.host='127.0.0.1']
 * @param {Function} [options.hardwareProfileFn]
 * @param {Function} [options.expandFn]
 */
export function createPreviewHandler(options = {}) {
  const host = options.host || '127.0.0.1';
  const projectDir = options.projectDir ? path.resolve(String(options.projectDir)) : null;
  const seriesPathOpt = options.seriesPath ? path.resolve(String(options.seriesPath)) : null;
  const outboxDirOpt = options.outboxDir ? path.resolve(String(options.outboxDir)) : null;
  const hardwareProfileFn = options.hardwareProfileFn || detectHardwareProfile;

  const getPaths = () =>
    resolveStudioPaths({
      projectDir,
      seriesPath: seriesPathOpt,
      outboxDir: outboxDirOpt,
    });

  const runExpand =
    options.expandFn ||
    (async (params) => {
      const mod = await import('../packages/director/src/intent_director.mjs');
      return await mod.expandPromptToManifest(params);
    });

  return async function previewHandler(req, res) {
    try {
      const rawUrl = req.url || '/';
      const qIdx = rawUrl.indexOf('?');
      const rawPath = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);

      // Global path-traversal rejection before any routing
      const sec = inspectPathSecurity(rawPath);
      if (sec.badEncoding) {
        sendJson(res, 400, {ok: false, error: 'Malformed URL encoding'});
        return;
      }
      if (sec.traversal) {
        sendJson(res, 403, {ok: false, error: 'Forbidden: path traversal rejected'});
        return;
      }

      const urlPath = sec.decoded || '/';
      const method = (req.method || 'GET').toUpperCase();
      const paths = getPaths();

      if ((method === 'GET' || method === 'HEAD') && (urlPath === '/' || urlPath === '/index.html')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'no-referrer',
        });
        res.end(method === 'HEAD' ? undefined : DASHBOARD_HTML);
        return;
      }

      if (method === 'GET' && urlPath === '/health') {
        sendJson(res, 200, {
          ok: true,
          host,
          projectDir,
          seriesPath: paths.seriesPath,
          outboxDir: paths.outboxDir,
        });
        return;
      }

      if (method === 'GET' && urlPath === '/api/studio') {
        sendJson(res, 200, getStudioOverview({projectDir, seriesPath: seriesPathOpt, outboxDir: outboxDirOpt}));
        return;
      }

      if (method === 'GET' && urlPath === '/api/series') {
        const overview = getStudioOverview({projectDir, seriesPath: seriesPathOpt, outboxDir: outboxDirOpt});
        sendJson(res, 200, {ok: true, ...overview.series, outboxDir: overview.outbox.outboxDir});
        return;
      }

      if (method === 'GET' && urlPath === '/api/outbox') {
        const overview = getStudioOverview({projectDir, seriesPath: seriesPathOpt, outboxDir: outboxDirOpt});
        sendJson(res, 200, {ok: true, ...overview.outbox});
        return;
      }

      if (method === 'POST' && urlPath === '/api/series/init') {
        const body = await readJsonBody(req);
        if (fs.existsSync(paths.seriesPath) && !body.force) {
          sendJson(res, 409, {ok: false, error: 'Series file already exists'});
          return;
        }
        const relOutbox = path.relative(path.dirname(paths.seriesPath), paths.outboxDir) || 'outbox';
        const initRes = await initSeries(paths.seriesPath, {
          seriesName: body.seriesName || body.name || 'eMotion Series',
          cast: body.cast,
          visualStyle: body.visualStyle,
          engine: body.engine,
          ratio: body.ratio,
          fps: body.fps,
          youtubePlaylistUrl: body.youtubePlaylistUrl,
          outboxDir: relOutbox,
          force: Boolean(body.force),
        });
        sendJson(res, 201, initRes);
        return;
      }

      if (method === 'POST' && urlPath === '/api/series/add') {
        const body = await readJsonBody(req);
        const prompt = String(body.prompt || body.title || '').trim();
        if (!prompt) {
          sendJson(res, 400, {ok: false, error: 'Episode prompt is required'});
          return;
        }
        if (!fs.existsSync(paths.seriesPath)) {
          const relOutbox = path.relative(path.dirname(paths.seriesPath), paths.outboxDir) || 'outbox';
          await initSeries(paths.seriesPath, {
            seriesName: body.seriesName || 'eMotion Series',
            outboxDir: relOutbox,
          });
        }
        const addRes = await addEpisode(paths.seriesPath, {
          prompt,
          title: body.title ? String(body.title) : undefined,
          speaker: body.speaker ? String(body.speaker) : undefined,
          emotion: body.emotion ? String(body.emotion) : undefined,
          engine: body.engine ? String(body.engine) : undefined,
        });
        sendJson(res, 201, addRes);
        return;
      }

      if (method === 'POST' && urlPath === '/api/expand') {
        const body = await readJsonBody(req);
        const prompt = String(body.prompt || '').trim();
        if (!prompt) {
          sendJson(res, 400, {ok: false, error: 'Prompt is required'});
          return;
        }
        const profile = hardwareProfileFn();
        const selection = selectVideoEncoder(profile);
        const manifest = await runExpand({
          prompt,
          series: body.series ? String(body.series) : undefined,
          episodeNumber: body.episodeNumber ? Number(body.episodeNumber) : undefined,
          ratio: body.ratio === '9:16' ? '9:16' : '16:9',
          format: body.format ? String(body.format) : undefined,
          engine: body.engine ? String(body.engine) : 'remotion',
          fps: body.fps ? Number(body.fps) : 30,
          provider: body.provider ? String(body.provider) : 'auto',
          offline: Boolean(body.offline),
          hardwareProfile: {
            ...profile,
            recommendedOllamaModel: selection.recommendedOllamaModel,
            remotionConcurrency: selection.remotionConcurrency,
          },
        });
        sendJson(res, 200, {ok: true, manifest});
        return;
      }

      if (method === 'GET' && urlPath === '/api/profile') {
        const profile = hardwareProfileFn();
        const selection = selectVideoEncoder(profile);
        const voices = getCachedVoiceModels();
        const vramMB = Number(profile.vramMB ?? profile.primaryGpu?.vramTotalMB ?? 0);
        const lowVramSafetyMode = Boolean(
          profile.lowVram || selection.profileTier === 'low-vram-gpu' || (vramMB > 0 && vramMB <= 4096 && !profile.primaryGpu?.unifiedMemory),
        );
        sendJson(res, 200, {
          ok: true,
          profile,
          selection,
          telemetry: {
            os: `${profile.osFamily} (${profile.platform}/${profile.arch})`,
            osFamily: profile.osFamily,
            platform: profile.platform,
            arch: profile.arch,
            cpuModel: profile.cpuModel,
            cpuCores: profile.cpuCores,
            totalRamGB: profile.totalRamGB,
            freeRamGB: profile.freeRamGB,
            gpu: profile.primaryGpu,
            vramMB,
            vramGB: profile.vramGB || 0,
            lowVramSafetyMode,
            safetyCapReason: lowVramSafetyMode
              ? 'Dell G5 5587 4GB GTX 1050 Ti / <=4GB VRAM cap active (remotionConcurrency <= 2)'
              : 'Standard host memory headroom',
            encoder: selection.codec,
            fallbackEncoder: selection.fallbackCodec,
            hardwareAccelerated: selection.hardwareAccelerated,
            remotionConcurrency: selection.remotionConcurrency,
            recommendedOllamaModel: selection.recommendedOllamaModel,
            ollamaAlternatives: selection.ollamaAlternatives,
            profileTier: selection.profileTier,
            notes: selection.notes,
            availableEncoders: profile.availableEncoders || [],
            voices,
          },
        });
        return;
      }

      // Static artifact serving strictly inside configured outboxDir
      if (urlPath === '/outbox' || urlPath === '/outbox/' || urlPath === '/artifacts' || urlPath === '/artifacts/') {
        sendJson(res, 404, {ok: false, error: 'Specify an artifact path under /outbox/'});
        return;
      }
      if (rawPath.startsWith('/outbox/')) {
        serveOutboxArtifact(req, res, paths.outboxDir, rawPath.slice('/outbox/'.length));
        return;
      }
      if (rawPath.startsWith('/artifacts/')) {
        serveOutboxArtifact(req, res, paths.outboxDir, rawPath.slice('/artifacts/'.length));
        return;
      }

      sendJson(res, 404, {ok: false, error: 'Not found'});
    } catch (err) {
      const status = Number(err?.status) || 500;
      sendJson(res, status, {ok: false, error: err?.message || String(err)});
    }
  };
}

/**
 * Create an HTTP preview server (backward-compatible signature + v3 options).
 *
 * @param {Object} [options]
 * @param {number} [options.port=4173]
 * @param {string} [options.host='127.0.0.1']
 * @param {string|null} [options.projectDir=null]
 * @param {string|null} [options.seriesPath=null]
 * @param {string|null} [options.outboxDir=null]
 */
export function createPreviewServer(options = {}) {
  const port = options.port !== undefined && options.port !== null ? Number(options.port) : 4173;
  const host = options.host || '127.0.0.1';
  const handler = createPreviewHandler({...options, host});
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch((err) => {
      if (!res.headersSent) {
        sendJson(res, 500, {ok: false, error: err?.message || String(err)});
      }
    });
  });

  const paths = resolveStudioPaths({
    projectDir: options.projectDir,
    seriesPath: options.seriesPath,
    outboxDir: options.outboxDir,
  });

  return {
    server,
    handler,
    host,
    port,
    seriesPath: paths.seriesPath,
    outboxDir: paths.outboxDir,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.removeListener('error', reject);
          const addr = server.address();
          const boundPort = typeof addr === 'object' && addr ? addr.port : port;
          resolve({
            port: boundPort,
            host,
            url: `http://${host}:${boundPort}`,
            seriesPath: paths.seriesPath,
            outboxDir: paths.outboxDir,
          });
        });
      }),
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

/**
 * Convenience helper to create and start the eMotion Local Studio Dashboard server.
 */
export async function startPreviewServer(options = {}) {
  const instance = createPreviewServer(options);
  const bound = await instance.listen();
  return {
    ...instance,
    ...bound,
  };
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const args = process.argv.slice(2);
  const readFlag = (name, fallback) => {
    const idx = args.indexOf(`--${name}`);
    if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
    const eq = args.find((a) => a.startsWith(`--${name}=`));
    if (eq) return eq.slice(name.length + 3);
    return fallback;
  };
  const port = Number(readFlag('port', '4173'));
  const host = readFlag('host', '127.0.0.1');
  const seriesPath = readFlag('series', null);
  const outboxDir = readFlag('outbox', null);
  startPreviewServer({port, host, seriesPath, outboxDir})
    .then((info) => {
      console.log(`eMotion Local Studio Dashboard running at ${info.url} (series=${info.seriesPath}, outbox=${info.outboxDir})`);
    })
    .catch((err) => {
      console.error(`[preview] Failed to start: ${err?.message || err}`);
      process.exitCode = 1;
    });
}
