/**
 * XSS-safe Markdown preview (FR-129, FR-130).
 * Never uses dangerouslySetInnerHTML or raw HTML tags.
 * Only permits http:, https:, and mailto: URLs; others render as plain text.
 */

import type { ReactNode } from "react";

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function isSafeHref(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return SAFE_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function renderInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern =
    /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (isSafeHref(href)) {
        tokens.push(
          <a
            key={`lnk-${keyIdx++}`}
            href={href.trim()}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: "var(--brand-primary)",
              textDecoration: "underline",
            }}
          >
            {label}
          </a>,
        );
      } else {
        tokens.push(<span key={`txt-${keyIdx++}`}>{label}</span>);
      }
    } else if (match[4] !== undefined) {
      tokens.push(<strong key={`b-${keyIdx++}`}>{match[4]}</strong>);
    } else if (match[5] !== undefined) {
      tokens.push(
        <code
          key={`c-${keyIdx++}`}
          style={{
            background: "var(--bg-surface)",
            padding: "2px 6px",
            borderRadius: 6,
            fontFamily: "var(--font-mono)",
            fontSize: "0.9em",
          }}
        >
          {match[5]}
        </code>,
      );
    } else if (match[6] !== undefined) {
      tokens.push(<em key={`i-${keyIdx++}`}>{match[6]}</em>);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function MarkdownPreview({ markdown }: { readonly markdown: string }) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h3
          key={`h3-${blockKey++}`}
          style={{ fontSize: 18, margin: "16px 0 8px" }}
        >
          {renderInline(trimmed.slice(4))}
        </h3>,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h2
          key={`h2-${blockKey++}`}
          style={{ fontSize: 22, margin: "20px 0 8px" }}
        >
          {renderInline(trimmed.slice(3))}
        </h2>,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h1
          key={`h1-${blockKey++}`}
          style={{ fontSize: 26, margin: "20px 0 10px" }}
        >
          {renderInline(trimmed.slice(2))}
        </h1>,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const items: ReactNode[] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? "").trim();
        if (!cur.startsWith("- ") && !cur.startsWith("* ")) break;
        items.push(
          <li key={`li-${blockKey++}`}>{renderInline(cur.slice(2))}</li>,
        );
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          style={{ margin: "8px 0 12px", paddingLeft: 22 }}
        >
          {items}
        </ul>,
      );
      continue;
    }

    if (trimmed.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`bq-${blockKey++}`}
          style={{
            margin: "10px 0",
            padding: "8px 14px",
            borderLeft: "3px solid var(--brand-primary)",
            background: "var(--bg-surface)",
            color: "var(--text-secondary)",
          }}
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>,
      );
      i += 1;
      continue;
    }

    blocks.push(
      <p
        key={`p-${blockKey++}`}
        style={{ margin: "0 0 12px", lineHeight: 1.65 }}
      >
        {renderInline(trimmed)}
      </p>,
    );
    i += 1;
  }

  return (
    <div style={{ color: "var(--text-primary)", fontSize: 15 }}>
      {blocks.length > 0 ? (
        blocks
      ) : (
        <span style={{ color: "var(--text-muted)" }}>
          Nothing to preview yet.
        </span>
      )}
    </div>
  );
}
