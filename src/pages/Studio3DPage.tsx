import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ALL_STRUCTURE_IDS,
  FINISH_PALETTES,
  STRUCTURE_CATEGORY_LABELS,
  STRUCTURE_CATEGORY_MAP,
  STRUCTURE_SPECS,
  computeStructuralMetrics,
  getStructuresByCategory,
  type CameraPresetId,
  type FinishId,
  type StructureCategory,
  type StructureId,
} from '../lib/studio3d.ts';
import {
  StructuralViewport,
  type HoveredPartInfo,
  type LightingMood,
  type SelectedPartInfo,
} from '../three/StructuralViewport.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import { ProjectKindLabel, UserAvatar } from '../components/UiPrimitives.tsx';

const STRUCTURE_KEYS: readonly StructureId[] = ALL_STRUCTURE_IDS;
const STRUCTURE_SHORT_LABELS: Record<StructureId, string> = {
  cable_bridge: 'Cable Bridge',
  metro_viaduct: 'Metro Viaduct',
  flyover_interchange: 'Flyover',
  steel_truss: 'Steel Truss',
  diagrid_tower: 'Diagrid Tower',
  moment_frame: 'Seismic Frame',
  mass_timber: 'Mass Timber',
  deep_piles: 'Deep Piles',
  retention_wall: 'Slurry Wall',
  tunnel_bore: 'Tunnel Bore',
  slope_stabilization: 'Soil-Nail Slope',
  marine_berth: 'Marine Berth',
  water_clarifier: 'Clarifier Plant',
  reservoir_dam: 'Gravity Dam',
  foundation_cutaway: 'Pier Cutaway',
  home_cantilever: 'Cantilever Home',
  home_coastal: 'Coastal Stilts',
  home_duplex: 'Urban Duplex',
};
const FINISH_KEYS: FinishId[] = [
  'architectural_concrete',
  'weathered_steel',
  'warm_timber',
];
const CAMERA_PRESETS: CameraPresetId[] = ['isometric', 'elevation', 'plan', 'detail'];

interface StudioModelUploader {
  engineerId: string;
  fullName: string;
  slug: string;
  engineerCode: string | null;
  avatarUrl: string | null;
  headline: string;
  yearsExperience: number;
}

interface StudioModelItem {
  projectId: string;
  projectTitle: string;
  projectKind: 'BUILT' | 'SAMPLE_PLAN';
  projectYear: number;
  projectType: string;
  description: string;
  model3dType: StructureId;
  cityName: string;
  countryName: string;
  uploader: StudioModelUploader;
}

