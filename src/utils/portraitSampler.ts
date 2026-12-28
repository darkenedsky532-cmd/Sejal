import {
  ASCII_RAMP_GRID,
  ASCII_RAMP_STIPPLED,
  FramingMode,
  PaletteMode,
  StyleMode,
  applyUnsharpMask,
  buildAsciiText,
  clamp01,
  computeEyeEnhancement,
  computeSubjectMask,
  computeWallKillFactor,
  getCropRect,
  getDotSuppressionFactor,
  getGlyphRgb,
  hash2D,
  luminanceToChar,
} from './asciiMath';

export interface GlyphParticle {
  col: number;
  row: number;
  jx: number;
  jy: number;
  lum: number;
  srcR: number;
  srcG: number;
  srcB: number;
  char: string;
  seed: number;
  swirlAngle: number;
  swirlRadius: number;
  swirlSpin: number;
  delay: number;
  color: string;
  shadeBucket: number;
  rampIdx: number;
}

export interface SampledPortrait {
  cols: number;
  rows: number;
  cellAspect: number;
  cropAspect: number;
  glyphs: GlyphParticle[];
  asciiText: string;
  asciiTextCols: number;
  asciiTextRows: number;
  imageWidth: number;
  imageHeight: number;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadSourceImage(url: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load portrait source: ${url}`));
    img.src = url;
  });

  imageCache.set(url, promise);
  return promise;
}

/**
 * Samples the source portrait via an offscreen canvas (never rendering an <img>),
 * removes screenshot carousel dots and background walls smoothly, sharpens facial
 * features, and generates crisp photorealistic ASCII glyphs + readable plain text.
 */
export async function samplePortraitToAscii(
  url: string,
  framing: FramingMode,
  style: StyleMode,
  palette: PaletteMode
): Promise<SampledPortrait> {
  const img = await loadSourceImage(url);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  const crop = getCropRect(framing);
  const sx = crop.x * iw;
  const sy = crop.y * ih;
  const sw = crop.w * iw;
  const sh = crop.h * ih;
  const cropAspect = sw / sh;

  // Dense yet fast sampling resolution so individual eyes, lashes, nath & bindi read cleanly
  const cols = framing === 'face' ? 168 : 156;
  const cellAspect = style === 'stippled' ? 0.72 : 0.62;
  const rows = Math.max(40, Math.round(cols / (cropAspect / cellAspect)));

  const offscreen = document.createElement('canvas');
  offscreen.width = cols;
  offscreen.height = rows;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);

  const imgData = ctx.getImageData(0, 0, cols, rows);
  const pixels = imgData.data;

  const total = cols * rows;
  const rawLum = new Float32Array(total);
  const rawR = new Float32Array(total);
  const rawG = new Float32Array(total);
  const rawB = new Float32Array(total);
  const maskBuf = new Float32Array(total);

  // Pass 1: erase white carousel dots, smooth subject mask, wall suppression, base luminance
  for (let r = 0; r < rows; r++) {
    const ny = crop.y + ((r + 0.5) / rows) * crop.h;
    for (let c = 0; c < cols; c++) {
      const nx = crop.x + ((c + 0.5) / cols) * crop.w;
      const idx = r * cols + c;
      const pIdx = idx * 4;

      let pr = pixels[pIdx];
      let pg = pixels[pIdx + 1];
      let pb = pixels[pIdx + 2];

      const dotSuppress = getDotSuppressionFactor(nx, ny, pr, pg, pb);
      if (dotSuppress > 0) {
        pr = pr * (1 - dotSuppress) + 22 * dotSuppress;
        pg = pg * (1 - dotSuppress) + 18 * dotSuppress;
        pb = pb * (1 - dotSuppress) + 20 * dotSuppress;
      }

      const subjectMask = computeSubjectMask(nx, ny, framing);
      const wallKill = computeWallKillFactor(nx, ny, pr, pg, pb, framing);
      const finalMask = clamp01(subjectMask * wallKill);
      maskBuf[idx] = finalMask;

      rawR[idx] = pr;
      rawG[idx] = pg;
      rawB[idx] = pb;

      const lum = (0.299 * pr + 0.587 * pg + 0.114 * pb) / 255;
      rawLum[idx] = lum * finalMask;
    }
  }

  // Pass 2: crisp 3x3 unsharp mask to define eyelashes, brows, lips, bindi & ornate nath
  const sharpened = applyUnsharpMask(rawLum, cols, rows, 0.85);

  // Pass 3: calibrate dynamic range strictly from the core masked face so highlights gleam cleanly
  let maxLum = 0.01;
  for (let i = 0; i < total; i++) {
    if (maskBuf[i] > 0.65 && sharpened[i] > maxLum) {
      maxLum = sharpened[i];
    }
  }
  const normScale = maxLum > 0.25 ? 0.98 / maxLum : 1;

  const glyphs: GlyphParticle[] = [];
  const ramp = style === 'stippled' ? ASCII_RAMP_STIPPLED : ASCII_RAMP_GRID;
  const maxRampIdx = ramp.length - 1;
  const SHADE_BUCKETS = 32;

  const gridCenterX = cols * 0.5;
  const gridCenterY = rows * 0.5;

  for (let r = 0; r < rows; r++) {
    const ny = crop.y + ((r + 0.5) / rows) * crop.h;
    for (let c = 0; c < cols; c++) {
      const nx = crop.x + ((c + 0.5) / cols) * crop.w;
      const idx = r * cols + c;
      const mask = maskBuf[idx];
      if (mask < 0.04) continue;

      const seed = hash2D(c, r, 4177);
      const seed2 = hash2D(c, r, 9133);
      const seed3 = hash2D(c, r, 2659);

      let lum = clamp01(sharpened[idx] * normScale);

      // Gentle natural lift around both eyes so dark irises, whites & lashes read crisply
      const eye = computeEyeEnhancement(nx, ny);
      if (eye.proximity > 0) {
        lum = clamp01(Math.pow(lum, 1 - eye.proximity * 0.14));
      }

      // Balanced studio tonal curve preserving silky hair & smooth skin shading on pure black
      lum = Math.pow(lum, 0.82);
      lum *= Math.pow(mask, 0.56);

      if (lum < 0.045) continue;

      const char = luminanceToChar(lum, seed, style);
      if (char === ' ') continue;

      const rampIdx = Math.max(1, Math.min(maxRampIdx, ramp.indexOf(char)));
      const [cr, cg, cb] = getGlyphRgb(lum, rawR[idx], rawG[idx], rawB[idx], palette);
      const shadeBucket = Math.max(
        0,
        Math.min(SHADE_BUCKETS - 1, Math.round(lum * (SHADE_BUCKETS - 1)))
      );

      const dx = c - gridCenterX;
      const dy = (r - gridCenterY) * (1 / cellAspect);
      const baseAngle = Math.atan2(dy, dx);
      const radialNorm = Math.hypot(dx, dy) / Math.max(gridCenterX, gridCenterY);
      const swirlAngle = baseAngle + (seed2 - 0.5) * 1.4;
      const swirlRadius = 0.45 + radialNorm * 0.72 + seed3 * 0.8;
      const swirlSpin = 1.6 + seed * 1.8;

      const wave =
        (1 - c / cols) * 0.36 +
        (r / rows) * 0.14 +
        radialNorm * 0.18 +
        seed * 0.28;
      const delay = clamp01(wave * 0.88);

      const jx = style === 'stippled' ? (seed2 - 0.5) * 0.22 : 0;
      const jy = style === 'stippled' ? (seed3 - 0.5) * 0.22 : 0;

      glyphs.push({
        col: c,
        row: r,
        jx,
        jy,
        lum,
        srcR: rawR[idx],
        srcG: rawG[idx],
        srcB: rawB[idx],
        char,
        seed,
        swirlAngle,
        swirlRadius,
        swirlSpin,
        delay,
        color: `rgb(${cr},${cg},${cb})`,
        shadeBucket,
        rampIdx,
      });
    }
  }

  // Generate clean readable plain-text ASCII export (~108 cols wide) for Code Modal / Copy / .txt
  const textCols = 108;
  const textRows = Math.max(24, Math.round(textCols / (cropAspect / 0.52)));
  const textCanvas = document.createElement('canvas');
  textCanvas.width = textCols;
  textCanvas.height = textRows;
  const tctx = textCanvas.getContext('2d', { willReadFrequently: true });
  const charsOut: string[] = [];

  if (tctx) {
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(img, sx, sy, sw, sh, 0, 0, textCols, textRows);
    const td = tctx.getImageData(0, 0, textCols, textRows).data;
    const tLum = new Float32Array(textCols * textRows);
    const tMask = new Float32Array(textCols * textRows);

    for (let r = 0; r < textRows; r++) {
      const ny = crop.y + ((r + 0.5) / textRows) * crop.h;
      for (let c = 0; c < textCols; c++) {
        const nx = crop.x + ((c + 0.5) / textCols) * crop.w;
        const i = r * textCols + c;
        const p = i * 4;
        let pr = td[p];
        let pg = td[p + 1];
        let pb = td[p + 2];
        const ds = getDotSuppressionFactor(nx, ny, pr, pg, pb);
        if (ds > 0) {
          pr = pr * (1 - ds) + 22 * ds;
          pg = pg * (1 - ds) + 18 * ds;
          pb = pb * (1 - ds) + 20 * ds;
        }
        const m = clamp01(
          computeSubjectMask(nx, ny, framing) *
            computeWallKillFactor(nx, ny, pr, pg, pb, framing)
        );
        tMask[i] = m;
        tLum[i] = ((0.299 * pr + 0.587 * pg + 0.114 * pb) / 255) * m;
      }
    }

    const tSharp = applyUnsharpMask(tLum, textCols, textRows, 0.72);
    let tMax = 0.01;
    for (let i = 0; i < tSharp.length; i++) {
      if (tMask[i] > 0.65 && tSharp[i] > tMax) tMax = tSharp[i];
    }
    const tScale = tMax > 0.25 ? 0.98 / tMax : 1;

    for (let r = 0; r < textRows; r++) {
      for (let c = 0; c < textCols; c++) {
        const i = r * textCols + c;
        if (tMask[i] < 0.06) {
          charsOut.push(' ');
          continue;
        }
        const v = clamp01(Math.pow(clamp01(tSharp[i] * tScale), 0.78) * Math.pow(tMask[i], 0.58));
        charsOut.push(luminanceToChar(v, hash2D(c, r, 73), 'stippled'));
      }
    }
  }

  const asciiText = buildAsciiText(charsOut, textCols, textRows);

  return {
    cols,
    rows,
    cellAspect,
    cropAspect,
    glyphs,
    asciiText,
    asciiTextCols: textCols,
    asciiTextRows: textRows,
    imageWidth: iw,
    imageHeight: ih,
  };
}
