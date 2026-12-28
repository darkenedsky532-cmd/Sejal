export const PORTRAIT_IMAGE_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-28_at_22.13.09_021011d5.jpeg';

export type FramingMode = 'face' | 'full';
export type PaletteMode = 'champagne' | 'silver' | 'color';
export type StyleMode = 'stippled' | 'grid';
export type TimelinePhase = 'swirl' | 'assemble' | 'portrait' | 'zoom' | 'hold';

export const TOTAL_DURATION_SEC = 18.5;

export const PHASE_MARKS = {
  swirlEnd: 1.9,
  assembleEnd: 5.4,
  portraitHoldEnd: 7.3,
  zoomEnd: 15.2,
  total: TOTAL_DURATION_SEC,
} as const;

export const PHASE_LABELS: Record<TimelinePhase, string> = {
  swirl: 'Swirl',
  assemble: 'Assemble',
  portrait: 'Portrait',
  zoom: 'Eye zoom',
  hold: 'Close-up',
};

/**
 * Normalized coordinates (0..1) inside the 720x1187 source portrait.
 * Measured directly against the user's attached photograph.
 */
export const LANDMARKS = {
  faceCenter: { x: 0.568, y: 0.29 },
  leftEye: { x: 0.486, y: 0.270 }, // viewer's left (her right eye)
  rightEye: { x: 0.680, y: 0.270 }, // viewer's right (her left eye)
  eyeMidpoint: { x: 0.583, y: 0.270 },
  bindi: { x: 0.572, y: 0.207 },
  noseRing: { x: 0.548, y: 0.368 },
  // Three white carousel dots overlaid on the left side of the screenshot
  carouselDots: [
    { x: 0.172, y: 0.382, r: 0.028 },
    { x: 0.220, y: 0.382, r: 0.028 },
    { x: 0.265, y: 0.382, r: 0.028 },
  ],
} as const;

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getCropRect(mode: FramingMode): CropRect {
  if (mode === 'face') {
    // Balanced portrait crop: hair crown, both sides of hair, earrings, nath, smile & hint of necklace
    return { x: 0.22, y: 0.02, w: 0.72, h: 0.56 };
  }
  // Full portrait showing head, gold necklace, and maroon saree with gold border
  return { x: 0.06, y: 0.0, w: 0.94, h: 0.97 };
}

