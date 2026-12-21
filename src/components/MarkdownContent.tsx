import React, { memo, useMemo } from 'react';
import { parseMarkdownBlocks } from '../lib/chat-attachments.ts';

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`c-${key++}`}
          className="rounded-[3px] border border-divider bg-surface px-1 py-0.5 font-mono-tabular text-[0.9em] text-text"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`b-${key++}`} className="font-semibold text-text">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`i-${key++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (match[2] && match[3]) {
      tokens.push(
        <a
          key={`a-${key++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent underline hover:text-accent-hover"
        >
          {match[2]}
        </a>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export const MarkdownContent = memo(function MarkdownContent({
  content,
  inverted = false,
}: {
  content: string;
  inverted?: boolean;
}) {
  const blocks = useMemo(
    () => (inverted ? [] : parseMarkdownBlocks(content)),
    [content, inverted]
  );

  if (inverted) {
    return <div className="whitespace-pre-wrap text-[14px] leading-relaxed">{content}</div>;
  }

  if (blocks.length === 0) {
    return <div className="whitespace-pre-wrap text-[14px] leading-relaxed">{content}</div>;
  }

  return (
    <div className="space-y-2.5 text-[14px] leading-relaxed text-text">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'text-[17px] font-semibold'
              : block.level === 2
                ? 'text-[15px] font-semibold'
                : 'text-[14px] font-semibold';
          return (
            <div key={idx} className={`${sizeClass} text-text pt-0.5`}>
              {renderInline(block.text)}
            </div>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={idx} className="whitespace-pre-wrap">
              {renderInline(block.text)}
            </p>
          );
        }

        if (block.type === 'unordered_list') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ordered_list') {
          return (
            <ol key={idx} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-accent pl-3 text-[13px] text-text-2 italic whitespace-pre-wrap"
            >
              {renderInline(block.text)}
            </blockquote>
          );
        }

        if (block.type === 'code_block') {
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-[4px] border border-divider bg-surface p-3 font-mono-tabular text-[12px] text-text"
            >
              <code>{block.code}</code>
            </pre>
          );
        }

        if (block.type === 'table') {
          return (
            <div key={idx} className="overflow-x-auto rounded-[4px] border border-divider">
              <table className="min-w-full border-collapse text-left text-[12px]">
                <thead className="bg-surface text-text">
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th key={hIdx} className="border-b border-divider px-2.5 py-1.5 font-semibold">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-divider last:border-b-0">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-2.5 py-1.5 text-text-2">
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
});
