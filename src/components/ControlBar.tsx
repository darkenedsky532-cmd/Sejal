import React from 'react';
import { Code2, Pause, Play, RotateCcw, ZoomIn } from 'lucide-react';
import {
  FramingMode,
  PaletteMode,
  StyleMode,
  TOTAL_DURATION_SEC,
  TimelineState,
} from '../utils/asciiMath';

interface ControlBarProps {
  timeline: TimelineState;
  isPlaying: boolean;
  framing: FramingMode;
  style: StyleMode;
  palette: PaletteMode;
  manualViewActive: boolean;
  onTogglePlay: () => void;
  onReplay: () => void;
  onScrub: (time: number) => void;
  onJumpToEyes: () => void;
  onResetView: () => void;
  onChangeFraming: (m: FramingMode) => void;
  onChangeStyle: (s: StyleMode) => void;
  onChangePalette: (p: PaletteMode) => void;
  onOpenCode: () => void;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  timeline,
  isPlaying,
  framing,
  style,
  palette,
  manualViewActive,
  onTogglePlay,
  onReplay,
  onScrub,
  onJumpToEyes,
  onResetView,
  onChangeFraming,
  onChangeStyle,
  onChangePalette,
  onOpenCode,
}) => {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3 sm:px-6 sm:pb-5">
      <div
        className="pointer-events-auto w-full max-w-[920px] rounded-2xl border border-[#e7dfd5]/12 bg-black/78 px-3 py-2.5 sm:px-4 sm:py-3 backdrop-blur-md transition-opacity duration-200 hover:bg-black/88"
        style={{ boxShadow: '0 12px 40px rgba(0, 0, 0, 0.65)' }}
      >
        {/* Top row: timeline scrubber */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#f5efe7] transition-colors hover:bg-[#e7dfd5]/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/60"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={onReplay}
            aria-label="Replay swirl animation"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#e7dfd5]/75 transition-colors hover:bg-[#e7dfd5]/12 hover:text-[#f5efe7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <label className="sr-only" htmlFor="ascii-timeline">
            Animation timeline
          </label>
          <input
            id="ascii-timeline"
            type="range"
            min={0}
            max={TOTAL_DURATION_SEC}
            step={0.05}
            value={timeline.time}
            onChange={(e) => onScrub(parseFloat(e.target.value))}
            className="timeline-scrubber h-5 w-full flex-1"
          />

          <div className="hidden sm:flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-[#e7dfd5]/65 whitespace-nowrap">
            <span>{timeline.phaseLabel}</span>
            <span aria-hidden="true" className="text-[#e7dfd5]/30">
              ·
            </span>
            <span>{timeline.time.toFixed(1)}s</span>
          </div>

          <button
            type="button"
            onClick={manualViewActive ? onResetView : onJumpToEyes}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#e7dfd5]/85 transition-colors hover:bg-[#e7dfd5]/12 hover:text-[#f5efe7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/60 whitespace-nowrap"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span>{manualViewActive ? 'Reset' : 'Eyes'}</span>
          </button>
        </div>

        {/* Bottom row: clean segmented controls + ASCII Code action */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#e7dfd5]/10 pt-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
            {/* Framing toggle */}
            <div
              role="group"
              aria-label="Portrait framing"
              className="flex items-center gap-0.5 rounded-lg bg-[#e7dfd5]/[0.06] p-0.5"
            >
              {(['face', 'full'] as FramingMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeFraming(m)}
                  aria-pressed={framing === m}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/50 ${
                    framing === m
                      ? 'bg-[#e7dfd5] text-black'
                      : 'text-[#e7dfd5]/70 hover:text-[#f5efe7]'
                  }`}
                >
                  {m === 'face' ? 'Face' : 'Full'}
                </button>
              ))}
            </div>

            {/* Style toggle */}
            <div
              role="group"
              aria-label="ASCII texture style"
              className="flex items-center gap-0.5 rounded-lg bg-[#e7dfd5]/[0.06] p-0.5"
            >
              {(['stippled', 'grid'] as StyleMode[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onChangeStyle(s)}
                  aria-pressed={style === s}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/50 ${
                    style === s
                      ? 'bg-[#e7dfd5] text-black'
                      : 'text-[#e7dfd5]/70 hover:text-[#f5efe7]'
                  }`}
                >
                  {s === 'stippled' ? 'Stippled' : 'Grid'}
                </button>
              ))}
            </div>

            {/* Palette toggle */}
            <div
              role="group"
              aria-label="Color palette"
              className="flex items-center gap-0.5 rounded-lg bg-[#e7dfd5]/[0.06] p-0.5"
            >
              {(
                [
                  { id: 'champagne', label: 'Warm' },
                  { id: 'silver', label: 'Silver' },
                  { id: 'color', label: 'Color' },
                ] as { id: PaletteMode; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangePalette(p.id)}
                  aria-pressed={palette === p.id}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/50 ${
                    palette === p.id
                      ? 'bg-[#e7dfd5] text-black'
                      : 'text-[#e7dfd5]/70 hover:text-[#f5efe7]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenCode}
            className="flex items-center gap-1.5 rounded-lg bg-[#f5efe7] px-3 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/70 whitespace-nowrap shrink-0"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>ASCII Code</span>
          </button>
        </div>
      </div>
    </div>
  );
};
