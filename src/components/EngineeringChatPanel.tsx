import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Layers,
  MapPin,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MODEL_DESCRIPTIONS,
  type AllowedChatModel,
  type GroundingMode,
  type GroundingSource,
} from '../lib/ai-helpers.ts';
import {
  buildTranscriptMarkdown,
  formatFileSize,
  isBinaryAttachmentMime,
  MAX_ATTACHMENTS_PER_MESSAGE,
  RESPONSE_LANGUAGES,
  validateChatAttachment,
  type AttachedContextItem,
  type ChatAttachment,
  type ResponseLanguage,
} from '../lib/chat-attachments.ts';
import { ALL_STRUCTURE_IDS, STRUCTURE_SPECS } from '../lib/studio3d.ts';
import { MarkdownContent } from './MarkdownContent.tsx';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  groundingMode?: GroundingMode;
  fallbackNotice?: string;
  sources?: GroundingSource[];
  attachments?: ChatAttachment[];
  contexts?: AttachedContextItem[];
}

interface DirectoryEngineerOption {
  slug: string;
  fullName: string;
  engineerCode: string;
  cityName: string;
  countryName: string;
  headline: string;
  yearsExperience: number;
  specialties: string[];
  score: number;
  rankWorld: number | null;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function EngineeringChatPanel({
  messages,
  setMessages,
  model,
  setModel,
  persona,
  groundingMode,
  language,
  setLanguage,
  userCoords,
  suggestedContext,
  externalTrigger,
  onClearExternalTrigger,
  compact = false,
}: {
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  model: AllowedChatModel;
  setModel: (next: AllowedChatModel) => void;
  persona: 'advisor' | 'codes' | 'site';
  groundingMode: GroundingMode;
  language: ResponseLanguage;
  setLanguage?: (next: ResponseLanguage) => void;
  userCoords?: { latitude: number; longitude: number } | null;
  suggestedContext?: AttachedContextItem | null;
  externalTrigger?: { text: string; mode?: GroundingMode } | null;
  onClearExternalTrigger?: () => void;
  compact?: boolean;
}) {
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [attachedContexts, setAttachedContexts] = useState<AttachedContextItem[]>([]);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextSearch, setContextSearch] = useState('');
  const [engineersList, setEngineersList] = useState<DirectoryEngineerOption[]>([]);
  const [loadingEngineers, setLoadingEngineers] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [chatLoading, setChatLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedPayload, setLastFailedPayload] = useState<{
    text: string;
    mode: GroundingMode;
    attachments: ChatAttachment[];
    contexts: AttachedContextItem[];
  } | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const contextWrapRef = useRef<HTMLDivElement | null>(null);
  const attemptedLoadRef = useRef(false);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!contextMenuOpen || attemptedLoadRef.current) return;
    attemptedLoadRef.current = true;
    setLoadingEngineers(true);
    fetch('/api/browse')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.engineers)) {
          setEngineersList(data.engineers.slice(0, 40));
        }
      })
      .catch(() => {})
      .finally(() => setLoadingEngineers(false));
  }, [contextMenuOpen]);

  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      if (contextWrapRef.current && !contextWrapRef.current.contains(e.target as Node)) {
        setContextMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const addFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    let runningCount = pendingAttachments.length;
    for (const file of files) {
      const check = validateChatAttachment({
        name: file.name || 'attachment',
        rawMime: file.type,
        sizeBytes: file.size,
        existingCount: runningCount,
      });
      if (!check.ok) {
        setChatError(check.error);
        continue;
      }

      const mime = check.mimeType;
      const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (isBinaryAttachmentMime(mime)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Read failed'));
          reader.readAsDataURL(file);
        }).catch(() => '');

        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) {
          setChatError(`Unable to read ${file.name}.`);
          continue;
        }

        const base64Data = dataUrl.slice(commaIdx + 1);
        setPendingAttachments((prev) => [
          ...prev,
          {
            id: attId,
            name: file.name,
            mimeType: mime,
            sizeBytes: file.size,
            base64Data,
            ...(mime.startsWith('image/') ? { previewUrl: dataUrl } : {}),
          },
        ]);
        runningCount += 1;
        setChatError(null);
      } else {
        const text = await file.text().catch(() => null);
        if (text === null) {
          setChatError(`Unable to read ${file.name}.`);
          continue;
        }
        const clipped = text.length > 90_000 ? `${text.slice(0, 90_000)}\n...(truncated)` : text;
        setPendingAttachments((prev) => [
          ...prev,
          {
            id: attId,
            name: file.name,
            mimeType: mime,
            sizeBytes: file.size,
            textContent: clipped,
          },
        ]);
        runningCount += 1;
        setChatError(null);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      void addFiles(e.dataTransfer.files);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void addFiles(files);
    }
  };

  const toggleVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang =
        language === 'Hindi'
          ? 'hi-IN'
          : language === 'Spanish'
            ? 'es-ES'
            : language === 'French'
              ? 'fr-FR'
              : language === 'German'
                ? 'de-DE'
                : language === 'Arabic'
                  ? 'ar-SA'
                  : language === 'Japanese'
                    ? 'ja-JP'
                    : language === 'Chinese'
                      ? 'zh-CN'
                      : 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        let spoken = '';
        for (let i = 0; i < ev.results.length; i++) {
          spoken += ev.results[i][0]?.transcript || '';
        }
        if (spoken.trim()) {
          setInput((prev) => (prev ? `${prev.trim()} ${spoken.trim()}` : spoken.trim()));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const toggleSpeak = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*_`#>|]/g, ' ').replace(/\s+/g, ' ').trim();
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utter);
  };

  const attachContextItem = (item: AttachedContextItem) => {
    setAttachedContexts((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      if (prev.length >= 5) return prev;
      return [...prev, item];
    });
    setContextMenuOpen(false);
  };

  const sendMessage = async (
    textOverride?: string,
    modeOverride?: GroundingMode,
    modelOverride?: AllowedChatModel,
    retryPayload?: {
      attachments: ChatAttachment[];
      contexts: AttachedContextItem[];
    }
  ) => {
    const trimmed = (textOverride ?? input).trim();
    const outgoingAttachments = retryPayload ? retryPayload.attachments : pendingAttachments;
    const outgoingContexts = retryPayload ? retryPayload.contexts : attachedContexts;

    if ((!trimmed && outgoingAttachments.length === 0) || chatLoading) return;

    const chosenMode = modeOverride ?? groundingMode;
    const chosenModel = modelOverride ?? model;
    const lastMsg = messages[messages.length - 1];
    const isRetryingSameUserTurn =
      Boolean(textOverride) &&
      lastMsg?.role === 'user' &&
      lastMsg.text === (trimmed || 'Analyze attached files');

    const userDisplayText = trimmed || 'Analyze attached engineering files';
    const nextMessages: ChatMessage[] = isRetryingSameUserTurn
      ? messages
      : [
          ...messages,
          {
            id: `u-${Date.now()}`,
            role: 'user',
            text: userDisplayText,
            ...(outgoingAttachments.length > 0 ? { attachments: outgoingAttachments } : {}),
            ...(outgoingContexts.length > 0 ? { contexts: outgoingContexts } : {}),
          },
        ];

    setMessages(nextMessages);
    if (!textOverride) {
      setInput('');
      setPendingAttachments([]);
    }
    setChatError(null);
    setLastFailedPayload(null);
    setChatLoading(true);

    const streamMsgId = `m-${Date.now()}`;
    let insertedAssistantMsg = false;

    const ensureAssistantSlot = (meta?: {
      model?: string;
      groundingMode?: GroundingMode;
      fallbackNotice?: string;
    }) => {
      if (insertedAssistantMsg) return;
      insertedAssistantMsg = true;
      setStreamingMsgId(streamMsgId);
      setMessages((prev) => [
        ...prev,
        {
          id: streamMsgId,
          role: 'model',
          text: '',
          model: meta?.model ?? chosenModel,
          groundingMode: meta?.groundingMode ?? chosenMode,
          ...(meta?.fallbackNotice ? { fallbackNotice: meta.fallbackNotice } : {}),
        },
      ]);
    };

    try {
      const apiMessages = nextMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({
          role: m.role,
          text: m.text,
          ...(m.attachments && m.attachments.length > 0
            ? {
                attachments: m.attachments.map((a) => ({
                  name: a.name,
                  mimeType: a.mimeType,
                  sizeBytes: a.sizeBytes,
                  ...(a.base64Data ? { base64Data: a.base64Data } : {}),
                  ...(a.textContent ? { textContent: a.textContent } : {}),
                })),
              }
            : {}),
        }));

      const res = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          model: chosenModel,
          persona,
          groundingMode: chosenMode,
          language,
          ...(outgoingContexts.length > 0
            ? {
                attachedContexts: outgoingContexts.map((c) => ({
                  kind: c.kind,
                  title: c.title,
                  summary: c.summary,
                })),
              }
            : {}),
          ...(chosenMode === 'maps' && userCoords ? { userLocation: userCoords } : {}),
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !res.body || !contentType.includes('text/event-stream')) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setChatError(errData.error || 'Unable to generate engineering response.');
        setLastFailedPayload({
          text: userDisplayText,
          mode: chosenMode,
          attachments: outgoingAttachments,
          contexts: outgoingContexts,
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split('\n\n');
        sseBuffer = events.pop() || '';

        for (const ev of events) {
          const dataLine = ev
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!dataLine) continue;
          const rawJson = dataLine.slice(6).trim();
          if (!rawJson) continue;

          let parsed: {
            chunk?: string;
            done?: boolean;
            error?: string;
            model?: string;
            groundingMode?: GroundingMode;
            fallbackNotice?: string;
            sources?: GroundingSource[];
          };
          try {
            parsed = JSON.parse(rawJson);
          } catch {
            continue;
          }

          if (parsed.error) {
            setChatError(parsed.error);
            setLastFailedPayload({
              text: userDisplayText,
              mode: chosenMode,
              attachments: outgoingAttachments,
              contexts: outgoingContexts,
            });
            continue;
          }

          if (parsed.fallbackNotice && !parsed.done) {
            ensureAssistantSlot({
              model: parsed.model,
              groundingMode: parsed.groundingMode,
              fallbackNotice: parsed.fallbackNotice,
            });
          }

          if (parsed.chunk) {
            ensureAssistantSlot();
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamMsgId ? { ...m, text: `${m.text}${parsed.chunk}` } : m
              )
            );
            threadEndRef.current?.scrollIntoView({ behavior: 'auto' });
          }

          if (parsed.done) {
            ensureAssistantSlot({
              model: parsed.model,
              groundingMode: parsed.groundingMode,
              fallbackNotice: parsed.fallbackNotice,
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamMsgId
                  ? {
                      ...m,
                      model: parsed.model ?? m.model,
                      groundingMode: parsed.groundingMode ?? m.groundingMode,
                      fallbackNotice: parsed.fallbackNotice ?? m.fallbackNotice,
                      sources: parsed.sources ?? m.sources,
                    }
                  : m
              )
            );
          }
        }
      }
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch {
      setChatError('Network error while contacting Gemini engineering service.');
      setLastFailedPayload({
        text: userDisplayText,
        mode: chosenMode,
        attachments: outgoingAttachments,
        contexts: outgoingContexts,
      });
    } finally {
      setChatLoading(false);
      setStreamingMsgId(null);
    }
  };

  useEffect(() => {
    if (externalTrigger?.text) {
      const { text, mode } = externalTrigger;
      onClearExternalTrigger?.();
      void sendMessage(text, mode);
    }
  }, [externalTrigger]);

  const filteredEngineers = useMemo(() => {
    const q = contextSearch.trim().toLowerCase();
    if (!q) return engineersList.slice(0, 8);
    return engineersList
      .filter(
        (e) =>
          e.fullName.toLowerCase().includes(q) ||
          e.engineerCode.toLowerCase().includes(q) ||
          e.cityName.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [engineersList, contextSearch]);

  const exportTranscript = () => {
    const md = buildTranscriptMarkdown(messages);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `engineering-chat-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const suggestAlreadyAttached =
    suggestedContext && attachedContexts.some((c) => c.id === suggestedContext.id);

  return (
    <section
      aria-label="Engineering AI chat conversation"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
      className={`relative flex flex-col surface-card ${
        compact ? 'h-full' : 'h-[640px]'
      }`}
    >
      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center rounded-[6px] border-2 border-dashed border-accent bg-surface/95 p-6 text-center">
          <Paperclip size={26} className="mb-2 text-accent" aria-hidden="true" />
          <div className="text-[15px] font-semibold text-text">
            Drop drawings, PDFs, or CSV tables to attach
          </div>
          <p className="mt-1 text-[13px] text-text-2">
            Supports PNG, JPEG, WebP, PDF, CSV, TXT, Markdown, and JSON (up to 5 MB each)
          </p>
        </div>
      )}

      {/* Top Conversation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-4 py-2.5 text-[12px] text-text-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium text-text">
            {MODEL_DESCRIPTIONS[model].label}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">
            {groundingMode === 'none'
              ? 'Standard'
              : groundingMode === 'search'
                ? 'Search'
                : 'Maps'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {setLanguage && (
            <label className="inline-flex items-center gap-1.5 text-[12px] text-text-2">
              <Globe size={13} aria-hidden="true" />
              <span className="sr-only">Response language</span>
              <select
                aria-label="Response language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as ResponseLanguage)}
                className="h-[34px] rounded-[8px] border border-border bg-bg px-2 text-[12px] text-text focus:border-accent focus:outline-none"
              >
                {RESPONSE_LANGUAGES.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {messages.length > 1 && (
            <>
              <button
                type="button"
                onClick={exportTranscript}
                title="Download Markdown transcript"
                className="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1 font-medium text-text-2 hover:text-text cursor-pointer"
              >
                <Download size={12} aria-hidden="true" />
                <span className="hidden sm:inline">Export</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMessages((prev) => prev.slice(0, 1));
                  setChatError(null);
                  setLastFailedPayload(null);
                }}
                className="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1 font-medium text-text-2 hover:text-text cursor-pointer"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {/* Suggested current-page context banner */}
      {suggestedContext && !suggestAlreadyAttached && (
        <div className="flex items-center justify-between gap-2 border-b border-divider bg-bg px-4 py-2 text-[12px]">
          <span className="truncate text-text-2">
            Viewing <strong className="font-medium text-text">{suggestedContext.title}</strong>
          </span>
          <button
            type="button"
            onClick={() => attachContextItem(suggestedContext)}
            className="inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center gap-1 rounded-[4px] border border-border bg-surface px-3 py-1 text-[12px] font-medium text-accent hover:border-accent cursor-pointer whitespace-nowrap"
          >
            <Plus size={12} aria-hidden="true" />
            Attach page context
          </button>
        </div>
      )}

      {/* Message Thread */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-[6px] border px-4 py-3 ${
                msg.role === 'user'
                  ? 'border-accent bg-accent text-surface'
                  : 'border-divider bg-bg text-text'
              }`}
            >
              {msg.fallbackNotice && (
                <div className="mb-2 rounded-[4px] border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-warning">
                  {msg.fallbackNotice}
                </div>
              )}

              {/* Attached context metadata line */}
              {msg.contexts && msg.contexts.length > 0 && (
                <div
                  className={`mb-2 flex flex-wrap items-center gap-1.5 text-[11px] ${
                    msg.role === 'user' ? 'text-surface/85' : 'text-text-2'
                  }`}
                >
                  <Layers size={11} aria-hidden="true" />
                  <span>Context: {msg.contexts.map((c) => c.title).join(' · ')}</span>
                </div>
              )}

              {/* Attached files inside message */}
              {msg.attachments && msg.attachments.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2">
                  {msg.attachments.map((att) =>
                    att.previewUrl ? (
                      <div key={att.id} className="overflow-hidden rounded-[4px] border border-white/25">
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="h-20 w-28 object-cover"
                        />
                        <div className="bg-black/35 px-1.5 py-0.5 text-[10px] truncate max-w-[112px]">
                          {att.name}
                        </div>
                      </div>
                    ) : (
                      <div
                        key={att.id}
                        className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-[11px] ${
                          msg.role === 'user'
                            ? 'border-white/30 bg-white/10 text-surface'
                            : 'border-border bg-surface text-text'
                        }`}
                      >
                        <FileText size={12} aria-hidden="true" />
                        <span className="max-w-[140px] truncate font-medium">{att.name}</span>
                        <span className="opacity-75">{formatFileSize(att.sizeBytes)}</span>
                      </div>
                    )
                  )}
                </div>
              )}

              <MarkdownContent content={msg.text} inverted={msg.role === 'user'} />

              {msg.id === streamingMsgId && (
                <span
                  aria-label="Streaming response"
                  className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-accent align-middle"
                />
              )}

              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-3 border-t border-border pt-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-2">
                    Grounded Sources
                  </div>
                  <ul className="space-y-1.5">
                    {msg.sources.map((src) => (
                      <li key={src.uri} className="text-[12px]">
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-accent underline hover:text-accent-hover"
                        >
                          {src.kind === 'maps' ? (
                            <MapPin size={12} aria-hidden="true" />
                          ) : (
                            <ExternalLink size={12} aria-hidden="true" />
                          )}
                          {src.title}
                        </a>
                        {src.snippet && (
                          <p className="mt-0.5 text-[11px] text-text-2">{src.snippet}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Message utility footer */}
              {msg.role === 'model' &&
                msg.id !== 'welcome' &&
                msg.text.trim() &&
                msg.id !== streamingMsgId && (
                  <div className="mt-2 flex items-center gap-3 border-t border-divider/80 pt-1.5 text-[11px] text-text-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(msg.text);
                      setCopiedId(msg.id);
                      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1500);
                    }}
                    className="inline-flex items-center gap-1 hover:text-text cursor-pointer"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check size={11} className="text-success" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy size={11} aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>

                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => toggleSpeak(msg.id, msg.text)}
                      className="inline-flex items-center gap-1 hover:text-text cursor-pointer"
                    >
                      {speakingId === msg.id ? (
                        <>
                          <VolumeX size={11} className="text-accent" aria-hidden="true" />
                          Stop audio
                        </>
                      ) : (
                        <>
                          <Volume2 size={11} aria-hidden="true" />
                          Listen
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {chatLoading && !streamingMsgId && (
          <div className="text-[13px] text-text-2">Thinking and checking engineering context...</div>
        )}
        <div ref={threadEndRef} />
      </div>

      {/* Error + 1-click Recovery */}
      {chatError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-divider bg-amber-50 px-3.5 py-2 text-[12px] text-danger"
        >
          <span>{chatError}</span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {lastFailedPayload && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void sendMessage(
                      lastFailedPayload.text,
                      lastFailedPayload.mode,
                      undefined,
                      {
                        attachments: lastFailedPayload.attachments,
                        contexts: lastFailedPayload.contexts,
                      }
                    )
                  }
                  className="rounded-[4px] border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-text hover:border-accent cursor-pointer"
                >
                  Retry
                </button>
                {model !== 'gemini-3.1-flash-lite' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModel('gemini-3.1-flash-lite');
                      void sendMessage(
                        lastFailedPayload.text,
                        lastFailedPayload.mode,
                        'gemini-3.1-flash-lite',
                        {
                          attachments: lastFailedPayload.attachments,
                          contexts: lastFailedPayload.contexts,
                        }
                      );
                    }}
                    className="rounded-[4px] bg-accent px-2.5 py-1 text-[12px] font-medium text-surface hover:bg-accent-hover cursor-pointer"
                  >
                    Switch to Flash Lite &amp; retry
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setChatError(null)}
              aria-label="Dismiss error"
              className="text-text-2 hover:text-text cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

              {/* Pending Attachments & Context Chips Strip */}
      {(pendingAttachments.length > 0 || attachedContexts.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-divider bg-bg px-4 py-2.5">
          {attachedContexts.map((ctx) => (
            <div
              key={ctx.id}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-accent/40 bg-surface px-2.5 py-1 text-[12px] text-text"
            >
              <Layers size={12} className="text-accent shrink-0" aria-hidden="true" />
              <span className="max-w-[160px] truncate font-medium">{ctx.title}</span>
              <button
                type="button"
                aria-label={`Remove ${ctx.title}`}
                onClick={() =>
                  setAttachedContexts((prev) => prev.filter((item) => item.id !== ctx.id))
                }
                className="text-text-2 hover:text-danger cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          ))}

          {pendingAttachments.map((att) => (
            <div
              key={att.id}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-border bg-surface px-2.5 py-1 text-[12px] text-text"
            >
              {att.previewUrl ? (
                <img
                  src={att.previewUrl}
                  alt={att.name}
                  className="h-5 w-5 rounded-[4px] object-cover shrink-0"
                />
              ) : att.mimeType === 'text/csv' ? (
                <FileSpreadsheet size={13} className="text-accent shrink-0" aria-hidden="true" />
              ) : (
                <FileText size={13} className="text-accent shrink-0" aria-hidden="true" />
              )}
              <span className="max-w-[140px] truncate font-medium">{att.name}</span>
              <span className="text-[11px] text-text-2">{formatFileSize(att.sizeBytes)}</span>
              <button
                type="button"
                aria-label={`Remove ${att.name}`}
                onClick={() =>
                  setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                }
                className="text-text-2 hover:text-danger cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modern Multimodal Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="border-t border-border bg-surface p-3.5 space-y-2.5 rounded-b-[20px]"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.webp,.pdf,.csv,.txt,.md,.json,image/png,image/jpeg,image/webp,application/pdf,text/csv,text/plain,text/markdown,application/json"
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
        />

        <div className="flex items-end gap-2.5">
          <textarea
            rows={compact ? 2 : 2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder="Ask or drop blueprints, PDFs, CSV load tables, or site photos..."
            disabled={chatLoading}
            className="min-h-[44px] max-h-[120px] flex-1 resize-none rounded-[4px] border border-border bg-bg px-3.5 py-2.5 text-[14px] text-text placeholder:text-text-2 focus:border-accent focus:bg-surface focus:outline-none"
          />

          <button
            type="submit"
            disabled={chatLoading || (!input.trim() && pendingAttachments.length === 0)}
            aria-label="Send message"
            className="inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[4px] bg-accent px-4 text-[14px] font-medium text-surface hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
          >
            <Send size={15} aria-hidden="true" />
            {!compact && <span>Send</span>}
          </button>
        </div>

        {/* Attachment & Tool Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="relative flex flex-wrap items-center gap-2" ref={contextWrapRef}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={pendingAttachments.length >= MAX_ATTACHMENTS_PER_MESSAGE || chatLoading}
              className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-[4px] border border-border bg-bg px-3 font-medium text-text hover:border-accent hover:text-accent disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Paperclip size={13} aria-hidden="true" />
              Attach file
            </button>

            <button
              type="button"
              onClick={() => setContextMenuOpen((prev) => !prev)}
              aria-expanded={contextMenuOpen}
              className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 rounded-[4px] border border-border bg-bg px-3 font-medium text-text hover:border-accent hover:text-accent cursor-pointer whitespace-nowrap"
            >
              <Plus size={13} aria-hidden="true" />
              Context
            </button>

            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                aria-label={listening ? 'Stop voice dictation' : 'Start voice dictation'}
                className={`inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 rounded-[4px] border px-3 font-medium cursor-pointer whitespace-nowrap ${
                  listening
                    ? 'border-danger bg-amber-50 text-danger'
                    : 'border-border bg-bg text-text hover:border-accent hover:text-accent'
                }`}
              >
                {listening ? (
                  <>
                    <MicOff size={13} aria-hidden="true" />
                    Listening
                  </>
                ) : (
                  <>
                    <Mic size={13} aria-hidden="true" />
                    Voice
                  </>
                )}
              </button>
            )}

            {/* + Context Directory & 3D Assembly Picker Popover */}
            {contextMenuOpen && (
              <div className="absolute bottom-12 left-0 z-40 w-[300px] max-w-[calc(100vw-48px)] rounded-[6px] border border-border bg-surface p-3.5 shadow-lg space-y-2.5">
                <div className="text-[12px] font-semibold text-text">
                  Attach directory or 3D context
                </div>

                {suggestedContext && !suggestAlreadyAttached && (
                  <button
                    type="button"
                    onClick={() => attachContextItem(suggestedContext)}
                    className="flex w-full min-h-[40px] items-center gap-2 rounded-[8px] border border-accent/40 bg-bg px-2.5 py-1.5 text-left text-[12px] font-medium text-accent hover:border-accent cursor-pointer"
                  >
                    <Layers size={13} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">Current: {suggestedContext.title}</span>
                  </button>
                )}

                <div>
                  <label htmlFor="ctx-search-input" className="sr-only">
                    Filter engineers
                  </label>
                  <input
                    id="ctx-search-input"
                    type="text"
                    value={contextSearch}
                    onChange={(e) => setContextSearch(e.target.value)}
                    placeholder="Filter engineers by name or city..."
                    className="h-[38px] w-full rounded-[4px] border border-border bg-bg px-3 text-[12px] text-text focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="max-h-[130px] overflow-y-auto space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-text-2">
                    Engineers
                  </div>
                  {loadingEngineers ? (
                    <div className="text-[12px] text-text-2 py-1">Loading directory...</div>
                  ) : (
                    filteredEngineers.map((eng) => (
                      <button
                        key={eng.slug}
                        type="button"
                        onClick={() =>
                          attachContextItem({
                            id: `eng:${eng.slug}`,
                            kind: 'engineer',
                            title: `${eng.fullName} (${eng.engineerCode})`,
                            summary: `${eng.headline}. Location: ${eng.cityName}, ${eng.countryName}. Experience: ${eng.yearsExperience} yrs. Score: ${eng.score.toFixed(1)}, World rank: ${eng.rankWorld ?? 'unranked'}. Specialties: ${eng.specialties.join(', ')}.`,
                          })
                        }
                        className="flex w-full min-h-[36px] items-center justify-between gap-2 rounded-[8px] px-2.5 py-1 text-left text-[12px] text-text hover:bg-bg cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <UserCheck size={12} className="text-accent shrink-0" aria-hidden="true" />
                          <span className="truncate">{eng.fullName}</span>
                        </span>
                        <span className="text-[11px] text-text-2 shrink-0">{eng.cityName}</span>
                      </button>
                    ))
                  )}
                </div>

                <div className="max-h-[115px] overflow-y-auto border-t border-divider pt-2 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-text-2">
                    3D Structural Assemblies
                  </div>
                  {ALL_STRUCTURE_IDS.slice(0, 8).map((sid) => {
                    const spec = STRUCTURE_SPECS[sid];
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() =>
                          attachContextItem({
                            id: `struct:${sid}`,
                            kind: 'structure',
                            title: spec.name,
                            summary: `${spec.subtitle}. Nominal span ${spec.spanMeters}m, max design load ${spec.maxLoadKn} kN, safety factor ${spec.safetyFactor}. Key parts: ${spec.parts.map((p) => p.label).join(', ')}.`,
                          })
                        }
                        className="flex w-full min-h-[36px] items-center justify-between gap-2 rounded-[8px] px-2.5 py-1 text-left text-[12px] text-text hover:bg-bg cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Building2 size={12} className="text-accent shrink-0" aria-hidden="true" />
                          <span className="truncate">{spec.name}</span>
                        </span>
                        <span className="text-[11px] text-text-2 shrink-0">
                          {spec.spanMeters}m
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <span className="hidden sm:inline text-[11px] text-text-2">
            Images, PDF, CSV, TXT, MD · Paste or drop files
          </span>
        </div>
      </form>
    </section>
  );
}
