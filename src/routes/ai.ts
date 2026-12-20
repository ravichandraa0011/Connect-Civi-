import express from 'express';
import { z } from 'zod';
import { getGeminiClient } from '../lib/gemini.ts';
import {
  ALLOWED_CHAT_MODELS,
  extractGroundingSources,
  formatGeminiError,
} from '../lib/ai-helpers.ts';

const router = express.Router();

const SYSTEM_INSTRUCTIONS: Record<string, string> = {
  advisor:
    'You are an experienced licensed structural and civil engineering advisor inside Connect Civi. Give clear, practical engineering explanations covering residential foundations, structural framing, drainage, permitting workflows, and contractor verification. State assumptions and advise consulting a locally licensed engineer for stamped calculations.',
  codes:
    'You are a building code and municipal permitting research specialist. Summarize applicable standards (IBC, IRC, ASCE 7, ACI 318, Eurocode, local zoning/permitting rules) accurately with clear citations when grounded.',
  site:
    'You are a geotechnical and site-context engineering specialist. Focus on local municipal offices, drainage/flood context, soil considerations, nearby permitting authorities, and site logistics.',
};

function isQuotaOrRateLimit(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.toLowerCase().includes('quota')
  );
}

function isTransientUnavailable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('UNAVAILABLE') ||
    msg.includes('503') ||
    msg.toLowerCase().includes('high demand')
  );
}

function isRecoverableTierOrLoadError(err: unknown): boolean {
  return isQuotaOrRateLimit(err) || isTransientUnavailable(err);
}

const attachmentSchema = z.object({
  name: z.string().min(1).max(240),
  mimeType: z.enum([
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/json',
  ]),
  sizeBytes: z.number().int().min(1).max(5_500_000),
  base64Data: z.string().max(8_000_000).optional(),
  textContent: z.string().max(120_000).optional(),
});

const attachedContextSchema = z.object({
  kind: z.enum(['engineer', 'project', 'structure', 'page']),
  title: z.string().min(1).max(200),
  summary: z.string().min(1).max(2500),
});

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(12000),
        attachments: z.array(attachmentSchema).max(4).optional(),
      })
    )
    .min(1)
    .max(40),
  model: z.enum(ALLOWED_CHAT_MODELS).default('gemini-4-hydrogen'),
  persona: z.enum(['advisor', 'codes', 'site']).default('advisor'),
  groundingMode: z.enum(['none', 'search', 'maps']).default('none'),
  language: z.string().min(1).max(40).default('auto'),
  attachedContexts: z.array(attachedContextSchema).max(5).optional(),
  userLocation: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
});

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

function buildLanguageInstruction(language: string): string {
  const formattingNote =
    'Format output cleanly using standard Markdown (headings, bullet lists, tables, or inline code). Write engineering formulas in plain readable notation (for example `1.2D + 1.6L = 96.0 kN`) without raw LaTeX `$...$` or `\\text{}` wrappers.';
  const clean = language.trim();
  if (!clean || clean.toLowerCase() === 'auto') {
    return `Respond in the same natural language used by the user in their latest message (default to English if unclear). Keep engineering terms accurate and clear. ${formattingNote}`;
  }
  return `Respond in ${clean}. Keep structural and civil engineering nomenclature accurate. ${formattingNote}`;
}

function buildSystemInstruction(
  persona: string,
  language: string,
  attachedContexts?: Array<z.infer<typeof attachedContextSchema>>
): string {
  const base = SYSTEM_INSTRUCTIONS[persona] || SYSTEM_INSTRUCTIONS.advisor;
  const langRule = buildLanguageInstruction(language);
  const contextBlock =
    attachedContexts && attachedContexts.length > 0
      ? `\n\nAttached Directory & Project Context:\n${attachedContexts
          .map((c) => `- [${c.kind.toUpperCase()}] ${c.title}: ${c.summary}`)
          .join('\n')}`
      : '';
  return `${base}\n\n${langRule}${contextBlock}`;
}

function buildMessageParts(
  msg: z.infer<typeof chatSchema>['messages'][number],
  includeInlineMedia: boolean
): GeminiPart[] {
  const parts: GeminiPart[] = [];
  if (msg.attachments && msg.attachments.length > 0) {
    for (const att of msg.attachments) {
      if (att.base64Data && includeInlineMedia) {
        parts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.base64Data,
          },
        });
        parts.push({
          text: `[Attached file: ${att.name} (${att.mimeType})]`,
        });
      } else if (att.textContent) {
        parts.push({
          text: `[Attached document: ${att.name} (${att.mimeType})]\n\`\`\`\n${att.textContent}\n\`\`\``,
        });
      } else {
        parts.push({
          text: `[Previously attached file: ${att.name} (${att.mimeType})]`,
        });
      }
    }
  }
  const trimmed = msg.text.trim();
  if (trimmed) {
    parts.push({ text: trimmed });
  } else if (parts.length > 0) {
    parts.push({ text: 'Please analyze the attached file(s) from a civil and structural engineering perspective.' });
  }
  return parts;
}

