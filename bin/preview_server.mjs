#!/usr/bin/env node
/**
 * Zero-dependency local interactive previewer for eMotion Video Studio.
 * Serves an interactive SVG/Canvas Rig, Emotion, Viseme & Timeline scrubber.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>eMotion Interactive Rig &amp; Timeline Preview</title>
  <style>
    :root { --bg: #070b14; --card: #0f172a; --border: #1e293b; --text: #f8fafc; --muted: #94a3b8; --accent: #38bdf8; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 28px 20px; display: grid; grid-template-columns: 1fr 320px; gap: 20px; }
    @media (max-width: 820px) { .wrap { grid-template-columns: 1fr; } }
    .stage { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 20px; display: flex; flex-direction: column; align-items: center; gap: 14px; }
    .panel { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 14px; }
    h1 { font-size: 1.25rem; margin: 0; }
    label { font-size: 0.85rem; color: var(--muted); display: flex; flex-direction: column; gap: 6px; }
    select, input[type="range"] { width: 100%; padding: 8px; border-radius: 8px; border: 1px solid var(--border); background: #020617; color: var(--text); }
    .badge { font-size: 12px; font-weight: 700; color: var(--accent); text-transform: uppercase; letter-spacing: 0.05em; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; }
    button { cursor: pointer; border: 0; border-radius: 8px; padding: 8px 12px; font-weight: 700; background: #1e293b; color: var(--text); }
    button.active { background: var(--accent); color: #020617; }
    canvas { background: #020617; border-radius: 12px; border: 1px solid var(--border); max-width: 100%; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="stage">
      <div class="badge">eMotion Interactive Rig &amp; Viseme Preview</div>
      <canvas id="cv" width="640" height="420"></canvas>
      <div id="status" style="color:var(--muted);font-size:0.9rem;"></div>
    </div>
    <div class="panel">
      <h1>Controls</h1>
      <label>Character
        <select id="char">
          <option value="nova">Nova (Lead)</option>
          <option value="chalk">Chalk (Atlas)</option>
          <option value="bit">Bit (Spark)</option>
        </select>
      </label>
      <label>Emotion
        <select id="emotion">
          <option value="excited">excited</option>
          <option value="happy">happy</option>
          <option value="curious">curious</option>
          <option value="surprised">surprised</option>
          <option value="thinking">thinking</option>
          <option value="skeptical">skeptical</option>
          <option value="worried">worried</option>
          <option value="sad">sad</option>
          <option value="angry">angry</option>
          <option value="neutral">neutral</option>
        </select>
      </label>
      <label>Preston Blair Viseme
        <div class="row" id="visemes"></div>
      </label>
      <label>Mouth Open (<span id="openVal">0.65</span>)
        <input id="mouthOpen" type="range" min="0" max="1" step="0.05" value="0.65" />
      </label>
    </div>
  </div>
  <script>
    const VISEMES = ['X','A','B','C','D','E','F','G','H'];
    const COLORS = { nova: '#38bdf8', chalk: '#fb923c', bit: '#22c55e' };
    const BROWS = { excited: -0.25, happy: -0.15, curious: 0.25, surprised: -0.35, thinking: 0.15, skeptical: 0.3, worried: 0.35, sad: 0.3, angry: -0.35, neutral: 0 };
    let state = { char: 'nova', emotion: 'excited', viseme: 'D', mouthOpen: 0.65 };

    const vRow = document.getElementById('visemes');
    VISEMES.forEach(v => {
      const b = document.createElement('button');
      b.textContent = v;
      if (v === state.viseme) b.classList.add('active');
      b.onclick = () => {
        state.viseme = v;
        [...vRow.children].forEach(c => c.classList.toggle('active', c.textContent === v));
        draw();
      };
      vRow.appendChild(b);
    });

    document.getElementById('char').onchange = e => { state.char = e.target.value; draw(); };
    document.getElementById('emotion').onchange = e => { state.emotion = e.target.value; draw(); };
    document.getElementById('mouthOpen').oninput = e => {
      state.mouthOpen = Number(e.target.value);
      document.getElementById('openVal').textContent = state.mouthOpen.toFixed(2);
      draw();
    };

    function draw() {
      const c = document.getElementById('cv').getContext('2d');
      c.clearRect(0, 0, 640, 420);
      const col = COLORS[state.char] || '#38bdf8';
      // Body
      c.strokeStyle = col; c.lineWidth = 8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(320, 230); c.lineTo(320, 340); c.stroke();
      c.beginPath(); c.moveTo(320, 255); c.lineTo(255, 295); c.moveTo(320, 255); c.lineTo(385, 240); c.stroke();
      // Head
      c.fillStyle = '#0f172a'; c.strokeStyle = col; c.lineWidth = 5;
      c.beginPath(); c.arc(320, 165, 62, 0, Math.PI * 2); c.fill(); c.stroke();
      // Eyes & Brows
      const tilt = BROWS[state.emotion] || 0;
      c.fillStyle = '#f8fafc';
      c.beginPath(); c.arc(298, 155, 7, 0, Math.PI * 2); c.arc(342, 155, 7, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#f8fafc'; c.lineWidth = 3.5;
      c.beginPath();
      c.moveTo(286, 138 + tilt * 12); c.lineTo(310, 138 - tilt * 12);
      c.moveTo(330, 138 - tilt * 12); c.lineTo(354, 138 + tilt * 12);
      c.stroke();
      // Viseme Mouth
      const open = state.viseme === 'X' || state.viseme === 'A' ? 2 : Math.max(4, state.mouthOpen * 26);
      const wide = state.viseme === 'E' || state.viseme === 'F' ? 14 : 24;
      c.fillStyle = '#f43f5e';
      c.beginPath(); c.ellipse(320, 192, wide, open, 0, 0, Math.PI * 2); c.fill();
      document.getElementById('status').textContent =
        \`Character: \${state.char} · Emotion: \${state.emotion} · Viseme: \${state.viseme} · Open: \${state.mouthOpen.toFixed(2)}\`;
    }
    draw();
  </script>
</body>
</html>`;

export function createPreviewServer({port = 4173, projectDir = null} = {}) {
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
      res.end(HTML);
      return;
    }
    if (urlPath === '/health') {
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({ok: true, projectDir}));
      return;
    }
    if (projectDir) {
      const target = path.resolve(projectDir, urlPath.replace(/^\/+/, ''));
      if (target.startsWith(path.resolve(projectDir)) && fs.existsSync(target) && fs.statSync(target).isFile()) {
        res.writeHead(200);
        fs.createReadStream(target).pipe(res);
        return;
      }
    }
    res.writeHead(404);
    res.end('Not found');
  });
  return {
    server,
    listen: () =>
      new Promise((resolve) => {
        server.listen(port, '127.0.0.1', () => {
          const addr = server.address();
          resolve({port: typeof addr === 'object' && addr ? addr.port : port});
        });
      }),
  };
}
