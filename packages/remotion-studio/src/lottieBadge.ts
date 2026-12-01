import type {LottieAnimationData} from '@remotion/lottie';

const hexToLottieRgba = (hex: string, alpha = 1): [number, number, number, number] => {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(normalized.slice(0, 2), 16) / 255;
  const g = parseInt(normalized.slice(2, 4), 16) / 255;
  const b = parseInt(normalized.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? Number(r.toFixed(4)) : 0.22,
    Number.isFinite(g) ? Number(g.toFixed(4)) : 0.74,
    Number.isFinite(b) ? Number(b.toFixed(4)) : 0.97,
    alpha,
  ];
};

/**
 * Generates a valid Lottie v5.7+ JSON badge animation playable by @remotion/lottie.
 */
export const createEmotionLottieBadge = (
  primaryHex = '#38BDF8',
  secondaryHex = '#A855F7',
): LottieAnimationData => {
  const primary = hexToLottieRgba(primaryHex, 1);
  const secondary = hexToLottieRgba(secondaryHex, 1);
  const white: [number, number, number, number] = [1, 1, 1, 1];

  return {
    v: '5.7.1',
    fr: 30,
    ip: 0,
    op: 90,
    w: 200,
    h: 200,
    nm: 'emotion-pulse-badge',
    ddd: 0,
    assets: [],
    layers: [
      {
        ddd: 0,
        ind: 1,
        ty: 4,
        nm: 'core-star',
        sr: 1,
        ks: {
          o: {a: 0, k: 100},
          r: {
            a: 1,
            k: [
              {t: 0, s: [0], e: [360], i: {x: [0.5], y: [0.5]}, o: {x: [0.5], y: [0.5]}},
              {t: 90, s: [360]},
            ],
          },
          p: {a: 0, k: [100, 100, 0]},
          a: {a: 0, k: [0, 0, 0]},
          s: {
            a: 1,
            k: [
              {t: 0, s: [92, 92, 100], e: [108, 108, 100], i: {x: [0.42, 0.42, 0.42], y: [0, 0, 0]}, o: {x: [0.58, 0.58, 0.58], y: [1, 1, 1]}},
              {t: 45, s: [108, 108, 100], e: [92, 92, 100], i: {x: [0.42, 0.42, 0.42], y: [0, 0, 0]}, o: {x: [0.58, 0.58, 0.58], y: [1, 1, 1]}},
              {t: 90, s: [92, 92, 100]},
            ],
          },
        },
        ao: 0,
        shapes: [
          {
            ty: 'gr',
            nm: 'star-group',
            it: [
              {
                ty: 'sr',
                sy: 1,
                d: 1,
                pt: {a: 0, k: 4},
                p: {a: 0, k: [0, 0]},
                r: {a: 0, k: 0},
                ir: {a: 0, k: 16},
                is: {a: 0, k: 0},
                or: {a: 0, k: 36},
                os: {a: 0, k: 0},
                nm: 'Polystar',
              },
              {
                ty: 'fl',
                c: {a: 0, k: white},
                o: {a: 0, k: 95},
                r: 1,
                nm: 'Fill',
              },
              {
                ty: 'tr',
                p: {a: 0, k: [0, 0]},
                a: {a: 0, k: [0, 0]},
                s: {a: 0, k: [100, 100]},
                r: {a: 0, k: 0},
                o: {a: 0, k: 100},
              },
            ],
          },
        ],
        ip: 0,
        op: 90,
        st: 0,
        bm: 0,
      },
      {
        ddd: 0,
        ind: 2,
        ty: 4,
        nm: 'inner-ring',
        sr: 1,
        ks: {
          o: {a: 0, k: 100},
          r: {
            a: 1,
            k: [
              {t: 0, s: [0], e: [-180], i: {x: [0.5], y: [0.5]}, o: {x: [0.5], y: [0.5]}},
              {t: 90, s: [-180]},
            ],
          },
          p: {a: 0, k: [100, 100, 0]},
          a: {a: 0, k: [0, 0, 0]},
          s: {a: 0, k: [100, 100, 100]},
        },
        ao: 0,
        shapes: [
          {
            ty: 'gr',
            nm: 'ring-group',
            it: [
              {
                ty: 'el',
                d: 1,
                s: {a: 0, k: [108, 108]},
                p: {a: 0, k: [0, 0]},
                nm: 'Ellipse',
              },
              {
                ty: 'st',
                c: {a: 0, k: primary},
                o: {a: 0, k: 100},
                w: {a: 0, k: 8},
                lc: 2,
                lj: 2,
                d: [
                  {n: 'd', nm: 'dash', v: {a: 0, k: 42}},
                  {n: 'g', nm: 'gap', v: {a: 0, k: 18}},
                ],
                nm: 'Stroke',
              },
              {
                ty: 'tr',
                p: {a: 0, k: [0, 0]},
                a: {a: 0, k: [0, 0]},
                s: {a: 0, k: [100, 100]},
                r: {a: 0, k: 0},
                o: {a: 0, k: 100},
              },
            ],
          },
        ],
        ip: 0,
        op: 90,
        st: 0,
        bm: 0,
      },
      {
        ddd: 0,
        ind: 3,
        ty: 4,
        nm: 'pulse-halo',
        sr: 1,
        ks: {
          o: {
            a: 1,
            k: [
              {t: 0, s: [85], e: [12], i: {x: [0.42], y: [0]}, o: {x: [0.58], y: [1]}},
              {t: 45, s: [12], e: [85], i: {x: [0.42], y: [0]}, o: {x: [0.58], y: [1]}},
              {t: 90, s: [85]},
            ],
          },
          r: {a: 0, k: 0},
          p: {a: 0, k: [100, 100, 0]},
          a: {a: 0, k: [0, 0, 0]},
          s: {
            a: 1,
            k: [
              {t: 0, s: [82, 82, 100], e: [118, 118, 100], i: {x: [0.42, 0.42, 0.42], y: [0, 0, 0]}, o: {x: [0.58, 0.58, 0.58], y: [1, 1, 1]}},
              {t: 45, s: [118, 118, 100], e: [82, 82, 100], i: {x: [0.42, 0.42, 0.42], y: [0, 0, 0]}, o: {x: [0.58, 0.58, 0.58], y: [1, 1, 1]}},
              {t: 90, s: [82, 82, 100]},
            ],
          },
        },
        ao: 0,
        shapes: [
          {
            ty: 'gr',
            nm: 'halo-group',
            it: [
              {
                ty: 'el',
                d: 1,
                s: {a: 0, k: [148, 148]},
                p: {a: 0, k: [0, 0]},
                nm: 'Halo',
              },
              {
                ty: 'st',
                c: {a: 0, k: secondary},
                o: {a: 0, k: 85},
                w: {a: 0, k: 4},
                lc: 2,
                lj: 2,
                nm: 'Stroke',
              },
              {
                ty: 'tr',
                p: {a: 0, k: [0, 0]},
                a: {a: 0, k: [0, 0]},
                s: {a: 0, k: [100, 100]},
                r: {a: 0, k: 0},
                o: {a: 0, k: 100},
              },
            ],
          },
        ],
        ip: 0,
        op: 90,
        st: 0,
        bm: 0,
      },
    ],
  };
};
