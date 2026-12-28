import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { PaletteMode, buildStandaloneHtml } from '../utils/asciiMath';
import { SampledPortrait } from '../utils/portraitSampler';

interface CodeModalProps {
  open: boolean;
  portrait: SampledPortrait | null;
  palette: PaletteMode;
  onClose: () => void;
}

type Tab = 'ascii' | 'html';

export const CodeModal: React.FC<CodeModalProps> = ({
  open,
  portrait,
  palette,
  onClose,
}) => {
  const [tab, setTab] = useState<Tab>('ascii');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const htmlSource = useMemo(() => {
    if (!portrait) return '';
    return buildStandaloneHtml(portrait.asciiText, palette, 'Lumina ASCII Portrait');
  }, [portrait, palette]);

  if (!open || !portrait) return null;

  const activeContent = tab === 'ascii' ? portrait.asciiText : htmlSource;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = activeContent;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const mime = tab === 'ascii' ? 'text/plain;charset=utf-8' : 'text/html;charset=utf-8';
    const blob = new Blob([activeContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tab === 'ascii' ? 'ascii-portrait.txt' : 'ascii-portrait.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ascii-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#e7dfd5]/15 bg-[#0b0a09] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7dfd5]/12 px-5 py-3.5">
          <div className="flex items-center gap-4">
            <h2 id="ascii-modal-title" className="text-sm font-semibold text-[#f5efe7] whitespace-nowrap">
              Generated ASCII Source
            </h2>
            <span className="hidden sm:inline text-xs font-mono text-[#e7dfd5]/50 tabular-nums whitespace-nowrap">
              {portrait.asciiTextCols} × {portrait.asciiTextRows} chars · {portrait.glyphs.length.toLocaleString()} live glyphs
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close code modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#e7dfd5]/70 transition-colors hover:bg-[#e7dfd5]/12 hover:text-[#f5efe7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5efe7]/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-toolbar: tabs + copy/download */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7dfd5]/10 bg-[#080706] px-5 py-2.5">
          <div role="tablist" aria-label="Export format" className="flex items-center gap-1 rounded-lg bg-[#e7dfd5]/[0.06] p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ascii'}
              onClick={() => setTab('ascii')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'ascii' ? 'bg-[#e7dfd5] text-black' : 'text-[#e7dfd5]/70 hover:text-[#f5efe7]'
              }`}
            >
              ASCII Art (.txt)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'html'}
              onClick={() => setTab('html')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'html' ? 'bg-[#e7dfd5] text-black' : 'text-[#e7dfd5]/70 hover:text-[#f5efe7]'
              }`}
            >
              Standalone HTML (.html)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg border border-[#e7dfd5]/15 px-3 py-1.5 text-xs font-medium text-[#f5efe7] transition-colors hover:bg-[#e7dfd5]/10 whitespace-nowrap"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded-lg bg-[#f5efe7] px-3 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-white whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Code surface */}
        <div className="ascii-scroll flex-1 overflow-auto bg-[#050505] p-4 sm:p-5">
          {tab === 'ascii' ? (
            <pre
              className="mx-auto w-fit font-mono text-[6px] leading-[1.05] sm:text-[7.5px] md:text-[8.5px] tracking-[0.04em] text-[#efe5d9] select-all"
              aria-label="Generated ASCII art portrait text"
            >
              {portrait.asciiText}
            </pre>
          ) : (
            <pre
              className="font-mono text-[11px] leading-[1.55] text-[#d8cfc4] whitespace-pre select-all"
              aria-label="Standalone HTML source code"
            >
              {htmlSource}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
