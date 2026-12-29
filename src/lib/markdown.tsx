import type { ReactNode } from "react";

const INLINE_PATTERN_SOURCE =
  "(\\*\\*[^*\\n]+\\*\\*|\\*[^*\\n]+\\*|`[^`\\n]+`|\\[[^\\]\\n]+\\]\\(https?:\\/\\/[^)\\s]+\\)|https?:\\/\\/[^\\s<>()]+)";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let idx = 0;
  // Regex locale à chaque appel : renderInline est récursif (gras → contenu),
  // un regex global partagé verrait son lastIndex réinitialisé par l'appel imbriqué
  // et boucherait indéfiniment sur le même jeton.
  const pattern = new RegExp(INLINE_PATTERN_SOURCE, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-i${idx++}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>);
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (link) {
        nodes.push(
          <a key={key} href={link[2]} target="_blank" rel="noreferrer noopener">
            {link[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      let url = token;
      let suffix = "";
      while (/[.,;:!?)]$/.test(url)) {
        suffix = url.slice(-1) + suffix;
        url = url.slice(0, -1);
      }
      nodes.push(
        <a key={key} href={url} target="_blank" rel="noreferrer noopener">
          {url}
        </a>,
      );
      if (suffix) nodes.push(suffix);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "quote"; lines: string[] }
  | { type: "code"; text: string }
  | { type: "hr" };

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  let para: string[] | null = null;
  const flushPara = () => {
    if (para && para.length > 0) blocks.push({ type: "paragraph", lines: para });
    para = null;
  };
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      i++;
      continue;
    }
    if (trimmed.startsWith("```")) {
      flushPara();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: "code", text: buf.join("\n") });
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushPara();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushPara();
      blocks.push({ type: "hr" });
      i++;
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      flushPara();
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, "").trim());
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      flushPara();
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, "").trim());
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }
    if (trimmed.startsWith("> ")) {
      flushPara();
      const q: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        q.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: "quote", lines: q });
      continue;
    }
    // Ligne de continuation d'une liste : « - item » suivi de lignes indentées.
    if (para === null && blocks.length > 0 && (blocks[blocks.length - 1].type === "ul" || blocks[blocks.length - 1].type === "ol") && /^\s{2,}\S/.test(line)) {
      const lastBlock = blocks[blocks.length - 1] as { type: "ul" | "ol"; items: string[] };
      lastBlock.items[lastBlock.items.length - 1] += ` ${trimmed}`;
      i++;
      continue;
    }
    if (para === null) para = [];
    para.push(trimmed);
    i++;
  }
  flushPara();
  return blocks;
}

/** Rendu Markdown minimal et sûr (sans innerHTML) pour les réponses de l'agent. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parseBlocks(text);
  return (
    <div className={`md${className ? ` ${className}` : ""}`}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading": {
            const Tag = (b.level <= 2 ? "h3" : b.level === 3 ? "h4" : "h5") as "h3" | "h4" | "h5";
            return <Tag key={i}>{renderInline(b.text, `h${i}`)}</Tag>;
          }
          case "paragraph":
            return (
              <p key={i}>
                {b.lines.map((line, j) => (
                  <span key={j}>
                    {j > 0 && <br />}
                    {renderInline(line, `p${i}-${j}`)}
                  </span>
                ))}
              </p>
            );
          case "ul":
            return (
              <ul key={i}>
                {b.items.map((item, j) => (
                  <li key={j}>{renderInline(item, `ul${i}-${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i}>
                {b.items.map((item, j) => (
                  <li key={j}>{renderInline(item, `ol${i}-${j}`)}</li>
                ))}
              </ol>
            );
          case "quote":
            return (
              <blockquote key={i}>
                {b.lines.map((line, j) => (
                  <span key={j}>
                    {j > 0 && <br />}
                    {renderInline(line, `q${i}-${j}`)}
                  </span>
                ))}
              </blockquote>
            );
          case "code":
            return (
              <pre key={i}>
                <code>{b.text}</code>
              </pre>
            );
          case "hr":
            return <hr key={i} />;
        }
      })}
    </div>
  );
}
