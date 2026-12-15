/**
 * @module @emotion/youtube/metadata
 * Generates YouTube SEO metadata (3 A/B/C high-CTR titles, SEO description,
 * 00:00 chapter timestamps, tags, <=15 hashtags, pinned comment CTA, Shorts pitch, series link)
 * into youtube-metadata.json and youtube-metadata.md.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_HASHTAGS = 15;

/**
 * Format seconds into YouTube chapter timestamp (`MM:SS` or `HH:MM:SS`).
 * @param {number} seconds
 * @returns {string}
 */
export function formatChapterTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function clampTitle(title, maxLen = 70) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function buildChapters(manifest, captions) {
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const cues = Array.isArray(captions?.cues) ? captions.cues : [];

  if (scenes.length > 0) {
    let cursor = 0;
    const chapters = [];
    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const cue = cues[i];
      const rawStart =
        i === 0
          ? 0
          : typeof sc.start === 'number'
            ? sc.start
            : typeof cue?.start === 'number'
              ? cue.start
              : cursor;
      const dur =
        typeof sc.duration === 'number'
          ? sc.duration
          : typeof sc.end === 'number'
            ? Math.max(1, sc.end - rawStart)
            : typeof cue?.end === 'number' && typeof cue?.start === 'number'
              ? Math.max(1, cue.end - cue.start)
              : 4;
      const startSec = i === 0 ? 0 : Math.max(cursor, Math.round(rawStart));
      const label = String(sc.title || sc.subtitle || sc.id || `Part ${i + 1}`).trim();
      chapters.push({
        time: formatChapterTime(startSec),
        seconds: startSec,
        title: label,
      });
      cursor = Math.max(startSec + 1, Math.round(rawStart + dur));
    }
    return chapters;
  }

  if (cues.length > 0) {
    return cues.map((c, idx) => {
      const sec = idx === 0 ? 0 : Math.max(1, Math.round(Number(c.start || 0)));
      return {
        time: formatChapterTime(sec),
        seconds: sec,
        title: String(c.text || `Segment ${idx + 1}`).slice(0, 60),
      };
    });
  }

  return [{time: '00:00', seconds: 0, title: String(manifest.title || 'Intro')}];
}

function extractKeywords(manifest) {
  const seedTags = Array.isArray(manifest.youtube?.tags) ? manifest.youtube.tags : [];
  const raw = [
    manifest.title,
    manifest.subtitle,
    manifest.seriesName,
    ...(Array.isArray(manifest.scenes) ? manifest.scenes.map((s) => s.title) : []),
  ]
    .filter(Boolean)
    .join(' ');

  const stop = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'why', 'how',
    'what', 'when', 'your', 'our', 'about', 'scene', 'part', 'explained',
  ]);
  const words = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));

  const tags = [];
  const seen = new Set();
  const pushTag = (val) => {
    const clean = String(val || '').replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    tags.push(clean);
  };

  for (const t of seedTags) pushTag(t);
  if (manifest.title) pushTag(manifest.title);
  for (const w of words) {
    if (tags.length >= 15) break;
    pushTag(w);
  }
  for (const base of ['explainer', 'animation', 'visual breakdown', 'science', 'shorts']) {
    if (tags.length >= 16) break;
    pushTag(base);
  }
  return tags.slice(0, 18);
}

function toHashtag(raw) {
  const clean = String(raw || '').replace(/^#+/, '').replace(/[^a-z0-9_]/gi, '');
  if (!clean) return '';
  return `#${clean.toLowerCase()}`;
}

function sanitizeDescriptionHashtags(text, maxHashtags = MAX_HASHTAGS) {
  const seen = new Set();
  const kept = [];
  const cleaned = String(text || '').replace(/(^|[\s\n])(#[A-Za-z0-9_]+)/g, (match, prefix, tag) => {
    const key = tag.toLowerCase();
    if (seen.has(key) || seen.size >= maxHashtags) {
      return prefix === '\n' ? '\n' : '';
    }
    seen.add(key);
    kept.push(tag);
    return `${prefix}${tag}`;
  });
  return {
    text: cleaned
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trimEnd())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    hashtags: kept,
  };
}

