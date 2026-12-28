/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AsciiCanvas } from './components/AsciiCanvas';
import { CodeModal } from './components/CodeModal';
import { ControlBar } from './components/ControlBar';
import {
  FramingMode,
  PHASE_MARKS,
  PORTRAIT_IMAGE_URL,
  PaletteMode,
  StyleMode,
  TOTAL_DURATION_SEC,
  TimelineState,
  getTimelineState,
} from './utils/asciiMath';
import { SampledPortrait, samplePortraitToAscii } from './utils/portraitSampler';

function getInitialParam(key: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

export default function App() {
  const initialFraming: FramingMode =
    getInitialParam('framing') === 'full' ? 'full' : 'face';
  const initialPaletteParam = getInitialParam('palette');
  const initialPalette: PaletteMode =
    initialPaletteParam === 'silver' || initialPaletteParam === 'color'
      ? initialPaletteParam
      : 'champagne';
  const initialStyle: StyleMode =
    getInitialParam('style') === 'grid' ? 'grid' : 'stippled';
  const initialTimeParam = Number(getInitialParam('t'));
  const hasInitialTime = Number.isFinite(initialTimeParam) && getInitialParam('t') !== null;
  const startTime = hasInitialTime
    ? Math.max(0, Math.min(TOTAL_DURATION_SEC, initialTimeParam))
    : 0;
  const startPaused = getInitialParam('pause') === '1';

  const [framing, setFraming] = useState<FramingMode>(initialFraming);
  const [style, setStyle] = useState<StyleMode>(initialStyle);
  const [palette, setPalette] = useState<PaletteMode>(initialPalette);
  const [portrait, setPortrait] = useState<SampledPortrait | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(!startPaused);
  const [codeOpen, setCodeOpen] = useState<boolean>(false);
  const [manualViewActive, setManualViewActive] = useState<boolean>(false);
  const [renderVersion, setRenderVersion] = useState<number>(0);
  const [timeline, setTimeline] = useState<TimelineState>(() =>
    getTimelineState(startTime, initialFraming)
  );

  const timeRef = useRef<number>(startTime);
  const manualViewRef = useRef({
    active: false,
    zoom: 1,
    panX: 0,
    panY: 0,
  });

  // Sample image offscreen into pure ASCII glyphs whenever framing/style/palette changes
  useEffect(() => {
    let cancelled = false;
    setError(null);
    samplePortraitToAscii(PORTRAIT_IMAGE_URL, framing, style, palette)
      .then((result) => {
        if (!cancelled) {
          setPortrait(result);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to process portrait.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [framing, style, palette]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && timeRef.current >= TOTAL_DURATION_SEC - 0.05) {
        timeRef.current = 0;
      }
      return !prev;
    });
  }, []);

  const handleReplay = useCallback(() => {
    manualViewRef.current.active = false;
    manualViewRef.current.panX = 0;
    manualViewRef.current.panY = 0;
    setManualViewActive(false);
    timeRef.current = 0;
    setTimeline(getTimelineState(0, framing));
    setRenderVersion((v) => v + 1);
    setIsPlaying(true);
  }, [framing]);

  const handleScrub = useCallback(
    (nextTime: number) => {
      manualViewRef.current.active = false;
      manualViewRef.current.panX = 0;
      manualViewRef.current.panY = 0;
      setManualViewActive(false);
      timeRef.current = nextTime;
      setTimeline(getTimelineState(nextTime, framing));
      setRenderVersion((v) => v + 1);
    },
    [framing]
  );

  const handleJumpToEyes = useCallback(() => {
    manualViewRef.current.active = false;
    manualViewRef.current.panX = 0;
    manualViewRef.current.panY = 0;
    setManualViewActive(false);
    timeRef.current = PHASE_MARKS.zoomEnd;
    setTimeline(getTimelineState(PHASE_MARKS.zoomEnd, framing));
    setRenderVersion((v) => v + 1);
    setIsPlaying(false);
  }, [framing]);

  const handleResetView = useCallback(() => {
    manualViewRef.current.active = false;
    manualViewRef.current.panX = 0;
    manualViewRef.current.panY = 0;
    setManualViewActive(false);
    setRenderVersion((v) => v + 1);
  }, []);

  // Keyboard shortcuts: Space (play/pause), R (replay), C (code modal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.code === 'Space' && !codeOpen) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        handleReplay();
      } else if ((e.key === 'c' || e.key === 'C') && !e.metaKey && !e.ctrlKey) {
        setCodeOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [codeOpen, handleReplay, handleTogglePlay]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black text-[#e7dfd5]">
      {/* Subtle minimal corner title */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4 sm:px-7 sm:py-5">
        <h1 className="text-sm font-medium tracking-[0.02em] text-[#e7dfd5]/78 whitespace-nowrap">
          Lumina ASCII
        </h1>
        <span className="text-xs font-mono text-[#e7dfd5]/45 whitespace-nowrap">
          {timeline.phaseLabel}
        </span>
      </header>

      {/* Pure ASCII portrait canvas — zero visible <img> rendered */}
      <AsciiCanvas
        portrait={portrait}
        framing={framing}
        style={style}
        palette={palette}
        timeRef={timeRef}
        renderVersion={renderVersion}
        isPlaying={isPlaying}
        loopEnabled={true}
        manualViewRef={manualViewRef}
        onTimelineTick={setTimeline}
        onManualViewChange={setManualViewActive}
      />

      {/* Brief initial sampling state */}
      {!portrait && !error && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center bg-black">
          <p className="font-mono text-xs tracking-wide text-[#e7dfd5]/65">
            Converting portrait to ASCII…
          </p>
        </div>
      )}

      {/* Error fallback */}
      {error && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black p-6">
          <div className="max-w-sm rounded-xl border border-[#e7dfd5]/15 bg-[#0e0c0a] p-5 text-center">
            <p className="text-sm font-medium text-[#f5efe7]">Portrait could not be processed</p>
            <p className="mt-1.5 text-xs text-[#e7dfd5]/65">{error}</p>
          </div>
        </div>
      )}

      {/* Floating minimalist control bar */}
      <ControlBar
        timeline={timeline}
        isPlaying={isPlaying}
        framing={framing}
        style={style}
        palette={palette}
        manualViewActive={manualViewActive}
        onTogglePlay={handleTogglePlay}
        onReplay={handleReplay}
        onScrub={handleScrub}
        onJumpToEyes={handleJumpToEyes}
        onResetView={handleResetView}
        onChangeFraming={setFraming}
        onChangeStyle={setStyle}
        onChangePalette={setPalette}
        onOpenCode={() => setCodeOpen(true)}
      />

      {/* Real generated ASCII text & standalone HTML modal */}
      <CodeModal
        open={codeOpen}
        portrait={portrait}
        palette={palette}
        onClose={() => setCodeOpen(false)}
      />
    </main>
  );
}