/** Deterministic 2D hash returning [0, 1). */
export function hash2D(x: number, y: number, seed = 1337): number {
  let n = Math.imul(Math.floor(x) ^ seed, 374761393);
  n = Math.imul(n + Math.imul(Math.floor(y), 668265263), 1274126177);
  n ^= n >>> 16;
  return ((n >>> 0) % 100000) / 100000;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export function easeInOutCubic(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function easeInOutQuart(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;
}

/**
 * Suppresses the 3 white carousel indicator dots from the original screenshot
 * by checking localized dot masks and bright neutral luminance.
 */
export function getDotSuppressionFactor(
  nx: number,
  ny: number,
  r: number,
  g: number,
  b: number
): number {
  let maxMask = 0;
  for (const dot of LANDMARKS.carouselDots) {
    const dx = (nx - dot.x) / dot.r;
    const dy = (ny - dot.y) / (dot.r * 0.65);
    const d = Math.hypot(dx, dy);
    if (d < 1.38) {
      const m = 1 - smoothstep(0.62, 1.38, d);
      if (m > maxMask) maxMask = m;
    }
  }
  if (maxMask <= 0) return 0;

  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  const whiteness = smoothstep(0.6, 0.86, lum) * (1 - smoothstep(0.18, 0.45, sat));
  return maxMask * whiteness;
}

/**
 * Returns [0..1] smooth organic subject mask in source normalized coordinates.
 * Never uses hard rectangular cutoffs — every edge dissolves gracefully into pure #000000.
 */
export function computeSubjectMask(nx: number, ny: number, mode: FramingMode): number {
  if (mode === 'face') {
    // Generous head + cheek + hair oval centered cleanly on the face
    const hx = (nx - 0.575) / 0.305;
    const hy = (ny - 0.275) / 0.245;
    const headMask = 1 - smoothstep(0.68, 1.15, Math.hypot(hx, hy));

    // Neck & upper collarbone/necklace soft fade below chin
    const nxDist = (nx - 0.575) / 0.255;
    const nyDist = (ny - 0.45) / 0.135;
    const neckMask = 1 - smoothstep(0.55, 1.08, Math.hypot(nxDist, nyDist));

    // Soft side hair presence on both sides
    const leftHair =
      1 - smoothstep(0.65, 1.18, Math.hypot((nx - 0.375) / 0.165, (ny - 0.37) / 0.18));
    const rightHair =
      1 - smoothstep(0.65, 1.18, Math.hypot((nx - 0.785) / 0.165, (ny - 0.39) / 0.18));

    const combined = Math.max(headMask, neckMask * 0.9, leftHair * 0.78, rightHair * 0.72);
    const topFade = smoothstep(0.02, 0.085, ny);
    const bottomFade = 1 - smoothstep(0.495, 0.575, ny);
    const leftFade = smoothstep(0.22, 0.31, nx);
    const rightFade = 1 - smoothstep(0.84, 0.94, nx);

    return clamp01(combined * topFade * bottomFade * leftFade * rightFade);
  }

  // Full portrait mode: smooth continuous feather around head/shoulders/saree (zero boxy steps!)
  const upperHead =
    1 - smoothstep(0.72, 1.18, Math.hypot((nx - 0.575) / 0.33, (ny - 0.255) / 0.26));
  const torsoOval =
    1 - smoothstep(0.72, 1.18, Math.hypot((nx - 0.52) / 0.48, (ny - 0.72) / 0.34));
  const combined = Math.max(upperHead, torsoOval);

  const topFade = smoothstep(0.015, 0.065, ny);
  const bottomFade = 1 - smoothstep(0.88, 0.965, ny);
  const leftFade = smoothstep(0.06, 0.17, nx);
  const rightFade = 1 - smoothstep(0.90, 0.99, nx);

  return clamp01(combined * topFade * bottomFade * leftFade * rightFade);
}

/**
 * Smoothly attenuates bright cream/pink indoor walls peeking around the hair crown
 * using soft radial distance (zero hard rectangular lines).
 */
export function computeWallKillFactor(
  nx: number,
  ny: number,
  r: number,
  g: number,
  b: number,
  mode: FramingMode
): number {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Core face, ears, nose ring, chin & cheek zone stays 100% untouched
  const faceDist = Math.hypot((nx - 0.572) / 0.225, (ny - 0.305) / 0.195);
  const faceProtection = 1 - smoothstep(0.76, 1.12, faceDist);

  // Full mode also protects the neck, gold necklace, and maroon saree below y=0.45
  const torsoProtection = mode === 'full' ? smoothstep(0.42, 0.58, ny) : 0;
  const protectedZone = Math.max(faceProtection, torsoProtection);

  // Soft upper background attenuation: bright neutral/pink walls fade smoothly into black
  const upperBand = 1 - smoothstep(0.32, 0.50, ny);
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  // Indoor cream/pink wall is bright and relatively low saturation
  const looksLikeWall = smoothstep(0.36, 0.62, lum) * (1 - smoothstep(0.24, 0.48, sat));

  const killStrength = upperBand * looksLikeWall * (1 - protectedZone);
  return clamp01(1 - killStrength * 0.92);
}

/**
 * Gentle localized proximity factor around both eyes for natural local sharpness
 * and slight sclera/catchlight clarity (no artificial rings!).
 */
export function computeEyeEnhancement(nx: number, ny: number): {
  proximity: number;
  irisBoost: number;
  ringHighlight: number;
} {
  const eyes = [LANDMARKS.leftEye, LANDMARKS.rightEye];
  let bestProx = 0;

  for (const eye of eyes) {
    const dx = (nx - eye.x) / 0.072;
    const dy = (ny - eye.y) / 0.036;
    const d = Math.hypot(dx, dy);
    if (d < 1.35) {
      const prox = 1 - smoothstep(0.3, 1.35, d);
      if (prox > bestProx) bestProx = prox;
    }
  }

  return {
    proximity: bestProx,
    irisBoost: bestProx * 0.4,
    ringHighlight: 0,
  };
}

/**
 * 3x3 unsharp mask on a grayscale luminance buffer [0..1].
 * Sharpens eyelashes, eyebrows, ornate nose ring, bindi, and hair strands.
 */
export function applyUnsharpMask(
  lum: Float32Array,
  width: number,
  height: number,
  amount = 0.65
): Float32Array {
  const out = new Float32Array(lum.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[idx] = lum[idx];
        continue;
      }
      const blur =
        (lum[idx - width - 1] +
          lum[idx - width] * 2 +
          lum[idx - width + 1] +
          lum[idx - 1] * 2 +
          lum[idx] * 4 +
          lum[idx + 1] * 2 +
          lum[idx + width - 1] +
          lum[idx + width] * 2 +
          lum[idx + width + 1]) /
        16;
      const sharpened = lum[idx] + (lum[idx] - blur) * amount;
      out[idx] = clamp01(sharpened);
    }
  }
  return out;
}

