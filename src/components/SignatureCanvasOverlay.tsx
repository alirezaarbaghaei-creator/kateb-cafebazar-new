import { useRef, useState } from 'react';
import { Trash2, Plus, Minus, Move, Maximize2 } from 'lucide-react';
import type { LetterSignature } from '@/components/SignatureModal';

interface SignatureCanvasOverlayProps {
  paperRef: React.RefObject<HTMLDivElement | null>;
  signatures: LetterSignature[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (next: LetterSignature[]) => void;
  onRequestAdd: () => void;
}

/**
 * Interactive on-paper signature layer.
 * - Drag any signature image directly on the letter paper (mouse & touch)
 * - Drag the corner handle (or tap +/-) to resize directly on the paper
 * - Delete or add another signature from the floating mini-toolbar
 */
export function SignatureCanvasOverlay({
  paperRef,
  signatures,
  selectedId,
  onSelect,
  onChange,
  onRequestAdd,
}: SignatureCanvasOverlayProps) {
  const [liveSigs, setLiveSigs] = useState<LetterSignature[] | null>(null);
  const liveSigsRef = useRef<LetterSignature[] | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
    origHeight: number;
    paperW: number;
    paperH: number;
    scaleFactor: number;
    moved: boolean;
  } | null>(null);

  const items = liveSigs ?? signatures;

  const startInteraction = (
    e: React.PointerEvent,
    sig: LetterSignature,
    mode: 'move' | 'resize',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const paper = paperRef.current;
    if (!paper) return;
    const rect = paper.getBoundingClientRect();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    onSelect(sig.id);
    const snapshot = signatures.map((s) => ({ ...s }));
    liveSigsRef.current = snapshot;
    setLiveSigs(snapshot);
    dragRef.current = {
      id: sig.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: sig.xPct,
      origYPct: sig.yPct,
      origHeight: sig.height,
      paperW: Math.max(rect.width, 200),
      paperH: Math.max(rect.height, 200),
      scaleFactor: Math.max(0.2, rect.width / Math.max(paper.offsetWidth || rect.width, 1)),
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      d.moved = true;
    }

    const base = liveSigsRef.current ?? signatures;
    const next = base.map((s) => {
      if (s.id !== d.id) return s;
      if (d.mode === 'move') {
        const nextX = Math.max(0, Math.min(86, d.origXPct + (dx / d.paperW) * 100));
        const nextY = Math.max(0, Math.min(92, d.origYPct + (dy / d.paperH) * 100));
        return { ...s, xPct: Math.round(nextX * 10) / 10, yPct: Math.round(nextY * 10) / 10 };
      } else {
        // Resize smoothly when dragging the bottom-left corner outward (down or left),
        // compensated for any CSS transform scale on the A4 paper.
        const rawDelta = Math.abs(dy) >= Math.abs(dx) ? dy : -dx;
        const delta = rawDelta / d.scaleFactor;
        const nextH = Math.max(36, Math.min(180, Math.round(d.origHeight + delta)));
        return { ...s, height: nextH };
      }
    });

    liveSigsRef.current = next;
    setLiveSigs(next);
  };

  const endInteraction = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const finalSigs = liveSigsRef.current;
    dragRef.current = null;
    liveSigsRef.current = null;
    setLiveSigs(null);
    if (d.moved && finalSigs) {
      onChange(finalSigs);
    }
  };

  const adjustSize = (id: string, delta: number) => {
    const next = signatures.map((s) =>
      s.id === id ? { ...s, height: Math.max(36, Math.min(180, s.height + delta)) } : s,
    );
    onChange(next);
  };

  const removeOne = (id: string) => {
    const next = signatures.filter((s) => s.id !== id);
    onChange(next);
    if (selectedId === id) onSelect(null);
  };

  if (items.length === 0) return null;

  return (
    <>
      {items.map((sig) => {
        const isSelected = selectedId === sig.id;
        return (
          <div
            key={sig.id}
            style={{
              position: 'absolute',
              left: `${sig.xPct}%`,
              top: `${sig.yPct}%`,
              zIndex: isSelected ? 30 : 20,
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(sig.id);
            }}
            className="select-none"
          >
            {/* Floating mini-toolbar above selected signature */}
            {isSelected && (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-xl bg-slate-900/95 text-white px-2 py-1 shadow-xl whitespace-nowrap z-40"
                dir="rtl"
              >
                <button
                  type="button"
                  onClick={() => adjustSize(sig.id, -12)}
                  title="کوچک‌تر"
                  className="flex h-6 w-6 items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="text-[10px] font-mono px-1 text-slate-300">{sig.height}px</span>
                <button
                  type="button"
                  onClick={() => adjustSize(sig.id, 12)}
                  title="بزرگ‌تر"
                  className="flex h-6 w-6 items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <div className="h-4 w-px bg-white/20 mx-0.5" />
                <button
                  type="button"
                  onClick={onRequestAdd}
                  title="افزودن امضای دیگر"
                  className="flex h-6 items-center gap-0.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 px-2 text-[10px] font-semibold transition-colors"
                >
                  <Plus className="h-3 w-3" />
                  جدید
                </button>
                <button
                  type="button"
                  onClick={() => removeOne(sig.id)}
                  title="حذف امضا"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/30 hover:text-white transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Draggable signature box */}
            <div
              onPointerDown={(e) => startInteraction(e, sig, 'move')}
              onPointerMove={handlePointerMove}
              onPointerUp={endInteraction}
              onPointerCancel={endInteraction}
              className={`relative rounded-xl p-1.5 touch-none cursor-grab active:cursor-grabbing transition-shadow ${
                isSelected
                  ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/20 shadow-md'
                  : 'border border-transparent hover:border-dashed hover:border-indigo-300/80'
              }`}
            >
              <img
                src={sig.dataUrl}
                alt="امضا"
                draggable={false}
                style={{
                  height: `${sig.height}px`,
                  width: 'auto',
                  maxWidth: `${Math.round(sig.height * 3.2)}px`,
                }}
                className="block mx-auto pointer-events-none"
              />
              {sig.label.trim() && (
                <p className="text-[11px] text-slate-600 text-center mt-0.5 whitespace-nowrap pointer-events-none">
                  {sig.label}
                </p>
              )}

              {/* Subtle drag hint badge when selected */}
              {isSelected && (
                <span className="pointer-events-none absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white shadow">
                  <Move className="h-3 w-3" />
                </span>
              )}

              {/* Direct corner resize handle */}
              {isSelected && (
                <div
                  onPointerDown={(e) => startInteraction(e, sig, 'resize')}
                  onPointerMove={handlePointerMove}
                  onPointerUp={endInteraction}
                  onPointerCancel={endInteraction}
                  title="بکشید تا اندازه تغییر کند"
                  className="absolute -bottom-2.5 -left-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg border-2 border-white cursor-nwse-resize touch-none hover:scale-110 transition-transform"
                >
                  <Maximize2 className="h-3 w-3" />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}