function buildPinnedComment({manifest, seriesName, playlistUrl}) {
  const topic = String(manifest.title || 'this topic').replace(/\s+/g, ' ').trim();
  const seed = String(manifest.youtube?.pinnedComment || manifest.youtube?.pinnedCommentHook || '')
    .replace(/\s+/g, ' ')
    .trim();

  const questionPart = seed
    ? (seed.includes('?') ? seed : `${seed} What surprised you most about ${topic}?`)
    : `What surprised you most about ${topic}? Drop your take below!`;

  let playlistHook = '';
  if (seriesName && playlistUrl) {
    const hasUrl = questionPart.toLowerCase().includes(playlistUrl.toLowerCase());
    const hasSeries = questionPart.toLowerCase().includes(seriesName.toLowerCase()) && /playlist|series/i.test(questionPart);
    if (!hasUrl && !hasSeries) {
      playlistHook = `Watch the full ${seriesName} series playlist here: ${playlistUrl}`;
    } else if (!hasUrl) {
      playlistHook = `Playlist: ${playlistUrl}`;
    }
  } else if (seriesName) {
    const hasSeries = questionPart.toLowerCase().includes(seriesName.toLowerCase());
    if (!hasSeries) {
      playlistHook = `Binge more episodes in ${seriesName} and tell us which topic we should animate next!`;
    }
  } else if (playlistUrl) {
    if (!questionPart.toLowerCase().includes(playlistUrl.toLowerCase())) {
      playlistHook = `Watch the full explainer playlist here: ${playlistUrl}`;
    }
  } else if (!/animate next|playlist|next episode/i.test(questionPart)) {
    playlistHook = 'Which topic should we break down next in this playlist?';
  }

  return playlistHook ? `${questionPart} ${playlistHook}`.trim() : questionPart;
}

function buildShortsPitch({manifest, seriesName}) {
  const explicit = manifest.youtube?.shortsPitch;
  if (explicit && typeof explicit === 'object' && explicit.pitch) {
    return explicit;
  }
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const hookScene = scenes[0] || {};
  const climaxScene =
    scenes.find((s, i) => i > 0 && (s.archetype === 'callout_stat' || s.statValue)) ||
    scenes[scenes.length - 1] ||
    hookScene;

  const hook = String(hookScene.hookText || hookScene.text || hookScene.title || manifest.title || 'Open with the core paradox').trim();
  const climax = climaxScene.statValue
    ? `${climaxScene.statValue}${climaxScene.statLabel ? ` ${climaxScene.statLabel}` : ''} — ${climaxScene.title || climaxScene.text || 'payoff'}`.trim()
    : String(climaxScene.text || climaxScene.title || 'High-impact visual payoff').trim();
  const seriesSuffix = seriesName ? ` (${seriesName} vertical cut)` : '';
  const pitch =
    typeof explicit === 'string' && explicit.trim()
      ? explicit.trim()
      : `Native 9:16 cut${seriesSuffix}: lead with "${hook}" in the first 3s, then slam straight into "${climax}" #Shorts`;

  return {hook, climax, pitch};
}

function buildTitleOptions(manifest, seriesName, episodeNumber) {
  const seed = Array.isArray(manifest.youtube?.titles) ? manifest.youtube.titles.filter(Boolean) : [];
  const topic = String(manifest.title || 'This Concept').replace(/\s+/g, ' ').trim();
  const statScene = Array.isArray(manifest.scenes)
    ? manifest.scenes.find((s) => s.statValue && s.statLabel)
    : null;
  const epSuffix = episodeNumber !== undefined && episodeNumber !== null ? ` (Ep. ${episodeNumber})` : '';

  const fallbackA = clampTitle(`Why ${topic} Works Like Nobody Told You${epSuffix}`);
  const fallbackB = clampTitle(`${topic}: The Visual Breakdown in Seconds${epSuffix}`);
  const fallbackC = clampTitle(
    statScene
      ? `${statScene.statValue} ${statScene.statLabel} — ${topic} Explained`
      : `The Hidden Truth Behind ${topic}${epSuffix}`,
  );

  return [
    {variant: 'A', angle: 'Curiosity Gap', title: clampTitle(seed[0] || fallbackA)},
    {variant: 'B', angle: 'Direct Value', title: clampTitle(seed[1] || fallbackB)},
    {
      variant: 'C',
      angle: seriesName ? `Series Hook (${seriesName})` : 'Pattern Interrupt',
      title: clampTitle(seed[2] || fallbackC),
    },
  ];
}

/**
 * Generate youtube-metadata.json and youtube-metadata.md.
 * @param {object} options
 */
