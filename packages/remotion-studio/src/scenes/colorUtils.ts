const parseHexRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [56, 189, 248];
  }
  return [r, g, b];
};

const toLinear = (c8: number): number => {
  const s = c8 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

export const relativeLuminance = (hex: string): number => {
  const [r, g, b] = parseHexRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

/**
 * Ensures an accent hex color achieves >= 5.5:1 WCAG contrast on dark slate
 * (#090E1A / #0F172A) backgrounds by blending toward white when needed.
 */
export const ensureContrastOnDark = (hex: string, minLum = 0.36): string => {
  const [r, g, b] = parseHexRgb(hex);
  if (relativeLuminance(hex) >= minLum) {
    return hex;
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const mr = Math.round(r + (255 - r) * mid);
    const mg = Math.round(g + (255 - g) * mid);
    const mb = Math.round(b + (255 - b) * mid);
    const lum = 0.2126 * toLinear(mr) + 0.7152 * toLinear(mg) + 0.0722 * toLinear(mb);
    if (lum >= minLum) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  const fr = Math.round(r + (255 - r) * hi);
  const fg = Math.round(g + (255 - g) * hi);
  const fb = Math.round(b + (255 - b) * hi);
  return `#${[fr, fg, fb].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

export const pickBadgeTextColor = (bgHex: string): '#020617' | '#F8FAFC' => {
  return relativeLuminance(bgHex) > 0.32 ? '#020617' : '#F8FAFC';
};
