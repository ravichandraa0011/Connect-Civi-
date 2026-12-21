import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Maximize2,
  MapPin,
  MessageSquare,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import type { AllowedChatModel, GroundingMode } from '../lib/ai-helpers.ts';
import type { AttachedContextItem, ResponseLanguage } from '../lib/chat-attachments.ts';
import { ALL_STRUCTURE_IDS, STRUCTURE_SPECS, type StructureId } from '../lib/studio3d.ts';
import type { ChatMessage } from './EngineeringChatPanel.tsx';
import { LoadingState } from './UiPrimitives.tsx';

const EngineeringChatPanel = lazy(() =>
  import('./EngineeringChatPanel.tsx').then((m) => ({ default: m.EngineeringChatPanel }))
);

export function FloatingChatbot() {
  const { pathname, searchParams } = useRouter();
  const [open, setOpen] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Ask any structural, geotechnical, or permitting question—or attach **blueprints, site photos, PDFs, CSV load tables, or directory context**.',
      model: 'gemini-4-hydrogen',
      groundingMode: 'none',
    },
  ]);
  const [model, setModel] = useState<AllowedChatModel>('gemini-4-hydrogen');
  const [persona, setPersona] = useState<'advisor' | 'codes' | 'site'>('advisor');
  const [groundingMode, setGroundingMode] = useState<GroundingMode>('none');
  const [language, setLanguage] = useState<ResponseLanguage>('auto');
  const [engineerContext, setEngineerContext] = useState<AttachedContextItem | null>(null);

  const segments = useMemo(() => pathname.split('/').filter(Boolean), [pathname]);

  useEffect(() => {
    const slug = segments[0] === 'engineers' && segments[1] ? segments[1] : null;
    if (!slug) {
      setEngineerContext(null);
      return;
    }
    if (!open) return;

    let cancelled = false;
    fetch(`/api/engineers/${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.engineer) return;
        const eng = data.engineer;
        const projCount = Array.isArray(data.projects) ? data.projects.length : 0;
        setEngineerContext({
          id: `page:eng:${slug}`,
          kind: 'engineer',
          title: `${eng.fullName} (${eng.engineerCode})`,
          summary: `${eng.headline}. Location: ${eng.cityName}, ${eng.countryName}. Experience: ${eng.yearsExperience} years. Score: ${Number(eng.score || 0).toFixed(1)}, World rank #${eng.rankWorld ?? 'unranked'}. Portfolio projects: ${projCount}.`,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, segments]);

  const suggestedContext = useMemo<AttachedContextItem | null>(() => {
    const slug = segments[0] === 'engineers' && segments[1] ? segments[1] : null;
    if (slug && engineerContext && engineerContext.id === `page:eng:${slug}`) {
      return engineerContext;
    }
    if (pathname === '/studio') {
      const rawStructure = searchParams.get('structure') as StructureId | null;
      const structureId =
        rawStructure && ALL_STRUCTURE_IDS.includes(rawStructure) ? rawStructure : 'cable_bridge';
      const spec = STRUCTURE_SPECS[structureId];
      return {
        id: `page:studio:${structureId}`,
        kind: 'structure',
        title: `3D Studio · ${spec.name}`,
        summary: `${spec.subtitle}. Span ${spec.spanMeters}m, max design load ${spec.maxLoadKn} kN, safety factor ${spec.safetyFactor}. Components: ${spec.parts.map((p) => p.label).join(', ')}.`,
      };
    }
    if (pathname === '/rankings') {
      return {
        id: 'page:rankings',
        kind: 'page',
        title: 'Global & City Engineer Rankings',
        summary: 'User is reviewing ranked licensed civil and structural engineers across city, region, country, and world scopes.',
      };
    }
    if (pathname === '/map') {
      return {
        id: 'page:map',
        kind: 'page',
        title: 'Global Engineering Map',
        summary: 'User is exploring verified engineering projects and practitioner pins across global cities.',
      };
    }
    return null;
  }, [engineerContext, pathname, searchParams, segments]);

  // Avoid duplicate widget on the dedicated AI Studio page
  if (pathname === '/assistant') {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end">
      <AnimatePresence>
        {open && (
          <motion.div
            key="floating-chatbot-drawer"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-label="Engineering Copilot chatbot"
            className="mb-3 flex h-[560px] max-h-[calc(100vh-100px)] w-[420px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[6px] border border-border bg-surface shadow-xl"
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-text px-4 py-3 text-surface">
              <div className="flex min-w-0 items-center gap-2">
                <Sparkles size={15} className="shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold leading-tight">
                    Engineering Copilot
                  </div>
                  <div className="truncate text-[11px] text-surface/75">
                    Files, PDFs, blueprints &amp; directory context
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <AppLink
                  href="/assistant"
                  onClick={() => setOpen(false)}
                  title="Open full AI Studio"
                  aria-label="Open full AI Studio"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[4px] text-surface/80 hover:bg-white/10 hover:text-surface"
                >
                  <Maximize2 size={14} aria-hidden="true" />
                </AppLink>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close chatbot"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[4px] text-surface/80 hover:bg-white/10 hover:text-surface cursor-pointer"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Compact Mode & Persona Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-divider bg-bg px-3.5 py-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setGroundingMode('none')}
                  className={`min-h-[36px] sm:min-h-[30px] rounded-[8px] border px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    groundingMode === 'none'
                      ? 'border-accent bg-accent-tint text-accent'
                      : 'border-border bg-surface text-text-2 hover:text-text'
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  onClick={() => setGroundingMode('search')}
                  className={`inline-flex min-h-[36px] sm:min-h-[30px] items-center gap-1 rounded-[8px] border px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    groundingMode === 'search'
                      ? 'border-accent bg-accent-tint text-accent'
                      : 'border-border bg-surface text-text-2 hover:text-text'
                  }`}
                >
                  <Search size={11} aria-hidden="true" />
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => setGroundingMode('maps')}
                  className={`inline-flex min-h-[36px] sm:min-h-[30px] items-center gap-1 rounded-[8px] border px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    groundingMode === 'maps'
                      ? 'border-accent bg-accent-tint text-accent'
                      : 'border-border bg-surface text-text-2 hover:text-text'
                  }`}
                >
                  <MapPin size={11} aria-hidden="true" />
                  Maps
                </button>
              </div>

              <select
                aria-label="Engineering focus"
                value={persona}
                onChange={(e) => setPersona(e.target.value as 'advisor' | 'codes' | 'site')}
                className="h-[32px] rounded-[8px] border border-border bg-surface px-2 text-[11px] text-text focus:border-accent focus:outline-none"
              >
                <option value="advisor">Structural Advisor</option>
                <option value="codes">Codes &amp; Permits</option>
                <option value="site">Site &amp; Geotech</option>
              </select>
            </div>

            {/* Embedded Multimodal Chat Panel */}
            <div className="min-h-0 flex-1 p-0 [&>section]:rounded-none [&>section]:border-0 [&>section]:shadow-none">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center p-4">
                    <LoadingState label="Loading assistant..." />
                  </div>
                }
              >
                <EngineeringChatPanel
                  messages={messages}
                  setMessages={setMessages}
                  model={model}
                  setModel={setModel}
                  persona={persona}
                  groundingMode={groundingMode}
                  language={language}
                  setLanguage={setLanguage}
                  suggestedContext={suggestedContext}
                  compact
                />
              </Suspense>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Minimize engineering chatbot' : 'Open engineering chatbot'}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border border-white/25 bg-[#0B111C]/92 px-3.5 text-[12.5px] font-medium tracking-[0.01em] text-white shadow-[0_8px_24px_-8px_rgba(11,17,28,0.55)] backdrop-blur-md hover:border-[#E05323] hover:bg-[#0B111C] cursor-pointer transition-colors whitespace-nowrap"
      >
        <MessageSquare size={15} className="text-[#FF8C61]" aria-hidden="true" />
        <span className="hidden sm:inline">{open ? 'Hide Assistant' : 'Ask Engineer AI'}</span>
        <span className="sm:hidden">{open ? 'Hide' : 'AI'}</span>
      </button>
    </div>
  );
}