/**
 * Curated optically-even ASCII character ramps:
 * Stippled mode avoids sparse chaotic brackets so smooth skin gradients stay velvety
 * and photographic while remaining unmistakably crisp ASCII up close.
 */
export const ASCII_RAMP_STIPPLED =
  ' .,:;-=+*oxncvzrjftkdhbmqwgp0OQX#MW8%B@';

export const ASCII_RAMP_GRID = ' .:-=+*#%@';

/** Maps normalized luminance [0..1] to an ASCII character with optional subtle organic variation. */
export function luminanceToChar(
  lum: number,
  seed: number,
  style: StyleMode
): string {
  const clamped = clamp01(lum);
  if (clamped < 0.03) return ' ';

  const ramp = style === 'stippled' ? ASCII_RAMP_STIPPLED : ASCII_RAMP_GRID;
  const maxIdx = ramp.length - 1;

  if (style === 'stippled') {
    // Organic micro-variation eliminates sterile banding across cheeks and forehead
    const jitter = (seed - 0.5) * 0.14;
    const idx = Math.round(clamp01(Math.pow(clamped, 0.85) + jitter) * maxIdx);
    return ramp[Math.max(1, Math.min(maxIdx, idx))];
  }

  const idx = Math.round(clamped * maxIdx);
  return ramp[Math.max(1, Math.min(maxIdx, idx))];
}

/**
 * Converts normalized luminance and optional source RGB to a CSS RGB tuple [r, g, b].
 * Uses gentle ink-coverage gamma compensation so ASCII faces stay luminous on pure #000000
 * rather than double-darkening midtones.
 */
export function getGlyphRgb(
  lum: number,
  srcR: number,
  srcG: number,
  srcB: number,
  palette: PaletteMode
): [number, number, number] {
  const l = clamp01(lum);

  if (palette === 'silver') {
    const v = Math.round(Math.pow(l, 0.68) * 250);
    return [v, v, Math.min(255, Math.round(v * 1.02))];
  }

  if (palette === 'color') {
    // Warm editorial original color on pure black (maroon saree, gold nath & necklace, natural skin)
    const boost = 0.42 + 0.92 * Math.pow(l, 0.68);
    const gray = 0.299 * srcR + 0.587 * srcG + 0.114 * srcB;
    const mix = 0.78;
    const r = (srcR * mix + gray * (1 - mix)) * boost * 1.05;
    const g = (srcG * mix + gray * (1 - mix)) * boost * 0.99;
    const b = (srcB * mix + gray * (1 - mix)) * boost * 0.94;
    return [
      Math.max(0, Math.min(255, Math.round(r))),
      Math.max(0, Math.min(255, Math.round(g))),
      Math.max(0, Math.min(255, Math.round(b))),
    ];
  }

  // Default: 'champagne' — warm velvety silver-taupe-ivory matching the reference video
  const tone = Math.pow(l, 0.82);
  const r = Math.round(tone * 246);
  const g = Math.round(tone * 230);
  const b = Math.round(tone * 212);
  return [r, g, b];
}

