import React, { useState } from 'react';
import {
  Compass,
  Download,
  Globe,
  ImagePlus,
  MapPin,
  MessageSquare,
  Search,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  EngineeringChatPanel,
  type ChatMessage,
} from '../components/EngineeringChatPanel.tsx';
import {
  FormSelect,
  FormTextarea,
  PrimaryButton,
  SecondaryButton,
} from '../components/UiPrimitives.tsx';
import {
  ALLOWED_CHAT_MODELS,
  MODEL_DESCRIPTIONS,
  type AllowedChatModel,
  type GroundingMode,
} from '../lib/ai-helpers.ts';
import { RESPONSE_LANGUAGES, type ResponseLanguage } from '../lib/chat-attachments.ts';

const STARTER_PROMPTS = [
  {
    label: 'Foundation soil check',
    mode: 'search' as GroundingMode,
    text: 'What geotechnical tests should be ordered before designing a pier-and-beam residential foundation on expansive clay?',
  },
  {
    label: 'IBC seismic bracing',
    mode: 'search' as GroundingMode,
    text: 'Summarize key IBC / ASCE 7 lateral seismic bracing considerations for a two-story steel moment-frame addition.',
  },
  {
    label: 'Local permitting office',
    mode: 'maps' as GroundingMode,
    text: 'Where is the main building and development permitting office in Austin, Texas, and what surrounding engineering districts are nearby?',
  },
];