function buildChatConfig(
  systemInstruction: string,
  mode: 'none' | 'search' | 'maps',
  userLocation?: { latitude: number; longitude: number }
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    systemInstruction,
  };
  if (mode === 'search') {
    config.tools = [{ googleSearch: {} }];
  } else if (mode === 'maps') {
    config.tools = [{ googleMaps: {} }];
    if (userLocation) {
      config.toolConfig = {
        retrievalConfig: {
          latLng: {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
          },
        },
      };
    }
  }
  return config;
}

router.post('/chat', async (req, res) => {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
      return;
    }

    const { messages, model, persona, groundingMode, language, attachedContexts, userLocation } =
      parsed.data;
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage.text.trim() && !(lastMessage.attachments?.length)) {
      res.status(400).json({ error: 'Enter a prompt or attach a file.' });
      return;
    }

    const ai = getGeminiClient();
    const systemInstruction = buildSystemInstruction(persona, language, attachedContexts);
    const priorHistory = messages.slice(0, -1).map((m) => ({
      role: m.role,
      parts: buildMessageParts(m, false),
    }));
    const latestParts = buildMessageParts(lastMessage, true);

    const runChat = async (targetModel: string, mode: 'none' | 'search' | 'maps') => {
      const chat = ai.chats.create({
        model: targetModel,
        history: priorHistory,
        config: buildChatConfig(systemInstruction, mode, userLocation),
      });
      return chat.sendMessage({ message: latestParts });
    };

    const primaryModel = groundingMode !== 'none' ? 'gemini-4-hydrogen' : model;
    let activeModel = primaryModel;
    let activeMode: 'none' | 'search' | 'maps' = groundingMode;
    let fallbackNotice: string | undefined;
    let response;

    try {
      response = await runChat(activeModel, activeMode);
    } catch (firstErr) {
      if (!isRecoverableTierOrLoadError(firstErr)) {
        throw firstErr;
      }

      if (activeMode !== 'none') {
        const requestedLabel = activeMode === 'maps' ? 'Google Maps' : 'Google Search';
        activeMode = 'none';
        activeModel = model === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
        fallbackNotice = `Live ${requestedLabel} grounding is unavailable on the current API key tier; responded using standard Gemini engineering reasoning.`;
        try {
          response = await runChat(activeModel, 'none');
        } catch (secondErr) {
          if (!isRecoverableTierOrLoadError(secondErr)) throw secondErr;
          await new Promise((r) => setTimeout(r, 600));
          activeModel = 'gemini-3.1-flash-lite';
          response = await runChat(activeModel, 'none');
        }
      } else {
        await new Promise((r) => setTimeout(r, 450));
        const fallbackModel =
          activeModel === 'gemini-3.1-flash-lite'
            ? 'gemini-4-hydrogen'
            : 'gemini-3.1-flash-lite';
        if (activeModel === 'gemini-4-neon' || activeModel === 'gemini-4-carbon') {
          fallbackNotice = `${activeModel} requires a billing-tier quota; responded using ${fallbackModel}.`;
        } else {
          fallbackNotice = `Switched to ${fallbackModel} due to temporary rate or demand limits on ${activeModel}.`;
        }
        activeModel = fallbackModel;
        try {
          response = await runChat(activeModel, 'none');
        } catch (secondErr) {
          if (!isRecoverableTierOrLoadError(secondErr)) throw secondErr;
          await new Promise((r) => setTimeout(r, 900));
          activeModel = 'gemini-3.1-flash-lite';
          response = await runChat(activeModel, 'none');
        }
      }
    }

    const sources = extractGroundingSources(
      response.candidates?.[0]?.groundingMetadata?.groundingChunks
    );

    res.json({
      text: response.text ?? '',
      model: activeModel,
      groundingMode: activeMode,
      sources,
      ...(fallbackNotice ? { fallbackNotice } : {}),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.warn('POST /api/ai/chat handled error:', formatted.status, formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

router.post('/chat/stream', async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
    return;
  }

  const { messages, model, persona, groundingMode, language, attachedContexts, userLocation } =
    parsed.data;
  const lastMessage = messages[messages.length - 1];
  if (!lastMessage.text.trim() && !(lastMessage.attachments?.length)) {
    res.status(400).json({ error: 'Enter a prompt or attach a file.' });
    return;
  }

  const ai = getGeminiClient();
  const systemInstruction = buildSystemInstruction(persona, language, attachedContexts);
  const priorHistory = messages.slice(0, -1).map((m) => ({
    role: m.role,
    parts: buildMessageParts(m, false),
  }));
  const latestParts = buildMessageParts(lastMessage, true);

  const openStream = async (targetModel: string, mode: 'none' | 'search' | 'maps') => {
    const chat = ai.chats.create({
      model: targetModel,
      history: priorHistory,
      config: buildChatConfig(systemInstruction, mode, userLocation),
    });
    return chat.sendMessageStream({ message: latestParts });
  };

  const primaryModel = groundingMode !== 'none' ? 'gemini-4-hydrogen' : model;
  let activeModel = primaryModel;
  let activeMode: 'none' | 'search' | 'maps' = groundingMode;
  let fallbackNotice: string | undefined;
  let stream;

  try {
    try {
      stream = await openStream(activeModel, activeMode);
    } catch (firstErr) {
      if (!isRecoverableTierOrLoadError(firstErr)) throw firstErr;

      if (activeMode !== 'none') {
        const requestedLabel = activeMode === 'maps' ? 'Google Maps' : 'Google Search';
        activeMode = 'none';
        activeModel = model === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
        fallbackNotice = `Live ${requestedLabel} grounding is unavailable on the current API key tier; responded using standard Gemini engineering reasoning.`;
        try {
          stream = await openStream(activeModel, 'none');
        } catch (secondErr) {
          if (!isRecoverableTierOrLoadError(secondErr)) throw secondErr;
          await new Promise((r) => setTimeout(r, 600));
          activeModel = 'gemini-3.1-flash-lite';
          stream = await openStream(activeModel, 'none');
        }
      } else {
        await new Promise((r) => setTimeout(r, 450));
        const fallbackModel =
          activeModel === 'gemini-3.1-flash-lite'
            ? 'gemini-4-hydrogen'
            : 'gemini-3.1-flash-lite';
        fallbackNotice =
          activeModel === 'gemini-4-neon' || activeModel === 'gemini-4-carbon'
            ? `${activeModel} requires a billing-tier quota; responded using ${fallbackModel}.`
            : `Switched to ${fallbackModel} due to temporary rate or demand limits on ${activeModel}.`;
        activeModel = fallbackModel;
        try {
          stream = await openStream(activeModel, 'none');
        } catch (secondErr) {
          if (!isRecoverableTierOrLoadError(secondErr)) throw secondErr;
          await new Promise((r) => setTimeout(r, 900));
          activeModel = 'gemini-3.1-flash-lite';
          stream = await openStream(activeModel, 'none');
        }
      }
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    if (fallbackNotice) {
      writeEvent({ fallbackNotice, model: activeModel, groundingMode: activeMode });
    }

    let lastChunk: unknown = null;
    try {
      for await (const chunk of stream) {
        lastChunk = chunk;
        const text = chunk.text ?? '';
        if (text) {
          writeEvent({ chunk: text });
        }
      }
      const chunks =
        (lastChunk as { candidates?: Array<{ groundingMetadata?: { groundingChunks?: unknown } }> })
          ?.candidates?.[0]?.groundingMetadata?.groundingChunks;
      const sources = extractGroundingSources(chunks);
      writeEvent({
        done: true,
        model: activeModel,
        groundingMode: activeMode,
        sources,
        ...(fallbackNotice ? { fallbackNotice } : {}),
      });
    } catch (streamErr) {
      const formatted = formatGeminiError(streamErr);
      writeEvent({ error: formatted.message });
    } finally {
      res.end();
    }
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.warn('POST /api/ai/chat/stream handled error:', formatted.status, formatted.message);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

const searchGroundingSchema = z.object({
  query: z.string().min(3).max(500),
});

router.post('/search-grounding', async (req, res) => {
  try {
    const parsed = searchGroundingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid engineering or building code query.' });
      return;
    }

    const ai = getGeminiClient();
    const systemInstruction =
      'Provide concise, structured civil engineering and building-code guidance grounded in current web sources.';
    let grounded = true;
    let fallbackNotice: string | undefined;
    let response;

    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: parsed.data.query,
        config: {
          systemInstruction,
          tools: [{ googleSearch: {} }],
        },
      });
    } catch (firstErr) {
      if (!isRecoverableTierOrLoadError(firstErr)) throw firstErr;
      grounded = false;
      fallbackNotice =
        'Live Google Search grounding is unavailable on the current API key tier; showing standard Gemini building-code guidance.';
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: parsed.data.query,
          config: { systemInstruction },
        });
      } catch (secondErr) {
        if (!isRecoverableTierOrLoadError(secondErr)) throw secondErr;
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: parsed.data.query,
          config: { systemInstruction },
        });
      }
    }

    const sources = extractGroundingSources(
      response.candidates?.[0]?.groundingMetadata?.groundingChunks
    );

    res.json({
      text: response.text ?? '',
      sources,
      grounded,
      ...(fallbackNotice ? { fallbackNotice } : {}),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.warn('POST /api/ai/search-grounding handled error:', formatted.status, formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const mapsGroundingSchema = z.object({
  query: z.string().min(3).max(500),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

router.post('/maps-grounding', async (req, res) => {
  try {
    const parsed = mapsGroundingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid location or site context query.' });
      return;
    }

    const { query, latitude, longitude } = parsed.data;
    const ai = getGeminiClient();

    const config: Record<string, unknown> = {
      systemInstruction:
        'Provide practical local civil engineering, permitting office, and geographic site context using Google Maps results. Never invent place names or addresses.',
      tools: [{ googleMaps: {} }],
    };

    if (latitude !== undefined && longitude !== undefined) {
      config.toolConfig = {
        retrievalConfig: {
          latLng: { latitude, longitude },
        },
      };
    }

    let grounded = true;
    let fallbackNotice: string | undefined;
    let response;

    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: query,
        config,
      });
    } catch (firstErr) {
      if (!isRecoverableTierOrLoadError(firstErr)) throw firstErr;
      grounded = false;
      fallbackNotice =
        'Live Google Maps grounding quota is unavailable on the current API key tier; showing standard Gemini permitting and geotechnical overview.';
      const fallbackInstruction =
        'Provide concise, practical local civil engineering permitting overview, typical municipal review authorities, and regional geotechnical considerations for the requested city. If exact street addresses are uncertain without live Maps lookup, advise checking the official municipal portal rather than guessing street numbers.';
      const coordNote =
        latitude !== undefined && longitude !== undefined
          ? `\nReference coordinates: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
          : '';
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${query}${coordNote}`,
          config: { systemInstruction: fallbackInstruction },
        });
      } catch (secondErr) {
        if (!isRecoverableTierOrLoadError(secondErr)) throw secondErr;
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `${query}${coordNote}`,
          config: { systemInstruction: fallbackInstruction },
        });
      }
    }

    const sources = extractGroundingSources(
      response.candidates?.[0]?.groundingMetadata?.groundingChunks
    );

    res.json({
      text: response.text ?? '',
      sources,
      grounded,
      ...(fallbackNotice ? { fallbackNotice } : {}),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.warn('POST /api/ai/maps-grounding handled error:', formatted.status, formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const imageStudioSchema = z.object({
  prompt: z.string().min(4).max(1500),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '16:9', '9:16']).default('16:9'),
  imageSize: z.enum(['1K', '2K']).default('1K'),
  sourceImageBase64: z.string().max(8_000_000).optional(),
  sourceMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
});

router.post('/image', async (req, res) => {
  try {
    const parsed = imageStudioSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid image request.' });
      return;
    }

    const { prompt, aspectRatio, imageSize, sourceImageBase64, sourceMimeType } = parsed.data;
    const ai = getGeminiClient();

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];

    if (sourceImageBase64 && sourceMimeType) {
      parts.push({
        inlineData: {
          data: sourceImageBase64,
          mimeType: sourceMimeType,
        },
      });
    }

    parts.push({ text: prompt });

    const response = await ai.models.generateContent({
      model: 'gemini-nano-banana-2.1',
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio,
          imageSize,
        },
      },
    });

    let imageUrl: string | null = null;
    const notes: string[] = [];

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data && !imageUrl) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        imageUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        notes.push(part.text);
      }
    }

    if (!imageUrl) {
      res.status(502).json({
        error: notes.join(' ') || 'The model did not return an image for this prompt.',
      });
      return;
    }

    res.json({
      imageUrl,
      notes: notes.join('\n').trim(),
      model: 'gemini-nano-banana-2.1',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.warn('POST /api/ai/image handled error:', formatted.status, formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
