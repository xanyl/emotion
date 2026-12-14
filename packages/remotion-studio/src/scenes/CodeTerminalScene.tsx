import React from 'react';
import {interpolate, spring} from 'remotion';
import type {SceneComponentProps} from './sceneTypes';

const DEFAULT_CODE = `// 100% Free Local Lip-Sync + Video Pipeline
async function renderEpisode(prompt: string) {
  const manifest = await expandPromptToManifest(prompt);
  const audio = await buildVoiceAndVisemes(manifest);
  return renderCinemaScenes({ manifest, audio });
}`;

const normalizeCodeSnippet = (
  raw: SceneComponentProps['scene']['codeSnippet'],
): {
  code: string;
  language: string;
  filename: string;
  highlightLines: number[];
  output?: string;
} => {
  if (typeof raw === 'string' && raw.trim()) {
    return {
      code: raw,
      language: 'ts',
      filename: 'pipeline.ts',
      highlightLines: [],
    };
  }
  if (raw && typeof raw === 'object') {
    const resolvedCode = Array.isArray(raw.lines) && raw.lines.length > 0
      ? raw.lines.join('\n')
      : raw.code || DEFAULT_CODE;
    return {
      code: resolvedCode,
      language: raw.language || 'ts',
      filename: raw.filename || 'pipeline.ts',
      highlightLines: Array.isArray(raw.highlightLines) ? raw.highlightLines : [],
      output: raw.output,
    };
  }
  return {
    code: DEFAULT_CODE,
    language: 'ts',
    filename: 'pipeline.ts',
    highlightLines: [3, 4],
    output: '✓ Rendered 1080p60 MP4 (-16 LUFS mastered)',
  };
};

interface TokenSpan {
  text: string;
  color: string;
}

const KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'async',
  'await',
  'return',
  'if',
  'else',
  'for',
  'while',
  'import',
  'from',
  'export',
  'default',
  'def',
  'class',
  'true',
  'false',
  'null',
  'undefined',
  'new',
  'try',
  'catch',
  'in',
  'of',
]);