export async function generateYoutubeMetadata(options = {}) {
  const manifest = options.manifest || {};
  const captions = options.captions || null;
  const series = options.series || {};

  const seriesName =
    options.seriesName ||
    series.seriesName ||
    series.name ||
    manifest.seriesName ||
    manifest.youtube?.seriesName ||
    '';
  const episodeNumber =
    options.episodeNumber ??
    series.episodeNumber ??
    manifest.episodeNumber ??
    manifest.youtube?.episodeNumber ??
    null;
  const playlistUrl =
    options.playlistUrl ||
    series.youtubePlaylistUrl ||
    series.playlistUrl ||
    manifest.youtube?.seriesUrl ||
    '';

  const titles = buildTitleOptions(manifest, seriesName, episodeNumber);
  const chapters = buildChapters(manifest, captions);
  const tags = extractKeywords(manifest);

  const summaryLines = Array.from(
    new Set(
      (Array.isArray(manifest.scenes) ? manifest.scenes : [])
        .slice(0, 4)
        .map((s) => String(s.subtitle || s.title || s.text || '').trim())
        .filter(Boolean),
    ),
  );
  const baseDesc =
    manifest.youtube?.description ||
    manifest.subtitle ||
    `A fast, visual breakdown of ${manifest.title || 'this topic'} built with open-source procedural animation.`;

  const chapterBlock = chapters.map((c) => `${c.time} ${c.title}`).join('\n');
  const seriesLink = seriesName
    ? `${seriesName}${episodeNumber !== null ? ` — Episode ${String(episodeNumber).padStart(2, '0')}` : ''}${playlistUrl ? ` (${playlistUrl})` : ''}`
    : playlistUrl || 'Standalone Episode';

  const trimmedBaseDesc = baseDesc.trim();
  const hasChaptersAlready = /(^|\n)\s*chapters\s*:/i.test(trimmedBaseDesc);
  const hasKeyBeatsAlready = /(^|\n)\s*key beats\b/i.test(trimmedBaseDesc);
  const hasSeriesAlready = /(^|\n)\s*series\s*:/i.test(trimmedBaseDesc);
  const hasHashtagsAlready = /(^|[\s\n])#[A-Za-z0-9_]+/.test(trimmedBaseDesc);

  const generatedHashtags = [];
  const seenHash = new Set();
  const explicitHashtags = Array.isArray(manifest.youtube?.hashtags) ? manifest.youtube.hashtags : [];
  for (const cand of [...explicitHashtags, ...tags.slice(0, 6)]) {
    const ht = toHashtag(cand);
    if (!ht || seenHash.has(ht.toLowerCase())) continue;
    seenHash.add(ht.toLowerCase());
    generatedHashtags.push(ht);
    if (generatedHashtags.length >= (explicitHashtags.length > 0 ? MAX_HASHTAGS : 6)) break;
  }

  const descriptionParts = [
    trimmedBaseDesc,
    !hasKeyBeatsAlready && !hasChaptersAlready && summaryLines.length > 0
      ? `\nKey beats in this episode:\n${summaryLines.map((l) => `• ${l}`).join('\n')}`
      : '',
    !hasChaptersAlready ? `\nChapters:\n${chapterBlock}` : '',
    seriesName && !hasSeriesAlready ? `\nSeries: ${seriesLink}` : '',
    !hasHashtagsAlready && generatedHashtags.length > 0
      ? `\n${generatedHashtags.join(' ')}`
      : '',
  ].filter(Boolean);

  const {text: description, hashtags} = sanitizeDescriptionHashtags(
    descriptionParts.join('\n').trim(),
    MAX_HASHTAGS,
  );
  const pinnedComment = buildPinnedComment({manifest, seriesName, playlistUrl});
  const shortsPitch = buildShortsPitch({manifest, seriesName});

  const thumbnailHook =
    manifest.youtube?.thumbnailHook ||
    (Array.isArray(manifest.scenes) && manifest.scenes[0]?.title) ||
    manifest.title ||
    'WATCH THIS';

  const metadata = {
    generatedAt: new Date().toISOString(),
    topic: manifest.title || 'Untitled',
    seriesName: seriesName || null,
    episodeNumber,
    seriesLink,
    titles,
    recommendedTitle: titles[0].title,
    thumbnailHook,
    description,
    chapters,
    tags,
    hashtags,
    pinnedComment,
    shortsPitch,
  };

  let jsonPath = null;
  let mdPath = null;
  if (options.outDir) {
    const outDir = path.resolve(String(options.outDir));
    await fs.mkdir(outDir, {recursive: true});
    jsonPath = path.join(outDir, 'youtube-metadata.json');
    mdPath = path.join(outDir, 'youtube-metadata.md');

    await fs.writeFile(jsonPath, JSON.stringify(metadata, null, 2) + '\n', 'utf8');

    const md = [
      `# YouTube Growth Package — ${metadata.topic}`,
      '',
      '## A/B/C Title Options',
      ...titles.map((t) => `- **Option ${t.variant} (${t.angle}):** ${t.title}`),
      '',
      '## Thumbnail Hook',
      `- \`${thumbnailHook}\``,
      '',
      '## Series Link',
      `- ${seriesLink}`,
      '',
      '## SEO Description',
      '```text',
      description,
      '```',
      '',
      '## Chapters',
      ...chapters.map((c) => `- \`${c.time}\` — ${c.title}`),
      '',
      '## Tags',
      tags.map((t) => `\`${t}\``).join(', '),
      '',
      '## Pinned Comment CTA',
      `> ${pinnedComment}`,
      '',
      '## Shorts Pitch',
      `- **9:16 Hook:** ${shortsPitch.hook}`,
      `- **Climax Beat:** ${shortsPitch.climax}`,
      `- **Pitch:** ${shortsPitch.pitch}`,
      '',
    ].join('\n');

    await fs.writeFile(mdPath, md, 'utf8');
  }

  return {
    ok: true,
    jsonPath,
    mdPath,
    metadata,
  };
}