export function AssistantPage() {
  const [activeTab, setActiveTab] = useState<'chat' | 'image'>('chat');

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Ask about structural framing, foundation choices, municipal permitting rules, or local site context. Drag & drop or paste **blueprints, site photos, PDFs, or CSV load tables**, attach **directory engineers or 3D structures**, or switch **response language** at any time.',
      model: 'gemini-4-hydrogen',
      groundingMode: 'none',
    },
  ]);
  const [model, setModel] = useState<AllowedChatModel>('gemini-4-hydrogen');
  const [persona, setPersona] = useState<'advisor' | 'codes' | 'site'>('advisor');
  const [groundingMode, setGroundingMode] = useState<GroundingMode>('none');
  const [language, setLanguage] = useState<ResponseLanguage>('auto');
  const [userCoords, setUserCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [externalTrigger, setExternalTrigger] = useState<{
    text: string;
    mode?: GroundingMode;
  } | null>(null);

  // Image Studio state
  const [imgPrompt, setImgPrompt] = useState(
    'Architectural watercolor and technical line elevation of a modern reinforced-concrete and timber bridge spanning a limestone creek, clean daylight, blueprint annotations'
  );
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3' | '1:1' | '3:4'>('16:9');
  const [sourcePreview, setSourcePreview] = useState<string | null>(null);
  const [sourceBase64, setSourceBase64] = useState<string | null>(null);
  const [sourceMimeType, setSourceMimeType] = useState<
    'image/png' | 'image/jpeg' | 'image/webp' | null
  >(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [imageNotes, setImageNotes] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const requestGeolocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Browser geolocation is unavailable.');
      return;
    }
    setGeoStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setGeoStatus(
          `Location attached (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`
        );
      },
      () => {
        setGeoStatus('Location access declined; Maps queries will use prompt place names.');
      },
      { timeout: 6000 }
    );
  };

  const loadImageFile = (file: File) => {
    const allowedMime =
      file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp'
        ? file.type
        : null;
    if (!allowedMime) {
      setImageError('Upload a PNG, JPEG, or WebP image for editing.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        setSourcePreview(result);
        setSourceBase64(result.slice(commaIdx + 1));
        setSourceMimeType(allowedMime);
        setImageError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadImageFile(file);
  };

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim() || imageLoading) return;
    setImageLoading(true);
    setImageError(null);
    setImageNotes(null);

    try {
      const res = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imgPrompt.trim(),
          aspectRatio,
          imageSize: '1K',
          ...(sourceBase64 && sourceMimeType
            ? { sourceImageBase64: sourceBase64, sourceMimeType }
            : {}),
        }),
      });
      const data = (await res.json()) as {
        imageUrl?: string;
        notes?: string;
        error?: string;
      };
      if (!res.ok || !data.imageUrl) {
        setImageError(data.error || 'Unable to generate image.');
        return;
      }
      setGeneratedImageUrl(data.imageUrl);
      if (data.notes) setImageNotes(data.notes);
    } catch {
      setImageError('Network error while generating architectural concept.');
    } finally {
      setImageLoading(false);
    }
  };

  return (
    <div className="space-y-10 md:space-y-12">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="section-kicker">Consultation Workspace</div>
          <h1 className="heading-page mt-1.5 text-text">
            Engineering AI Studio
          </h1>
          <p className="mt-2 max-w-[65ch] text-[15px] leading-relaxed text-text-2">
            Multimodal civil engineering consultation with blueprint, PDF, CSV, and directory attachments, live Search and Maps grounding, and architectural concept rendering.
          </p>
        </div>

        <div className="inline-flex w-full sm:w-auto rounded-[6px] border border-border bg-surface p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] px-4 text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'chat' ? 'bg-accent text-surface' : 'text-text-2 hover:text-text'
            }`}
          >
            <MessageSquare size={15} aria-hidden="true" />
            <span className="sm:hidden">Advisor</span>
            <span className="hidden sm:inline">Advisor &amp; Attachments</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('image')}
            className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] px-4 text-[14px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'image' ? 'bg-accent text-surface' : 'text-text-2 hover:text-text'
            }`}
          >
            <ImagePlus size={15} aria-hidden="true" />
            <span className="sm:hidden">Concept Studio</span>
            <span className="hidden sm:inline">Concept Image Studio</span>
          </button>
        </div>
      </div>

      {activeTab === 'chat' ? (
        <motion.div
          key="chat-panel"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="grid grid-cols-1 gap-6 md:gap-8 lg:grid-cols-12"
        >
          {/* Configuration Rail */}
          <aside className="surface-card space-y-5 p-6 md:p-7 lg:col-span-4">
            <div>
              <label htmlFor="ai-model" className="mb-1.5 block text-[13px] font-semibold text-text">
                Gemini model
              </label>
              <FormSelect
                id="ai-model"
                value={model}
                onChange={(e) => setModel(e.target.value as AllowedChatModel)}
              >
                {ALLOWED_CHAT_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {MODEL_DESCRIPTIONS[m].label}
                    {MODEL_DESCRIPTIONS[m].tier === 'paid' ? ' (Billing key)' : ''}
                  </option>
                ))}
              </FormSelect>
              <p className="mt-1.5 text-[12px] leading-relaxed text-text-2">
                {MODEL_DESCRIPTIONS[model].summary}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div>
                <label htmlFor="ai-persona" className="mb-1.5 block text-[13px] font-semibold text-text">
                  Engineering focus
                </label>
                <FormSelect
                  id="ai-persona"
                  value={persona}
                  onChange={(e) => setPersona(e.target.value as 'advisor' | 'codes' | 'site')}
                >
                  <option value="advisor">Structural &amp; Civil Advisor</option>
                  <option value="codes">Building Codes &amp; Permitting</option>
                  <option value="site">Site &amp; Geotechnical Context</option>
                </FormSelect>
              </div>

              <div>
                <label htmlFor="ai-language" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-text">
                  <Globe size={13} aria-hidden="true" />
                  Response language
                </label>
                <FormSelect
                  id="ai-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ResponseLanguage)}
                >
                  {RESPONSE_LANGUAGES.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.label}
                    </option>
                  ))}
                </FormSelect>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-text">
                Live data grounding
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setGroundingMode('none')}
                  className={`min-h-[44px] rounded-[4px] border px-2 text-[13px] font-medium cursor-pointer transition-colors ${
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
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border px-2 text-[13px] font-medium cursor-pointer transition-colors ${
                    groundingMode === 'search'
                      ? 'border-accent bg-accent-tint text-accent'
                      : 'border-border bg-surface text-text-2 hover:text-text'
                  }`}
                >
                  <Search size={13} aria-hidden="true" />
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => setGroundingMode('maps')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border px-2 text-[13px] font-medium cursor-pointer transition-colors ${
                    groundingMode === 'maps'
                      ? 'border-accent bg-accent-tint text-accent'
                      : 'border-border bg-surface text-text-2 hover:text-text'
                  }`}
                >
                  <MapPin size={13} aria-hidden="true" />
                  Maps
                </button>
              </div>
              {groundingMode === 'maps' && (
                <div className="mt-3 space-y-2">
                  <SecondaryButton onClick={requestGeolocation} className="w-full">
                    <Compass size={14} className="mr-1.5" aria-hidden="true" />
                    Use my current coordinates
                  </SecondaryButton>
                  {geoStatus && <p className="text-[12px] text-text-2">{geoStatus}</p>}
                </div>
              )}
            </div>

            <div className="border-t border-divider pt-4">
              <div className="section-kicker mb-2.5">Quick Engineering Prompts</div>
              <div className="space-y-2.5">
                {STARTER_PROMPTS.map((sp) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => {
                      setGroundingMode(sp.mode);
                      setExternalTrigger({ text: sp.text, mode: sp.mode });
                    }}
                    className="min-h-[44px] w-full rounded-[4px] border border-border bg-bg px-3.5 py-2.5 text-left text-[13px] text-text hover:border-accent hover:text-accent cursor-pointer transition-colors"
                  >
                    <div className="font-semibold">{sp.label}</div>
                    <div className="mt-0.5 line-clamp-2 text-[12px] text-text-2">{sp.text}</div>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Multimodal Streaming Conversation Panel */}
          <div className="lg:col-span-8">
            <EngineeringChatPanel
              messages={messages}
              setMessages={setMessages}
              model={model}
              setModel={setModel}
              persona={persona}
              groundingMode={groundingMode}
              language={language}
              setLanguage={setLanguage}
              userCoords={userCoords}
              externalTrigger={externalTrigger}
              onClearExternalTrigger={() => setExternalTrigger(null)}
            />
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="image-panel"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="grid grid-cols-1 gap-6 md:gap-8 lg:grid-cols-12"
        >
          <form
            onSubmit={handleGenerateImage}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer?.files?.[0];
              if (f) loadImageFile(f);
            }}
            className="surface-card space-y-5 p-6 md:p-7 lg:col-span-5"
          >
            <div>
              <div className="section-kicker">Rendering Form</div>
              <h2 className="heading-section mt-1.5 text-text">
                Architectural Concept &amp; Site Editing
              </h2>
              <p className="mt-1.5 text-[14px] leading-relaxed text-text-2">
                Generate or refine civil structure elevations, site sketches, and architectural renderings from text prompts or uploaded reference images.
              </p>
            </div>

            <div>
              <label htmlFor="img-prompt" className="mb-1.5 block text-[13px] font-semibold text-text">
                Concept or edit prompt
              </label>
              <FormTextarea
                id="img-prompt"
                rows={4}
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="img-ratio" className="mb-1.5 block text-[13px] font-semibold text-text">
                Aspect ratio
              </label>
              <FormSelect
                id="img-ratio"
                value={aspectRatio}
                onChange={(e) =>
                  setAspectRatio(e.target.value as '16:9' | '4:3' | '1:1' | '3:4')
                }
              >
                <option value="16:9">16:9 Wide Elevation</option>
                <option value="4:3">4:3 Architectural Sheet</option>
                <option value="1:1">1:1 Square Detail</option>
                <option value="3:4">3:4 Vertical Tower</option>
              </FormSelect>
            </div>

            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-text">
                Optional reference image to edit (drop or upload)
              </span>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[4px] border border-dashed border-border bg-bg px-4 py-3 text-[13px] font-medium text-text-2 hover:border-accent hover:text-text">
                <Upload size={15} aria-hidden="true" />
                <span>{sourcePreview ? 'Replace reference image' : 'Upload PNG/JPEG/WebP plan'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageFile}
                  className="sr-only"
                />
              </label>
              {sourcePreview && (
                <div className="mt-3 flex items-center gap-3">
                  <img
                    src={sourcePreview}
                    alt="Uploaded reference"
                    referrerPolicy="no-referrer"
                    className="h-14 w-20 rounded-[4px] border border-border object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSourcePreview(null);
                      setSourceBase64(null);
                      setSourceMimeType(null);
                    }}
                    className="min-h-[44px] px-2 text-[13px] font-medium text-text-2 hover:text-danger cursor-pointer"
                  >
                    Clear reference
                  </button>
                </div>
              )}
            </div>

            <PrimaryButton type="submit" disabled={imageLoading} className="w-full sm:w-auto">
              {imageLoading
                ? 'Rendering...'
                : sourceBase64
                  ? 'Edit image with Gemini'
                  : 'Create concept image'}
            </PrimaryButton>

            {imageError && (
              <div className="rounded-[4px] border border-border bg-amber-50 p-3.5 text-[13px] text-danger">
                {imageError}
              </div>
            )}
          </form>

          <div className="surface-card flex min-h-[400px] flex-col items-center justify-center p-6 md:p-8 lg:col-span-7">
            {generatedImageUrl ? (
              <div className="w-full space-y-4">
                <img
                  src={generatedImageUrl}
                  alt="Generated civil engineering concept"
                  referrerPolicy="no-referrer"
                  className="max-h-[460px] w-full rounded-[6px] border border-divider bg-bg object-contain"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {imageNotes ? (
                    <p className="text-[13px] text-text-2">{imageNotes}</p>
                  ) : (
                    <span className="text-[12px] text-text-2">Generated engineering concept</span>
                  )}
                  <a
                    href={generatedImageUrl}
                    download="engineering-concept.png"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-border bg-bg px-4 text-[13px] font-semibold text-text hover:border-accent hover:text-accent whitespace-nowrap"
                  >
                    <Download size={14} aria-hidden="true" />
                    Download image
                  </a>
                </div>
              </div>
            ) : (
              <div className="max-w-[380px] text-center text-[15px] leading-relaxed text-text-2">
                Enter an engineering concept prompt or upload an elevation sketch to generate or edit an architectural image.
              </div>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
}