export function Studio3DPage() {
  const { searchParams, navigate } = useRouter();
  const projectParam = searchParams.get('project');
  const modelParam = searchParams.get('model') as StructureId | null;

  const [models, setModels] = useState<StudioModelItem[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(projectParam);

  const [structureId, setStructureId] = useState<StructureId>(
    modelParam && STRUCTURE_KEYS.includes(modelParam) ? modelParam : 'cable_bridge'
  );
  const [finishId, setFinishId] = useState<FinishId>('architectural_concrete');
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [loadRatio, setLoadRatio] = useState<number>(1.0);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('isometric');
  const [presetVersion, setPresetVersion] = useState<number>(0);
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const [hoveredPart, setHoveredPart] = useState<HoveredPartInfo | null>(null);
  const [hiddenLayers, setHiddenLayers] = useState<Record<string, boolean>>({});
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [structureCategory, setStructureCategory] = useState<StructureCategory | 'all'>('all');
  const [lightingMood, setLightingMood] = useState<LightingMood>('studio');
  const [autoRotate, setAutoRotate] = useState<boolean>(false);

  const routeParamsRef = useRef({ projectParam, modelParam });
  routeParamsRef.current = { projectParam, modelParam };

  useEffect(() => {
    let active = true;
    fetch('/api/studio-models')
      .then((res) => (res.ok ? res.json() : { models: [] }))
      .then((data) => {
        if (!active) return;
        const list: StudioModelItem[] = Array.isArray(data.models) ? data.models : [];
        setModels(list);

        const { projectParam: pParam, modelParam: mParam } = routeParamsRef.current;
        if (pParam) {
          const matched = list.find((m) => m.projectId === pParam);
          if (matched) {
            setSelectedProjectId(matched.projectId);
            setStructureId(matched.model3dType);
            setStructureCategory((prev) =>
              prev !== 'all' && STRUCTURE_CATEGORY_MAP[matched.model3dType] !== prev ? 'all' : prev
            );
            setModelsLoading(false);
            return;
          }
        }

        if (mParam && STRUCTURE_KEYS.includes(mParam)) {
          const byModel = list.find((m) => m.model3dType === mParam) ?? null;
          setSelectedProjectId(byModel ? byModel.projectId : null);
          setStructureId(mParam);
          setStructureCategory((prev) =>
            prev !== 'all' && STRUCTURE_CATEGORY_MAP[mParam] !== prev ? 'all' : prev
          );
          setModelsLoading(false);
          return;
        }

        if (list.length > 0) {
          const first = list.find((m) => m.model3dType === 'cable_bridge') ?? list[0];
          setSelectedProjectId(first.projectId);
          setStructureId(first.model3dType);
        }
        setModelsLoading(false);
      })
      .catch(() => {
        if (active) {
          setModels([]);
          setModelsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Reactive route-to-model binding for client-side navigation between ?project=<id> and ?model=<id>
  useEffect(() => {
    if (modelsLoading) return;

    if (projectParam) {
      const matched = models.find((m) => m.projectId === projectParam);
      if (matched) {
        if (selectedProjectId !== matched.projectId || structureId !== matched.model3dType) {
          setSelectedProjectId(matched.projectId);
          setStructureId(matched.model3dType);
          setSelectedPart(null);
          setHoveredPart(null);
          setHiddenLayers({});
          setExplodeFactor(0);
          setCameraPreset('isometric');
          setPresetVersion((v) => v + 1);
        }
        setStructureCategory((prev) =>
          prev !== 'all' && STRUCTURE_CATEGORY_MAP[matched.model3dType] !== prev ? 'all' : prev
        );
        return;
      }
    }

    if (modelParam && STRUCTURE_KEYS.includes(modelParam)) {
      const byModel = models.find((m) => m.model3dType === modelParam) ?? null;
      const nextProjId = byModel ? byModel.projectId : null;
      if (selectedProjectId !== nextProjId || structureId !== modelParam) {
        setSelectedProjectId(nextProjId);
        setStructureId(modelParam);
        setSelectedPart(null);
        setHoveredPart(null);
        setHiddenLayers({});
        setExplodeFactor(0);
        setCameraPreset('isometric');
        setPresetVersion((v) => v + 1);
      }
      setStructureCategory((prev) =>
        prev !== 'all' && STRUCTURE_CATEGORY_MAP[modelParam] !== prev ? 'all' : prev
      );
    }
  }, [modelsLoading, models, projectParam, modelParam]);

  const activeModel = useMemo(() => {
    if (models.length === 0 || !selectedProjectId) return null;
    return models.find((m) => m.projectId === selectedProjectId) ?? null;
  }, [models, selectedProjectId]);

  const spec = STRUCTURE_SPECS[structureId] ?? STRUCTURE_SPECS.cable_bridge;
  const metrics = computeStructuralMetrics(spec.id, loadRatio);
  const visibleStructureKeys = useMemo(
    () => getStructuresByCategory(structureCategory),
    [structureCategory]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStructureChange = (next: StructureId) => {
    setStructureId(next);
    setSelectedPart(null);
    setHoveredPart(null);
    setHiddenLayers({});
    setExplodeFactor(0);
    setCameraPreset('isometric');
    setPresetVersion((v) => v + 1);

    const matchingModel =
      activeModel && activeModel.model3dType === next
        ? activeModel
        : models.find((m) => m.model3dType === next) ?? null;
    if (matchingModel) {
      setSelectedProjectId(matchingModel.projectId);
      navigate(`/studio?project=${encodeURIComponent(matchingModel.projectId)}`, true);
    } else {
      setSelectedProjectId(null);
      navigate(`/studio?model=${encodeURIComponent(next)}`, true);
    }
  };

  const handleSelectUploadedModel = (item: StudioModelItem) => {
    setSelectedProjectId(item.projectId);
    setStructureId(item.model3dType);
    const nextCat = STRUCTURE_CATEGORY_MAP[item.model3dType];
    if (structureCategory !== 'all' && nextCat && nextCat !== structureCategory) {
      setStructureCategory(nextCat);
    }
    setSelectedPart(null);
    setHoveredPart(null);
    setHiddenLayers({});
    setExplodeFactor(0);
    setCameraPreset('isometric');
    setPresetVersion((v) => v + 1);
    navigate(`/studio?project=${encodeURIComponent(item.projectId)}`, true);
  };

  const toggleLayer = (partKey: string) => {
    setHiddenLayers((prev) => {
      const nextHidden = !prev[partKey];
      if (nextHidden && selectedPart?.key === partKey) {
        setSelectedPart(null);
      }
      if (nextHidden && hoveredPart?.key === partKey) {
        setHoveredPart(null);
      }
      return { ...prev, [partKey]: nextHidden };
    });
  };

  return (
    <div className="space-y-10 md:space-y-12">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="section-kicker">Interactive Assembly Inspector</div>
          <h1 className="heading-page mt-1.5 text-text">
            3D Structural Studio
          </h1>
          <p className="mt-2 max-w-[65ch] text-[15px] leading-relaxed text-text-2">
            Orbit, explode assemblies, and inspect 3D structural submissions from verified civil engineers.
          </p>
        </div>
        <div className="text-[13px] text-text-2 lg:text-right lg:whitespace-nowrap">
          Drag to orbit · Scroll to zoom · Hover or tap part to inspect · Press H to toggle dock
        </div>
      </div>

      {/* Active Uploader Attribution Strip */}
      {activeModel && (
        <div
          data-testid="studio-uploader-bar"
          className="surface-card flex flex-wrap items-center justify-between gap-4 p-5 md:p-6"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar
              fullName={activeModel.uploader.fullName}
              avatarUrl={activeModel.uploader.avatarUrl}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="section-kicker">
                  Uploaded by
                </span>
                <AppLink
                  href={`/engineers/${activeModel.uploader.slug}`}
                  className="text-[15px] font-semibold text-text hover:text-accent"
                >
                  {activeModel.uploader.fullName}
                </AppLink>
                {activeModel.uploader.engineerCode && (
                  <span className="font-mono-tabular text-[12px] font-medium text-text-2">
                    {activeModel.uploader.engineerCode}
                  </span>
                )}
                <span aria-hidden="true" className="hidden sm:inline text-text-2">·</span>
                <ProjectKindLabel kind={activeModel.projectKind} />
              </div>
              <p className="mt-1 text-[13px] text-text-2">
                {activeModel.projectTitle} · {activeModel.cityName}, {activeModel.countryName} ({activeModel.projectYear})
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2.5 lg:w-auto lg:shrink-0">
            <AppLink
              href={`/engineers/${activeModel.uploader.slug}/projects/${activeModel.projectId}`}
              className="inline-flex min-h-[44px] sm:min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1 rounded-[4px] border border-border bg-bg px-3.5 text-[13px] font-medium text-text hover:border-[#94A3B8] whitespace-nowrap"
            >
              Project post
            </AppLink>
            <AppLink
              href={`/hire/${activeModel.uploader.slug}?project=${encodeURIComponent(activeModel.projectId)}`}
              className="inline-flex min-h-[44px] sm:min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1 rounded-[4px] border border-border bg-bg px-3.5 text-[13px] font-medium text-text hover:border-accent hover:text-accent whitespace-nowrap"
            >
              Request similar
            </AppLink>
            <AppLink
              href={`/engineers/${activeModel.uploader.slug}`}
              className="inline-flex min-h-[44px] sm:min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[4px] bg-accent px-4 text-[13px] font-semibold text-surface hover:bg-accent-hover whitespace-nowrap"
            >
              View engineer profile
              <ArrowUpRight size={14} aria-hidden="true" />
            </AppLink>
          </div>
        </div>
      )}

      {/* Structural Assembly Selector Bar (above canvas so 3D viewport remains unobstructed) */}
      <div className="surface-card space-y-3 p-4 md:p-6">
        <div className="flex flex-col gap-2 border-b border-divider pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2" role="group" aria-label="Filter structural assemblies by discipline">
            <button
              type="button"
              aria-pressed={structureCategory === 'all'}
              onClick={() => setStructureCategory('all')}
              className={`min-h-[44px] sm:min-h-[32px] rounded-[4px] px-2.5 sm:px-3 text-[11px] sm:text-[12px] font-semibold uppercase tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                structureCategory === 'all'
                  ? 'bg-text text-surface'
                  : 'text-text-2 hover:text-text'
              }`}
            >
              All ({STRUCTURE_KEYS.length})
            </button>
            {(['bridges', 'buildings', 'geotech', 'residential'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={structureCategory === cat}
                onClick={() => {
                  setStructureCategory(cat);
                  if (STRUCTURE_CATEGORY_MAP[structureId] !== cat) {
                    const firstInCat = getStructuresByCategory(cat)[0];
                    if (firstInCat) handleStructureChange(firstInCat);
                  }
                }}
                className={`min-h-[44px] sm:min-h-[32px] rounded-[4px] px-2.5 sm:px-3 text-[11px] sm:text-[12px] font-semibold uppercase tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  structureCategory === cat
                    ? 'bg-text text-surface'
                    : 'text-text-2 hover:text-text'
                }`}
              >
                {STRUCTURE_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
          <span className="text-[12px] text-text-2">
            Select structural assembly
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Structural assembly models">
          {visibleStructureKeys.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={structureId === id}
              onClick={() => handleStructureChange(id)}
              className={`min-h-[44px] sm:min-h-[34px] rounded-[4px] border px-3 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                structureId === id
                  ? 'border-accent bg-accent text-surface'
                  : 'border-border bg-bg text-text hover:border-[#94A3B8]'
              }`}
            >
              {STRUCTURE_SHORT_LABELS[id]}
            </button>
          ))}
        </div>
      </div>

      {/* Dark Slate 3D Architectural Stage Viewport + Responsive HUD */}
      <div
        className="relative w-full overflow-hidden rounded-[6px] border border-[#334155] shadow-md"
        style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
      >
        <div className="relative h-[430px] sm:h-[500px] md:h-[620px] w-full">
          {modelsLoading ? (
            <div
              className="flex h-full w-full flex-col items-center justify-center gap-3"
              style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
            >
              <div className="h-24 w-48 animate-pulse rounded-[4px] border border-white/15 bg-white/5" />
              <span className="text-[13px] font-medium text-white">
                Loading structural assembly...
              </span>
            </div>
          ) : (
            <StructuralViewport
              structureId={structureId}
              finishId={finishId}
              explodeFactor={explodeFactor}
              cameraPreset={cameraPreset}
              presetVersion={presetVersion}
              hiddenLayers={hiddenLayers}
              selectedPartKey={selectedPart?.key ?? null}
              autoRotate={autoRotate}
              lightingMood={lightingMood}
              onAutoRotateChange={setAutoRotate}
              onSelectPart={(part) => {
                setSelectedPart(part);
                if (part) setAutoRotate(false);
              }}
              onHoverPart={setHoveredPart}
            />
          )}

          {/* Hover / Tap Part Tooltip Label */}
          {hoveredPart && !modelsLoading && (
            <div
              data-testid="part-hover-label"
              className="pointer-events-none absolute z-20 max-w-[248px] rounded-[4px] border border-white/25 px-3 py-2 shadow-lg"
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.94)',
                left: `clamp(12px, ${hoveredPart.x + 14}px, calc(100% - 260px))`,
                top: `clamp(12px, ${hoveredPart.y - 16}px, calc(100% - 76px))`,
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

          {/* Top-left compact title & structural telemetry HUD (white text on dark slate) */}
          {!modelsLoading && (
            <div
              data-testid="studio-hud-card"
              className="pointer-events-none absolute left-3 right-3 top-3 sm:left-4 sm:right-auto sm:top-4 sm:max-w-[400px] rounded-[6px] border border-white/15 px-4 py-3 text-white shadow-lg"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.90)' }}
            >
              <div className="flex items-start gap-2">
                <Layers size={16} className="mt-0.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="line-clamp-2 text-[14px] sm:text-[15px] font-semibold leading-snug text-white">
                  {activeModel ? activeModel.projectTitle : spec.name}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] sm:text-[13px] text-slate-300">
                {spec.name} · {spec.subtitle}
              </p>

              <div className="mt-2.5 flex flex-wrap gap-x-3 sm:gap-x-4 gap-y-1 border-t border-white/15 pt-2 text-[11px] sm:text-[12px] text-slate-300 tabular-nums">
                <span>
                  Span: <strong className="font-mono-tabular font-medium text-white">{spec.spanMeters} m</strong>
                </span>
                <span>
                  Safety Factor:{' '}
                  <strong
                    className={
                      metrics.status === 'CRITICAL'
                        ? 'font-mono-tabular font-semibold text-rose-400'
                        : metrics.status === 'ADVISORY'
                          ? 'font-mono-tabular font-semibold text-amber-400'
                          : 'font-mono-tabular font-semibold text-emerald-400'
                    }
                  >
                    {metrics.effectiveSafetyFactor.toFixed(2)}
                  </strong>
                </span>
                <span>
                  Deflection:{' '}
                  <strong className="font-mono-tabular font-medium text-white">
                    {metrics.midspanDeflectionMm.toFixed(1)} / {metrics.allowableDeflectionMm.toFixed(0)} mm
                  </strong>
                </span>
                <span>
                  Util:{' '}
                  <strong className="font-mono-tabular font-medium text-white">
                    {metrics.utilizationPct.toFixed(0)}%
                  </strong>
                </span>
              </div>

              {selectedPart && (
                <div className="mt-2.5 border-t border-white/15 pt-2 text-[12px] sm:text-[13px]">
                  <div className="font-semibold text-amber-300">{selectedPart.label}</div>
                  <div className="text-white">{selectedPart.role}</div>
                  <div className="text-slate-300">{selectedPart.materialNote}</div>
                </div>
              )}
            </div>
          )}

          {/* Top-right lighting mood & turntable HUD */}
          {!modelsLoading && (
            <div className="absolute bottom-3 right-3 z-20 flex flex-wrap items-center justify-end gap-1.5 sm:bottom-auto sm:right-4 sm:top-4">
              <div
                role="group"
                aria-label="3D lighting mood"
                className="inline-flex items-center rounded-[4px] border border-white/15 bg-[#0B111C]/88 p-0.5 backdrop-blur-sm"
              >
                <Sun size={12} className="mx-2 text-slate-400" aria-hidden="true" />
                {(['studio', 'daylight', 'blueprint'] as const).map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => setLightingMood(mood)}
                    aria-pressed={lightingMood === mood}
                    className={`min-h-[30px] rounded-[3px] px-2.5 text-[11px] font-medium capitalize transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                      lightingMood === mood
                        ? 'bg-white text-[#0B111C]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mood}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setAutoRotate((prev) => !prev)}
                aria-pressed={autoRotate}
                aria-label={autoRotate ? 'Pause turntable orbit' : 'Start turntable orbit'}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[4px] border px-3 text-[11px] font-medium backdrop-blur-sm transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                  autoRotate
                    ? 'border-[#E05323] bg-[#E05323]/90 text-white'
                    : 'border-white/15 bg-[#0B111C]/88 text-slate-200 hover:border-white/40 hover:text-white'
                }`}
              >
                {autoRotate ? (
                  <>
                    <Pause size={11} aria-hidden="true" />
                    Orbiting
                  </>
                ) : (
                  <>
                    <Play size={11} aria-hidden="true" />
                    Orbit
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Bottom Dock Toggle + Camera/Layer/Material/Load Controls */}
        <div className="border-t border-white/15 bg-[#0F172A] p-3 md:border-t-0 md:bg-transparent md:p-0 md:pointer-events-none md:absolute md:inset-x-0 md:bottom-3.5 flex flex-col items-center md:px-3.5">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="pointer-events-auto mb-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-white/20 px-3.5 py-1 text-[13px] font-medium text-white hover:border-amber-400 hover:text-amber-300 cursor-pointer"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
          >
            {dockCollapsed ? (
              <>
                <ChevronUp size={14} aria-hidden="true" />
                Show controls
              </>
            ) : (
              <>
                <ChevronDown size={14} aria-hidden="true" />
                Hide controls
              </>
            )}
          </button>

          <AnimatePresence initial={false}>
            {!dockCollapsed && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 16 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-auto w-full max-w-[820px] rounded-[6px] border border-white/15 px-3.5 sm:px-4 py-3 text-white shadow-xl"
                style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
              >
                <div className="flex flex-col gap-2.5">
                  {/* Camera presets + Finish Swatches */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CAMERA_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setCameraPreset(preset);
                            setPresetVersion((v) => v + 1);
                          }}
                          className={`min-h-[32px] rounded-[8px] border px-2.5 text-[12px] cursor-pointer transition-colors ${
                            cameraPreset === preset
                              ? 'border-amber-400 bg-amber-500/20 font-medium text-white'
                              : 'border-white/15 bg-white/5 text-slate-300 hover:text-white hover:border-white/30'
                          }`}
                        >
                          {spec.cameraPresets[preset].label}
                        </button>
                      ))}
                      <button
                        type="button"
                        title="Reset view"
                        aria-label="Reset view"
                        onClick={() => {
                          setExplodeFactor(0);
                          setLoadRatio(1.0);
                          setHiddenLayers({});
                          setCameraPreset('isometric');
                          setPresetVersion((v) => v + 1);
                          setSelectedPart(null);
                          setHoveredPart(null);
                        }}
                        className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-[8px] border border-white/15 bg-white/5 text-slate-300 hover:text-white hover:border-white/30 cursor-pointer"
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-medium text-slate-300">Finish:</span>
                      {FINISH_KEYS.map((fKey) => {
                        const p = FINISH_PALETTES[fKey];
                        return (
                          <button
                            key={fKey}
                            type="button"
                            title={p.label}
                            onClick={() => setFinishId(fKey)}
                            className={`min-h-[32px] rounded-[8px] border px-2.5 text-[12px] font-medium cursor-pointer transition-colors ${
                              finishId === fKey
                                ? 'border-amber-400 bg-amber-500/20 text-white'
                                : 'border-white/15 bg-white/5 text-slate-300 hover:text-white hover:border-white/30'
                            }`}
                          >
                            {p.label.split(' ')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Layer Visibility Toggles */}
                  <div
                    className="flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-2.5"
                    role="group"
                    aria-label="Structural layer visibility toggles"
                  >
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
                          className={`inline-flex min-h-[28px] items-center gap-1 rounded-[8px] border px-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
                            isVisible
                              ? 'border-white/25 bg-white/10 text-white hover:border-white/40'
                              : 'border-white/10 bg-transparent text-slate-400 line-through hover:text-slate-200'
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
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-4 border-t border-white/15 pt-2.5 md:grid-cols-2">
                  {/* Explode Slider */}
                  <label className="flex items-center gap-2.5 text-[12px]">
                    <span className="w-[82px] shrink-0 font-medium text-white">
                      Explode {Math.round(explodeFactor * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={explodeFactor}
                      onChange={(e) => setExplodeFactor(Number(e.target.value))}
                      className="h-1.5 w-full accent-amber-400 cursor-pointer"
                    />
                  </label>

                  {/* Live Load Ratio Slider */}
                  <label className="flex items-center gap-2.5 text-[12px]">
                    <span className="w-[76px] shrink-0 font-medium text-white tabular-nums">
                      Load {loadRatio.toFixed(1)}x
                    </span>
                    <input
                      type="range"
                      min={0.4}
                      max={1.8}
                      step={0.1}
                      value={loadRatio}
                      onChange={(e) => setLoadRatio(Number(e.target.value))}
                      className="h-1.5 w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Directory of Engineers Who Uploaded 3D Models */}
      <section aria-label="Uploaded 3D models and contributors" className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="section-kicker">Model Library</div>
            <h2 className="heading-section mt-1.5 text-text">
              Uploaded 3D structural models ({models.length})
            </h2>
            <p className="mt-1.5 max-w-[65ch] text-[15px] leading-relaxed text-text-2">
              Select any engineer submission below to load its 3D structural assembly and open the uploader profile.
            </p>
          </div>
        </div>

        {modelsLoading ? (
          <div className="surface-card p-6 md:p-8 text-[14px] text-text-2">
            Loading uploaded structural models...
          </div>
        ) : models.length === 0 ? (
          <div className="surface-card p-6 md:p-8 text-[14px] text-text-2">
            No approved 3D structural models are published yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:gap-8 md:grid-cols-2 lg:grid-cols-3">
            {models.map((item) => {
              const isSelected = activeModel?.projectId === item.projectId;
              return (
                <article
                  key={item.projectId}
                  className={`directory-card flex flex-col justify-between p-6 md:p-7 ${
                    isSelected ? 'border-accent ring-1 ring-accent/20' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <ProjectKindLabel kind={item.projectKind} />
                      <span className="font-mono-tabular text-[12px] font-medium text-text-2">
                        {item.projectYear} · {STRUCTURE_SHORT_LABELS[item.model3dType] || item.model3dType}
                      </span>
                    </div>
                    <h3 className="font-display mt-3 text-[19px] font-semibold leading-snug text-text">
                      {item.projectTitle}
                    </h3>
                    <p className="mt-2 line-clamp-2 text-[14px] leading-relaxed text-text-2">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-5 border-t border-divider pt-4">
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        fullName={item.uploader.fullName}
                        avatarUrl={item.uploader.avatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <AppLink
                          href={`/engineers/${item.uploader.slug}`}
                          className="block truncate text-[14px] font-semibold text-text hover:text-accent"
                        >
                          {item.uploader.fullName}
                        </AppLink>
                        <div className="truncate text-[12px] text-text-2">
                          {item.uploader.engineerCode ? `${item.uploader.engineerCode} · ` : ''}
                          {item.cityName}, {item.countryName}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectUploadedModel(item);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`min-h-[44px] rounded-[4px] border px-3.5 text-[13px] font-medium cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-accent bg-accent text-surface'
                            : 'border-border bg-bg text-text hover:border-accent hover:text-accent'
                        }`}
                      >
                        {isSelected ? 'Loaded in viewport' : 'Load in 3D Studio'}
                      </button>
                      <AppLink
                        href={`/engineers/${item.uploader.slug}`}
                        className="inline-flex min-h-[44px] items-center gap-1 px-2 text-[13px] font-semibold text-accent hover:underline"
                      >
                        View profile
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </AppLink>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