export interface TimelineState {
  time: number;
  phase: TimelinePhase;
  phaseLabel: string;
  swirlFactor: number;
  assemblyProgress: number;
  cameraZoom: number;
  targetNormX: number;
  targetNormY: number;
  shimmer: number;
}

export function sourceToCropNorm(
  sx: number,
  sy: number,
  crop: CropRect
): { x: number; y: number } {
  return {
    x: (sx - crop.x) / crop.w,
    y: (sy - crop.y) / crop.h,
  };
}

/**
 * Pure timeline state machine driving the entire cinematic sequence:
 * 0.0–1.9s:  Swirl (turbulent luminous ASCII vortex emerging out of black)
 * 1.9–5.4s:  Assemble (wave of glyphs sweeps & locks onto the portrait)
 * 5.4–7.3s:  Portrait (breathes in crisp full-face stillness)
 * 7.3–15.2s: Eye zoom (slow hypnotic lens push directly into both eyes)
 * 15.2–18.5s: Hold (dramatic close-up framing both expressive ASCII eyes)
 */
export function getTimelineState(
  rawTime: number,
  mode: FramingMode
): TimelineState {
  const t = Math.max(0, Math.min(TOTAL_DURATION_SEC, rawTime));
  const crop = getCropRect(mode);
  const eyesInCrop = sourceToCropNorm(
    LANDMARKS.eyeMidpoint.x,
    LANDMARKS.eyeMidpoint.y,
    crop
  );
  const centerInCrop = { x: 0.5, y: mode === 'face' ? 0.51 : 0.48 };

  let phase: TimelinePhase = 'swirl';
  if (t < PHASE_MARKS.swirlEnd) phase = 'swirl';
  else if (t < PHASE_MARKS.assembleEnd) phase = 'assemble';
  else if (t < PHASE_MARKS.portraitHoldEnd) phase = 'portrait';
  else if (t < PHASE_MARKS.zoomEnd) phase = 'zoom';
  else phase = 'hold';

  const swirlDecay =
    t < 0.75
      ? 1
      : 1 - easeOutCubic((t - 0.75) / (PHASE_MARKS.assembleEnd - 0.75));
  const swirlFactor = clamp01(swirlDecay);

  const assemblyProgress =
    t < 0.3
      ? 0
      : clamp01((t - 0.3) / (PHASE_MARKS.assembleEnd - 0.3));

  // Framed so BOTH eyes, eyelashes, bridge of nose, brows & bindi sit cleanly above the control bar
  const maxZoom = mode === 'face' ? 2.48 : 4.15;
  let zoomFrac = 0;
  if (t >= PHASE_MARKS.portraitHoldEnd) {
    zoomFrac = easeInOutQuart(
      (t - PHASE_MARKS.portraitHoldEnd) /
        (PHASE_MARKS.zoomEnd - PHASE_MARKS.portraitHoldEnd)
    );
  }
  const breathing =
    phase === 'portrait'
      ? Math.sin((t - PHASE_MARKS.assembleEnd) * 1.4) * 0.012
      : phase === 'hold'
        ? Math.sin((t - PHASE_MARKS.zoomEnd) * 0.9) * 0.016
        : 0;
  const cameraZoom = Math.pow(maxZoom, zoomFrac) * (1 + breathing);

  const panBlend = easeInOutCubic(zoomFrac);
  const targetNormX = centerInCrop.x + (eyesInCrop.x - centerInCrop.x) * panBlend;
  const targetNormY = centerInCrop.y + (eyesInCrop.y - centerInCrop.y) * panBlend;

  const shimmer =
    phase === 'swirl'
      ? 0.9
      : phase === 'assemble'
        ? 0.45
        : phase === 'hold'
          ? 0.2
          : 0.14;

  return {
    time: t,
    phase,
    phaseLabel: PHASE_LABELS[phase],
    swirlFactor,
    assemblyProgress,
    cameraZoom,
    targetNormX,
    targetNormY,
    shimmer,
  };
}

