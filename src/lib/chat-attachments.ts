export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;

export const BINARY_ATTACHMENT_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const;

export const TEXT_ATTACHMENT_MIMES = [
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
] as const;

export const ALL_SUPPORTED_ATTACHMENT_MIMES = [
  ...BINARY_ATTACHMENT_MIMES,
  ...TEXT_ATTACHMENT_MIMES,
] as const;

export type SupportedAttachmentMime = (typeof ALL_SUPPORTED_ATTACHMENT_MIMES)[number];

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: SupportedAttachmentMime;
  sizeBytes: number;
  base64Data?: string;
  textContent?: string;
  previewUrl?: string;
}

export interface AttachedContextItem {
  id: string;
  kind: 'engineer' | 'project' | 'structure' | 'page';
  title: string;
  summary: string;
}

export const RESPONSE_LANGUAGES = [
  { id: 'auto', label: 'Auto (match prompt)' },
  { id: 'English', label: 'English' },
  { id: 'Hindi', label: 'Hindi (हिन्दी)' },
  { id: 'Spanish', label: 'Spanish (Español)' },
  { id: 'French', label: 'French (Français)' },
  { id: 'German', label: 'German (Deutsch)' },
  { id: 'Arabic', label: 'Arabic (العربية)' },
  { id: 'Japanese', label: 'Japanese (日本語)' },
  { id: 'Chinese', label: 'Chinese (中文)' },
] as const;

export type ResponseLanguage = (typeof RESPONSE_LANGUAGES)[number]['id'];

export function resolveAttachmentMime(
  fileName: string,
  rawMime: string
): SupportedAttachmentMime | null {
  const normalized = rawMime.trim().toLowerCase();
  if (normalized === 'image/jpg') return 'image/jpeg';
  if ((ALL_SUPPORTED_ATTACHMENT_MIMES as readonly string[]).includes(normalized)) {
    return normalized as SupportedAttachmentMime;
  }

  const lowerName = fileName.trim().toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.csv')) return 'text/csv';
  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) return 'text/markdown';
  if (lowerName.endsWith('.json')) return 'application/json';
  if (lowerName.endsWith('.txt') || lowerName.endsWith('.log')) return 'text/plain';
  return null;
}

export function isBinaryAttachmentMime(mime: SupportedAttachmentMime): boolean {
  return (BINARY_ATTACHMENT_MIMES as readonly string[]).includes(mime);
}

export function validateChatAttachment(params: {
  name: string;
  rawMime: string;
  sizeBytes: number;
  existingCount: number;
}): { ok: true; mimeType: SupportedAttachmentMime } | { ok: false; error: string } {
  if (params.existingCount >= MAX_ATTACHMENTS_PER_MESSAGE) {
    return {
      ok: false,
      error: `Maximum ${MAX_ATTACHMENTS_PER_MESSAGE} attachments per message.`,
    };
  }
  if (params.sizeBytes <= 0) {
    return { ok: false, error: `${params.name} is empty.` };
  }
  if (params.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `${params.name} exceeds the ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB limit.`,
    };
  }
  const mime = resolveAttachmentMime(params.name, params.rawMime);
  if (!mime) {
    return {
      ok: false,
      error: `Unsupported file type for ${params.name}. Use PNG, JPEG, WebP, PDF, CSV, TXT, MD, or JSON.`,
    };
  }
  return { ok: true, mimeType: mime };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'unordered_list'; items: string[] }
  | { type: 'ordered_list'; items: string[] }
  | { type: 'code_block'; language: string; code: string }
  | { type: 'blockquote'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] };

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length >= 3;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!isTableRow(trimmed)) return false;
  const cells = trimmed
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim());
}

export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  const normalized = (input ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i++;
      }
      blocks.push({ type: 'code_block', language: lang, code: codeLines.join('\n') });
      continue;
    }

    // Heading (# through ######)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      i++;
      continue;
    }

    // Markdown table
    if (i + 1 < lines.length && isTableRow(line) && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableCells(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join('\n') });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'unordered_list', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ordered_list', items });
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim();
      if (
        !nextTrimmed ||
        nextTrimmed.startsWith('```') ||
        /^#{1,6}\s+/.test(nextTrimmed) ||
        nextTrimmed.startsWith('>') ||
        /^[-*+]\s+/.test(nextTrimmed) ||
        /^\d+\.\s+/.test(nextTrimmed) ||
        (i + 1 < lines.length && isTableRow(lines[i]) && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export function buildTranscriptMarkdown(
  messages: Array<{
    role: 'user' | 'model';
    text: string;
    attachments?: Array<{ name: string; mimeType: string }>;
    contexts?: Array<{ title: string }>;
    sources?: Array<{ title: string; uri: string }>;
  }>
): string {
  const lines: string[] = [
    '# Civil Engineering AI Studio Transcript',
    `Exported: ${new Date().toISOString()}`,
    '',
  ];

  for (const m of messages) {
    lines.push(m.role === 'user' ? '## User' : '## Engineering Assistant');
    if (m.contexts && m.contexts.length > 0) {
      lines.push(`*Context:* ${m.contexts.map((c) => c.title).join(', ')}`);
    }
    if (m.attachments && m.attachments.length > 0) {
      lines.push(`*Attachments:* ${m.attachments.map((a) => `${a.name} (${a.mimeType})`).join(', ')}`);
    }
    lines.push('');
    lines.push(m.text.trim());
    if (m.sources && m.sources.length > 0) {
      lines.push('');
      lines.push('**Sources:**');
      for (const s of m.sources) {
        lines.push(`- [${s.title}](${s.uri})`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}