const tokenizeLine = (line: string, accentColor: string): TokenSpan[] => {
  const commentIdx = line.indexOf('//');
  const hashCommentIdx = line.trimStart().startsWith('#') ? line.indexOf('#') : -1;
  const splitIdx =
    commentIdx >= 0 && hashCommentIdx >= 0
      ? Math.min(commentIdx, hashCommentIdx)
      : Math.max(commentIdx, hashCommentIdx);

  const codePart = splitIdx >= 0 ? line.slice(0, splitIdx) : line;
  const commentPart = splitIdx >= 0 ? line.slice(splitIdx) : '';

  const spans: TokenSpan[] = [];
  const regex = /('[^']*'|"[^"]*"|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[{}()[\].,:;+-/*=<>!]+|\s+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(codePart)) !== null) {
    const tok = match[0];
    if (/^\s+$/.test(tok)) {
      spans.push({text: tok, color: '#E2E8F0'});
    } else if (/^['"`]/.test(tok)) {
      spans.push({text: tok, color: '#4ADE80'});
    } else if (/^\d/.test(tok)) {
      spans.push({text: tok, color: '#FBBF24'});
    } else if (KEYWORDS.has(tok)) {
      spans.push({text: tok, color: '#C084FC'});
    } else if (/^[A-Z]/.test(tok)) {
      spans.push({text: tok, color: '#FACC15'});
    } else if (/^[{}()[\].,:;+-/*=<>!]+$/.test(tok)) {
      spans.push({text: tok, color: '#94A3B8'});
    } else {
      const nextChar = codePart[match.index + tok.length];
      spans.push({text: tok, color: nextChar === '(' ? accentColor : '#E2E8F0'});
    }
  }
  if (commentPart) {
    spans.push({text: commentPart, color: '#64748B'});
  }
  return spans;
};

export const CodeTerminalScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  sceneDurationFrames,
  fps,
  isPortrait,
  accentColor,
}) => {
  const snippet = normalizeCodeSnippet(scene.codeSnippet);
  const lines = snippet.code.split(/\r?\n/).slice(0, 12);
  const totalChars = lines.reduce((sum, l) => sum + l.length + 1, 0);

  const winSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 150, mass: 0.8},
  });

  // Type out across ~55% of scene duration (or max 55 frames)
  const typingWindow = Math.max(18, Math.min(58, Math.round(sceneDurationFrames * 0.55)));
  const revealedChars = Math.round(
    interpolate(sceneFrame, [4, 4 + typingWindow], [0, totalChars], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }),
  );

  const cursorBlink = Math.floor(sceneFrame / Math.max(4, Math.round(fps * 0.35))) % 2 === 0;
  const outputProgress = interpolate(
    sceneFrame,
    [typingWindow * 0.72, typingWindow * 0.95],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  let consumed = 0;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '166px 46px 330px' : '118px 90px 180px',
        gap: 20,
      }}
    >
      {scene.title ? (
        <h2
          style={{
            margin: 0,
            fontSize: isPortrait ? 40 : 44,
            fontWeight: 900,
            color: '#F8FAFC',
            textAlign: 'center',
            letterSpacing: '-0.02em',
            opacity: winSpring,
          }}
        >
          {scene.title}
        </h2>
      ) : null}

      <div
        style={{
          width: '100%',
          maxWidth: isPortrait ? 960 : 1360,
          borderRadius: 24,
          overflow: 'hidden',
          background: '#0B1120',
          border: `2px solid ${accentColor}66`,
          boxShadow: `0 28px 72px rgba(2, 6, 23, 0.78), 0 0 36px ${accentColor}22`,
          transform: `translateY(${interpolate(winSpring, [0, 1], [32, 0])}px) scale(${interpolate(winSpring, [0, 1], [0.96, 1])})`,
          opacity: winSpring,
        }}
      >
        {/* Terminal Title Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 22px',
            background: '#1E293B',
            borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
            <span style={{width: 14, height: 14, borderRadius: '50%', background: '#EF4444'}} />
            <span style={{width: 14, height: 14, borderRadius: '50%', background: '#F59E0B'}} />
            <span style={{width: 14, height: 14, borderRadius: '50%', background: '#22C55E'}} />
            <span
              style={{
                marginLeft: 10,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 18,
                fontWeight: 700,
                color: '#CBD5E1',
              }}
            >
              {snippet.filename}
            </span>
          </div>
          <span
            style={{
              padding: '4px 12px',
              borderRadius: 8,
              background: `${accentColor}24`,
              border: `1px solid ${accentColor}66`,
              color: accentColor,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 14,
              fontWeight: 700,
              textTransform: 'uppercase',
            }}
          >
            {snippet.language}
          </span>
        </div>

        {/* Code Body */}
        <div
          style={{
            padding: isPortrait ? '24px 22px' : '28px 32px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: isPortrait ? 21 : 25,
            lineHeight: 1.55,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {lines.map((line, idx) => {
            const lineNum = idx + 1;
            const startChar = consumed;
            consumed += line.length + 1;

            const visibleCount = Math.max(0, Math.min(line.length, revealedChars - startChar));
            const visibleSlice = line.slice(0, visibleCount);
            const isTypingHere =
              revealedChars >= startChar && revealedChars < startChar + line.length + 1;
            const isHighlighted = snippet.highlightLines.includes(lineNum);
            const tokens = tokenizeLine(visibleSlice, accentColor);

            return (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '2px 10px',
                  borderRadius: 8,
                  background: isHighlighted ? `${accentColor}1E` : 'transparent',
                  borderLeft: isHighlighted
                    ? `3px solid ${accentColor}`
                    : '3px solid transparent',
                }}
              >
                <span
                  style={{
                    width: 40,
                    flexShrink: 0,
                    color: isHighlighted ? accentColor : '#475569',
                    fontSize: isPortrait ? 18 : 20,
                    userSelect: 'none',
                  }}
                >
                  {lineNum}
                </span>
                <span style={{whiteSpace: 'pre-wrap', wordBreak: 'break-word'}}>
                  {tokens.map((tok, tIdx) => (
                    <span key={tIdx} style={{color: tok.color}}>
                      {tok.text}
                    </span>
                  ))}
                  {isTypingHere ? (
                    <span
                      style={{
                        display: 'inline-block',
                        width: 11,
                        height: isPortrait ? 22 : 26,
                        verticalAlign: 'middle',
                        marginLeft: 2,
                        backgroundColor: cursorBlink ? accentColor : 'transparent',
                      }}
                    />
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>

        {/* Optional Console Output Drawer */}
        {snippet.output ? (
          <div
            style={{
              padding: '14px 28px',
              background: '#0F172A',
              borderTop: `1px solid ${accentColor}44`,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: isPortrait ? 19 : 21,
              fontWeight: 700,
              color: '#4ADE80',
              opacity: outputProgress,
              transform: `translateY(${(1 - outputProgress) * 10}px)`,
            }}
          >
            &gt; {snippet.output}
          </div>
        ) : null}
      </div>
    </div>
  );
};
