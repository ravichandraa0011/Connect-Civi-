import { Suspense, lazy, useEffect, useState } from 'react';
import { Eye, EyeOff, Layers, RotateCcw } from 'lucide-react';
import {
  STRUCTURE_SPECS,
  type CameraPresetId,
  type StructureId,
} from '../lib/studio3d.ts';
import type {
  HoveredPartInfo,
  SelectedPartInfo,
} from '../three/StructuralViewport.tsx';

const StructuralViewport = lazy(() =>
  import('../three/StructuralViewport.tsx').then((m) => ({ default: m.StructuralViewport }))
);

export function Project3DViewer({
  model3dType,
  heightClass = 'h-[320px]',
}: {
  model3dType: StructureId;
  heightClass?: string;
}) {
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('isometric');
  const [presetVersion, setPresetVersion] = useState(0);
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const [hoveredPart, setHoveredPart] = useState<HoveredPartInfo | null>(null);
  const [hiddenLayers, setHiddenLayers] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExplodeFactor(0);
    setCameraPreset('isometric');
    setPresetVersion((v) => v + 1);
    setSelectedPart(null);
    setHoveredPart(null);
    setHiddenLayers({});
  }, [model3dType]);

  const spec = STRUCTURE_SPECS[model3dType] ?? STRUCTURE_SPECS.cable_bridge;

  const toggleLayer = (partKey: string) => {
    setHiddenLayers((prev) => {
      const nextHidden = !prev[partKey];
      if (nextHidden && selectedPart?.key === partKey) setSelectedPart(null);
      if (nextHidden && hoveredPart?.key === partKey) setHoveredPart(null);
      return { ...prev, [partKey]: nextHidden };
    });
  };

  return (
    <div className="overflow-hidden rounded-[6px] border border-[#334155] bg-[#0F172A] text-white shadow-[0_1px_2px_rgba(15,23,42,0.06),0_12px_28px_-6px_rgba(15,23,42,0.18)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#0F172A] px-4 py-2.5">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
          <Layers size={14} className="text-amber-400" aria-hidden="true" />
          <span>3D Structural Model: {spec.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['isometric', 'elevation', 'plan', 'detail'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setCameraPreset(preset);
                setPresetVersion((v) => v + 1);
              }}
              className={`min-h-[44px] sm:min-h-[32px] rounded-[8px] border px-2.5 py-1 text-[12px] font-medium capitalize cursor-pointer transition-colors ${
                cameraPreset === preset
                  ? 'border-amber-400 bg-amber-500/20 text-white'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
              }`}
            >
              {preset}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setExplodeFactor(0);
              setSelectedPart(null);
              setHoveredPart(null);
              setHiddenLayers({});
              setCameraPreset('isometric');
              setPresetVersion((v) => v + 1);
            }}
            aria-label="Reset 3D view"
            className="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1 rounded-[8px] border border-white/15 bg-white/5 px-2.5 py-1 text-[12px] text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw size={12} aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <div
        className={`relative w-full ${heightClass}`}
        style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
      >
        <Suspense
          fallback={
            <div
              className="flex h-full w-full flex-col items-center justify-center gap-3"
              style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
            >
              <div className="h-20 w-40 animate-pulse rounded-[6px] border border-white/15 bg-white/5" />
              <span className="rounded-[4px] border border-white/15 bg-[#0F172A]/90 px-3 py-1 text-[12px] font-medium text-white">
                Loading 3D viewport...
              </span>
            </div>
          }
        >
          <StructuralViewport
            structureId={model3dType}
            finishId="architectural_concrete"
            explodeFactor={explodeFactor}
            cameraPreset={cameraPreset}
            presetVersion={presetVersion}
            hiddenLayers={hiddenLayers}
            selectedPartKey={selectedPart?.key ?? null}
            onSelectPart={setSelectedPart}
            onHoverPart={setHoveredPart}
          />
        </Suspense>

        {hoveredPart && (
          <div
            data-testid="project-part-hover-label"
            className="pointer-events-none absolute z-20 max-w-[240px] rounded-[4px] border border-white/25 px-3 py-2 shadow-lg"
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.94)',
              left: `clamp(10px, ${hoveredPart.x + 12}px, calc(100% - 250px))`,
              top: `clamp(10px, ${hoveredPart.y - 14}px, calc(100% - 72px))`,
            }}
          >
            <div className="text-[12px] font-semibold leading-tight text-white">
              {hoveredPart.label}
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-slate-300">
              {hoveredPart.materialNote}
            </div>
          </div>
        )}

        {selectedPart && (
          <div
            className="pointer-events-none absolute bottom-3 left-3 max-w-[290px] rounded-[4px] border border-white/20 px-3 py-2 text-[12px] shadow-lg"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
          >
            <div className="font-semibold text-amber-300">{selectedPart.label}</div>
            <div className="text-white">{selectedPart.role}</div>
            <div className="mt-0.5 text-[11px] text-slate-300">{selectedPart.materialNote}</div>
          </div>
        )}
      </div>

      <div className="space-y-2.5 border-t border-white/15 bg-[#0F172A] px-4 py-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Project 3D layer toggles">
          <span className="text-[11px] font-medium uppercase tracking-wide text-slate-300 mr-1">
            Layers:
          </span>
          {spec.parts.map((part) => {
            const isVisible = !hiddenLayers[part.key];
            return (
              <button
                key={part.key}
                type="button"
                aria-pressed={isVisible}
                onClick={() => toggleLayer(part.key)}
                className={`inline-flex min-h-[44px] sm:min-h-[28px] items-center gap-1 rounded-[8px] border px-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
                  isVisible
                    ? 'border-white/25 bg-white/10 text-white'
                    : 'border-white/10 bg-transparent text-slate-400 line-through'
                }`}
              >
                {isVisible ? (
                  <Eye size={11} className="text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <EyeOff size={11} className="text-slate-500 shrink-0" aria-hidden="true" />
                )}
                {part.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-2.5">
          <label className="flex items-center gap-2.5 text-slate-300">
            <span className="font-medium text-white">Explode assembly</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={explodeFactor}
              onChange={(e) => setExplodeFactor(Number(e.target.value))}
              className="w-28 accent-amber-400 cursor-pointer"
            />
            <span className="font-mono-tabular text-white">{Math.round(explodeFactor * 100)}%</span>
          </label>
          <span className="font-mono-tabular text-slate-300">
            Drag to orbit · Scroll to zoom · Hover or tap part to inspect
          </span>
        </div>
      </div>
    </div>
  );
}
