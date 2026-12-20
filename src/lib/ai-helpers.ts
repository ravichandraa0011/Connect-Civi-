export type GroundingMode = 'none' | 'search' | 'maps';

export interface GroundingSource {
  kind: 'web' | 'maps';
  title: string;
  uri: string;
  snippet?: string;
}

export const ALLOWED_CHAT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
] as const;

export type AllowedChatModel = (typeof ALLOWED_CHAT_MODELS)[number];

export const MODEL_DESCRIPTIONS: Record<
  AllowedChatModel,
  { label: string; tier: 'standard' | 'paid'; summary: string }
> = {
  'gemini-4-hydrogen': {
    label: 'Gemini 4 Hydrogen',
    tier: 'standard',
    summary: 'Balanced engineering reasoning, Search & Maps grounding',
  },
  'gemini-3.1-flash-lite': {
    label: 'Gemini 3.1 Flash Lite',
    tier: 'standard',
    summary: 'Low-latency Q&A and specification summaries',
  },
  'gemini-4-neon': {
    label: 'Gemini 4 Neon',
    tier: 'paid',
    summary: 'Complex STEM, structural calculations (requires billing key)',
  },
  'gemini-4-carbon': {
    label: 'Gemini 4 Carbon',
    tier: 'paid',
    summary: 'Deep architectural & seismic root-cause review (requires billing key)',
  },
};

export interface RawGroundingChunk {
  web?: { uri?: string; title?: string };
  maps?: {
    uri?: string;
    title?: string;
    placeAnswerSources?: {
      reviewSnippets?: Array<{ content?: string }>;
    };
  };
}

export function extractGroundingSources(chunks: unknown): GroundingSource[] {
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const out: GroundingSource[] = [];

  for (const raw of chunks as RawGroundingChunk[]) {
    if (raw?.web?.uri) {
      const key = `web:${raw.web.uri}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          kind: 'web',
          uri: raw.web.uri,
          title: raw.web.title?.trim() || raw.web.uri,
        });
      }
    }
    if (raw?.maps?.uri) {
      const key = `maps:${raw.maps.uri}`;
      if (!seen.has(key)) {
        seen.add(key);
        const snippet = raw.maps.placeAnswerSources?.reviewSnippets
          ?.map((r) => r.content?.trim())
          .filter(Boolean)
          .join(' · ');
        out.push({
          kind: 'maps',
          uri: raw.maps.uri,
          title: raw.maps.title?.trim() || 'Google Maps Place',
          ...(snippet ? { snippet } : {}),
        });
      }
    }
  }

  return out;
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown AI error');
  let extractedMessage = rawMessage;

  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        extractedMessage = parsed.error.message;
      }
    } catch {
      // Keep rawMessage if not valid JSON
    }
  }

  if (
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    rawMessage.includes('GEMINI_API_KEY is not configured')
  ) {
    return {
      status: 403,
      message:
        'Gemini API credentials could not be verified. Check your API key in Settings > Secrets.',
    };
  }

  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message:
        'Rate limit or tier quota reached for this Gemini feature. Search/Maps grounding, paid models, and image generation may require a billing-enabled key in Settings > Secrets.',
    };
  }

  if (
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.includes('"code":503') ||
    rawMessage.includes('503') ||
    rawMessage.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      message:
        'The selected Gemini model is temporarily experiencing high demand (503). Try again in a moment or switch to Gemini 3.1 Flash Lite.',
    };
  }

  if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    return {
      status: 404,
      message: 'The selected Gemini model was not found or is unavailable for this key.',
    };
  }

  return {
    status: 502,
    message: extractedMessage || 'Unable to complete the Gemini request.',
  };
}
