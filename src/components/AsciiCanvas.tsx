import React, { useEffect, useRef } from 'react';
import {
  ASCII_RAMP_GRID,
  ASCII_RAMP_STIPPLED,
  FramingMode,
  PaletteMode,
  StyleMode,
  TOTAL_DURATION_SEC,
  TimelineState,
  clamp01,
  easeOutCubic,
  getTimelineState,
} from '../utils/asciiMath';
import { SampledPortrait } from '../utils/portraitSampler';

interface AsciiCanvasProps {
  portrait: SampledPortrait | null;
  framing: FramingMode;
  style: StyleMode;
  palette: PaletteMode;
  timeRef: React.MutableRefObject<number>;
  renderVersion: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  manualViewRef: React.MutableRefObject<{
    active: boolean;
    zoom: number;
    panX: number;
    panY: number;
  }>;
  onTimelineTick: (state: TimelineState) => void;
  onManualViewChange: (active: boolean) => void;
}

const SHADE_BUCKETS = 32;
const ATLAS_CELL = 28;

function buildGlyphAtlas(
  ramp: string,
  palette: Exclude<PaletteMode, 'color'>
): HTMLCanvasElement {
  const cols = ramp.length;
  const rows = SHADE_BUCKETS;
  const canvas = document.createElement('canvas');
  canvas.width = cols * ATLAS_CELL;
  canvas.height = rows * ATLAS_CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.font = `700 ${Math.round(ATLAS_CELL * 0.9)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let r = 0; r < rows; r++) {
    const lum = r / (rows - 1);
    const tone = Math.pow(lum, 0.66);
    const red = palette === 'silver' ? Math.round(tone * 250) : Math.round(tone * 252);
    const green = palette === 'silver' ? Math.round(tone * 252) : Math.round(tone * 238);
    const blue = palette === 'silver' ? Math.min(255, Math.round(tone * 255)) : Math.round(tone * 221);
    ctx.fillStyle = `rgb(${red},${green},${blue})`;

    for (let c = 1; c < cols; c++) {
      const ch = ramp[c];
      ctx.fillText(ch, c * ATLAS_CELL + ATLAS_CELL * 0.5, r * ATLAS_CELL + ATLAS_CELL * 0.52);
    }
  }

  return canvas;
}

export const AsciiCanvas: React.FC<AsciiCanvasProps> = ({
  portrait,
  framing,
  style,
  palette,
  timeRef,
  renderVersion,
  isPlaying,
  loopEnabled,
  manualViewRef,
  onTimelineTick,
  onManualViewChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const dirtyRef = useRef(true);
  const lastUiSyncRef = useRef(0);
  const dragRef = useRef<{
    dragging: boolean;
    lastX: number;
    lastY: number;
  }>({ dragging: false, lastX: 0, lastY: 0 });

  const propsRef = useRef({
    portrait,
    framing,
    style,
    palette,
    isPlaying,
    loopEnabled,
    onTimelineTick,
  });
  propsRef.current = {
    portrait,
    framing,
    style,
    palette,
    isPlaying,
    loopEnabled,
    onTimelineTick,
  };

  // Mark dirty whenever inputs change so paused state re-renders exactly once
  useEffect(() => {
    dirtyRef.current = true;
  }, [portrait, framing, style, palette, isPlaying, renderVersion]);

  // Pre-build sprite atlas whenever ramp style or monochrome palette changes
  useEffect(() => {
    if (palette === 'color') {
      atlasRef.current = null;
      dirtyRef.current = true;
      return;
    }
    const key = `${style}:${palette}`;
    if (atlasRef.current?.key !== key) {
      const ramp = style === 'stippled' ? ASCII_RAMP_STIPPLED : ASCII_RAMP_GRID;
      atlasRef.current = {
        key,
        canvas: buildGlyphAtlas(ramp, palette),
      };
      dirtyRef.current = true;
    }
  }, [style, palette]);

  // Main render loop — idles at 0% CPU when paused and not dirty
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let rafId = 0;
    let lastFrameMs = performance.now();
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      dirtyRef.current = true;
    };
    resize();
    window.addEventListener('resize', resize);

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameMs) / 1000));
      lastFrameMs = now;

      const {
        portrait: activePortrait,
        framing: activeFraming,
        style: activeStyle,
        palette: activePalette,
        isPlaying: playing,
        loopEnabled: loop,
        onTimelineTick: tickCb,
      } = propsRef.current;

      if (!playing && !dirtyRef.current) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      if (playing && activePortrait) {
        let nextTime = timeRef.current + dt;
        if (nextTime >= TOTAL_DURATION_SEC) {
          if (loop) {
            nextTime = 0;
            manualViewRef.current.active = false;
            manualViewRef.current.panX = 0;
            manualViewRef.current.panY = 0;
          } else {
            nextTime = TOTAL_DURATION_SEC;
          }
        }
        timeRef.current = nextTime;
      }

      dirtyRef.current = false;
      const tState = getTimelineState(timeRef.current, activeFraming);

      if (now - lastUiSyncRef.current > 60 || !playing) {
        lastUiSyncRef.current = now;
        tickCb(tState);
      }

      canvas.dataset.phase = tState.phase;
      canvas.dataset.zoom = tState.cameraZoom.toFixed(2);
      canvas.dataset.ready = activePortrait ? 'true' : 'false';

      // Clear frame to pure pitch black matching reference video
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      if (activePortrait) {
        const { cols, rows, cellAspect, glyphs } = activePortrait;

        const maxW = width * (activeFraming === 'face' ? 0.88 : 0.86);
        const maxH = height * (activeFraming === 'face' ? 0.80 : 0.80);
        const baseCellH = Math.min(maxH / rows, maxW / (cols * cellAspect));
        const baseCellW = baseCellH * cellAspect;
        const gridW = cols * baseCellW;
        const gridH = rows * baseCellH;

        const manual = manualViewRef.current;
        const zoom = manual.active ? manual.zoom : tState.cameraZoom;
        const focalX = tState.targetNormX * gridW + (manual.active ? manual.panX : 0);
        const focalY = tState.targetNormY * gridH + (manual.active ? manual.panY : 0);

        const cellH = baseCellH * zoom;
        const screenCenterX = width * 0.5;
        // Slightly higher than dead-center so the floating bottom bar never crowds her chin/neck
        const screenCenterY = height * (width < 640 ? 0.44 : 0.46);

        const atlas = atlasRef.current?.canvas ?? null;
        // Direct crisp vector glyphs across all modes for museum-grade sharpness matching Color mode
        const useDirectText = true;
        const swirlRadiusPx = Math.min(width, height) * 0.36;
        const elapsed = timeRef.current;
        const isSettled = tState.assemblyProgress >= 0.999 && tState.swirlFactor <= 0.001;
        const inSwirl = tState.swirlFactor > 0.05;

        if (useDirectText) {
          const fontSize = Math.max(4.2, cellH * (activeStyle === 'stippled' ? 1.0 : 0.94));
          ctx.font = `600 ${fontSize.toFixed(2)}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
        }

        const drawSize = cellH * (activeStyle === 'stippled' ? 1.12 : 1.02);
        const halfDraw = drawSize * 0.5;
        const pad = useDirectText ? cellH * 2 : drawSize * 2;
        const minX = -pad;
        const maxX = width + pad;
        const minY = -pad;
        const maxY = height + pad;

        // Subtle warm atmospheric core glow during the opening vortex burst
        if (inSwirl) {
          const grad = ctx.createRadialGradient(
            screenCenterX,
            screenCenterY,
            8,
            screenCenterX,
            screenCenterY,
            Math.max(width, height) * 0.44
          );
          grad.addColorStop(
            0,
            `rgba(205, 186, 162, ${(tState.swirlFactor * 0.16).toFixed(3)})`
          );
          grad.addColorStop(
            0.45,
            `rgba(120, 106, 92, ${(tState.swirlFactor * 0.06).toFixed(3)})`
          );
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);
        }

        const totalGlyphs = glyphs.length;
        ctx.globalAlpha = 1;
        let lastAlpha = 1;

        for (let i = 0; i < totalGlyphs; i++) {
          const g = glyphs[i];

          let gx = (g.col + g.jx) * baseCellW;
          let gy = (g.row + g.jy) * baseCellH;
          let alpha = 1;
          let bucket = g.shadeBucket;

          if (!isSettled) {
            const localStart = g.delay * 0.55;
            const localT = clamp01((tState.assemblyProgress - localStart) / 0.45);
            const settled = easeOutCubic(localT);
            const inv = 1 - settled;

            if (inv > 0.001) {
              // Fluid swirling ribbon motion reminiscent of the reference opening
              const wave = Math.sin(elapsed * 1.45 + g.row * 0.05 + g.col * 0.03);
              const swirlSpin = elapsed * 0.85 * tState.swirlFactor;
              const angle = g.swirlAngle + inv * g.swirlSpin + swirlSpin * 0.65 + wave * 0.35 * inv;
              const r = g.swirlRadius * swirlRadiusPx * inv * (0.68 + 0.32 * Math.sin(elapsed * 1.9 + g.seed * 9.2));
              gx += Math.cos(angle) * r * 1.24;
              gy += Math.sin(angle) * r * 0.78;

              // Keep swirling characters clearly luminous and unmistakable against pure black
              alpha = 0.58 + 0.42 * settled;
              if (inSwirl) {
                bucket = Math.min(SHADE_BUCKETS - 1, Math.round(bucket + inv * 9));
              }
            }
          }

          const sx = screenCenterX + (gx - focalX) * zoom;
          const sy = screenCenterY + (gy - focalY) * zoom;
          if (sx < minX || sx > maxX || sy < minY || sy > maxY) continue;

          if (Math.abs(alpha - lastAlpha) > 0.06) {
            ctx.globalAlpha = alpha;
            lastAlpha = alpha;
          }

          if (useDirectText) {
            ctx.fillStyle = g.color;
            ctx.fillText(g.char, sx, sy);
          } else if (atlas) {
            ctx.drawImage(
              atlas,
              g.rampIdx * ATLAS_CELL,
              bucket * ATLAS_CELL,
              ATLAS_CELL,
              ATLAS_CELL,
              sx - halfDraw,
              sy - halfDraw,
              drawSize,
              drawSize
            );
          }
        }

        ctx.globalAlpha = 1;

        // Soft outer vignette keeps portrait edges dissolving into pure #000000
        if (!manual.active && tState.cameraZoom < 2.2) {
          const edgeVignette = ctx.createRadialGradient(
            screenCenterX,
            screenCenterY,
            Math.min(width, height) * 0.32,
            screenCenterX,
            screenCenterY,
            Math.max(width, height) * 0.62
          );
          edgeVignette.addColorStop(0, 'rgba(0,0,0,0)');
          edgeVignette.addColorStop(1, 'rgba(0,0,0,0.62)');
          ctx.fillStyle = edgeVignette;
          ctx.fillRect(0, 0, width, height);
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [manualViewRef, timeRef]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const currentZoom = manualViewRef.current.active
      ? manualViewRef.current.zoom
      : getTimelineState(timeRef.current, framing).cameraZoom;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    manualViewRef.current.zoom = Math.max(0.75, Math.min(7.5, currentZoom * factor));
    if (!manualViewRef.current.active) {
      manualViewRef.current.active = true;
      onManualViewChange(true);
    }
    dirtyRef.current = true;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current.dragging = true;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    if (!manualViewRef.current.active) {
      const tState = getTimelineState(timeRef.current, framing);
      manualViewRef.current.active = true;
      manualViewRef.current.zoom = tState.cameraZoom;
      onManualViewChange(true);
    }

    const z = Math.max(0.75, manualViewRef.current.zoom);
    manualViewRef.current.panX -= dx / z;
    manualViewRef.current.panY -= dy / z;
    dirtyRef.current = true;
  };

  const handlePointerUp = () => {
    dragRef.current.dragging = false;
  };

  const handleDoubleClick = () => {
    manualViewRef.current.active = false;
    manualViewRef.current.panX = 0;
    manualViewRef.current.panY = 0;
    onManualViewChange(false);
    dirtyRef.current = true;
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="ascii-canvas"
      aria-label="Animated ASCII art portrait"
      className="block w-full h-full cursor-grab active:cursor-grabbing touch-none select-none"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    />
  );
};