export function buildAsciiText(chars: string[], cols: number, rows: number): string {
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const start = r * cols;
    lines.push(chars.slice(start, start + cols).join(''));
  }
  return lines.join('\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a real, self-contained single-file HTML document containing ONLY
 * the generated ASCII art (zero original <img> tags or external image URLs).
 */
export function buildStandaloneHtml(
  asciiText: string,
  palette: PaletteMode,
  title = 'ASCII Portrait'
): string {
  const accent =
    palette === 'silver' ? '#eef0f4' : palette === 'color' ? '#f0dfd0' : '#f2e8dc';
  const safeTitle = escapeHtml(title);
  const jsonText = JSON.stringify(asciiText);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%;
      background: #000000; color: ${accent};
      overflow: hidden;
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <canvas id="scene"></canvas>
  <script>
    const ASCII_ART = ${jsonText};
    const rows = ASCII_ART.split("\\n");
    const rowCount = rows.length;
    const colCount = rows[0] ? rows[0].length : 1;
    const canvas = document.getElementById("scene");
    const ctx = canvas.getContext("2d");

    const pts = [];
    for (let r = 0; r < rowCount; r++) {
      const line = rows[r];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === " ") continue;
        const h = Math.sin((c + 1) * 12.9898 + (r + 1) * 78.233) * 43758.5453;
        const seed = h - Math.floor(h);
        const angle = seed * Math.PI * 2;
        const dist = 0.4 + seed * 1.1;
        pts.push({
          c, r, ch, seed,
          ox: Math.cos(angle) * dist,
          oy: Math.sin(angle) * dist,
          delay: (c / colCount) * 0.45 + seed * 0.25
        });
      }
    }

    let start = performance.now();
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener("resize", resize);
    resize();

    function easeOutCubic(t) {
      const u = 1 - Math.max(0, Math.min(1, t));
      return 1 - u * u * u;
    }

    function frame(now) {
      const elapsed = ((now - start) / 1000) % 16;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);

      const cellH = Math.min((h * 0.88) / rowCount, (w * 0.88) / (colCount * 0.62));
      const cellW = cellH * 0.62;
      const gridW = colCount * cellW;
      const gridH = rowCount * cellH;
      const ox = (w - gridW) / 2;
      const oy = (h - gridH) / 2;

      const zoomFrac = elapsed < 6.5 ? 0 : Math.min(1, (elapsed - 6.5) / 7.5);
      const easeZ = zoomFrac < 0.5
        ? 4 * zoomFrac * zoomFrac * zoomFrac
        : 1 - Math.pow(-2 * zoomFrac + 2, 3) / 2;
      const zoom = Math.pow(2.6, easeZ);
      const fx = ox + gridW * (0.5 + (0.51 - 0.5) * easeZ);
      const fy = oy + gridH * (0.5 + (0.45 - 0.5) * easeZ);

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-fx, -fy);
      ctx.font = cellH.toFixed(2) + "px monospace";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillStyle = "${accent}";

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const local = Math.max(0, Math.min(1, (elapsed - p.delay * 3.2) / 2.2));
        const e = easeOutCubic(local);
        const swirl = (1 - e) * 180;
        const spin = (1 - e) * 2.4;
        const x = ox + p.c * cellW + (p.ox * Math.cos(spin) - p.oy * Math.sin(spin)) * swirl;
        const y = oy + p.r * cellH + (p.ox * Math.sin(spin) + p.oy * Math.cos(spin)) * swirl;
        ctx.globalAlpha = 0.25 + 0.75 * e;
        ctx.fillText(p.ch, x, y);
      }
      ctx.restore();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  </script>
</body>
</html>`;
}
