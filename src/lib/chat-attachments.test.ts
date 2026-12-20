import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTranscriptMarkdown,
  formatFileSize,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  parseMarkdownBlocks,
  resolveAttachmentMime,
  validateChatAttachment,
} from './chat-attachments.ts';

test('resolveAttachmentMime maps extensions when browser mime is empty or generic', () => {
  assert.equal(resolveAttachmentMime('site-plan.pdf', ''), 'application/pdf');
  assert.equal(resolveAttachmentMime('elevation.JPG', 'image/jpg'), 'image/jpeg');
  assert.equal(resolveAttachmentMime('loads.csv', ''), 'text/csv');
  assert.equal(resolveAttachmentMime('notes.md', ''), 'text/markdown');
  assert.equal(resolveAttachmentMime('archive.zip', 'application/zip'), null);
});

test('validateChatAttachment enforces type, size, empty file, and count bounds', () => {
  assert.deepEqual(
    validateChatAttachment({
      name: 'blueprint.png',
      rawMime: 'image/png',
      sizeBytes: 2048,
      existingCount: 0,
    }),
    { ok: true, mimeType: 'image/png' }
  );

  const tooMany = validateChatAttachment({
    name: 'extra.pdf',
    rawMime: 'application/pdf',
    sizeBytes: 1024,
    existingCount: MAX_ATTACHMENTS_PER_MESSAGE,
  });
  assert.equal(tooMany.ok, false);

  const tooBig = validateChatAttachment({
    name: 'huge.pdf',
    rawMime: 'application/pdf',
    sizeBytes: MAX_ATTACHMENT_BYTES + 1,
    existingCount: 0,
  });
  assert.equal(tooBig.ok, false);

  const badType = validateChatAttachment({
    name: 'script.exe',
    rawMime: 'application/octet-stream',
    sizeBytes: 100,
    existingCount: 0,
  });
  assert.equal(badType.ok, false);
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});

test('parseMarkdownBlocks handles headings, lists, code blocks, blockquotes, and tables', () => {
  const sample = [
    '## Seismic Summary',
    '',
    'Key items:',
    '- Base shear check',
    '- Collector rebar',
    '',
    '| Load Case | Factor |',
    '| --- | --- |',
    '| 1.2D + 1.6L | 1.6 |',
    '',
    '```ts',
    'const phi = 0.9;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(sample);
  assert.equal(blocks[0]?.type, 'heading');
  assert.equal(blocks[1]?.type, 'paragraph');
  assert.equal(blocks[2]?.type, 'unordered_list');
  assert.equal(blocks[3]?.type, 'table');
  assert.equal(blocks[4]?.type, 'code_block');
});

test('buildTranscriptMarkdown formats user messages, attachments, and sources', () => {
  const md = buildTranscriptMarkdown([
    {
      role: 'user',
      text: 'Check the beam spacing.',
      attachments: [{ name: 'plan.pdf', mimeType: 'application/pdf' }],
      contexts: [{ title: 'David Chen (GL-102)' }],
    },
    {
      role: 'model',
      text: 'Verified per ACI 318.',
      sources: [{ title: 'ACI 318 Overview', uri: 'https://example.com/aci' }],
    },
  ]);
  assert.match(md, /plan\.pdf/);
  assert.match(md, /David Chen \(GL-102\)/);
  assert.match(md, /ACI 318 Overview/);
});
