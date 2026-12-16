import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { BacklinkMatch, HeadingItem, NoteItem } from '../types';

const WIKILINK_RE = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;
const IMAGE_EMBED_RE = /!\[\[([^\]]+\.(?:png|jpe?g|gif|webp|svg|avif))\]\]/gi;
const ASSET_MD_RE = /!\[[^\]]*\]\(((?:\.\/)?assets\/[^)\s]+)\)/gi;
const TAG_RE = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_/-]*)/g;

export function stripMdExtension(name: string): string {
  return name.replace(/\.md$/i, '');
}

export function ensureMdExtension(title: string): string {
  const clean = title.trim().replace(/[\\/:"*?<>|]/g, '-');
  return clean.toLowerCase().endsWith('.md') ? clean : `${clean}.md`;
}

export function normalizeLinkKey(text: string): string {
  return stripMdExtension(text).trim().toLowerCase();
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

export function extractAssetPaths(content: string): string[] {
  const paths = new Set<string>();
  const withoutCode = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');

  let match: RegExpExecArray | null;
  const mdRe = new RegExp(ASSET_MD_RE.source, 'gi');
  while ((match = mdRe.exec(withoutCode)) !== null) {
    paths.add(match[1].replace(/^\.\//, ''));
  }

  const embedRe = new RegExp(IMAGE_EMBED_RE.source, 'gi');
  while ((match = embedRe.exec(withoutCode)) !== null) {
    const raw = match[1].trim();
    paths.add(raw.startsWith('assets/') ? raw : `assets/${raw}`);
  }

  return Array.from(paths);
}

export function extractWikiLinks(content: string): string[] {
  const links = new Set<string>();
  const withoutCode = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(IMAGE_EMBED_RE, '');
  let match: RegExpExecArray | null;
  const re = new RegExp(WIKILINK_RE.source, 'g');
  while ((match = re.exec(withoutCode)) !== null) {
    const target = match[1].trim();
    if (target) links.add(target);
  }
  return Array.from(links);
}

export function extractTags(content: string): string[] {
  const tags = new Set<string>();
  const withoutCode = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');
  let match: RegExpExecArray | null;
  const re = new RegExp(TAG_RE.source, 'g');
  while ((match = re.exec(withoutCode)) !== null) {
    tags.add(match[1]);
  }
  return Array.from(tags);
}

export function extractHeadings(content: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const lines = content.split('\n');
  let inCode = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const m = /^(#{1,6})\s+(.+)$/.exec(line);
    if (m) {
      const text = m[2].replace(/\s+#*$/, '').trim();
      headings.push({ level: m[1].length, text, slug: slugifyHeading(text) });
    }
  }
  return headings;
}

export function findBacklinks(
  currentNote: NoteItem,
  allNotes: NoteItem[],
  contentMap: Record<string, string>
): BacklinkMatch[] {
  const currentKey = normalizeLinkKey(currentNote.title);
  const currentFullPathKey = currentNote.folderPath
    ? normalizeLinkKey(`${currentNote.folderPath}/${currentNote.title}`)
    : currentKey;

  const matches: BacklinkMatch[] = [];
  for (const note of allNotes) {
    if (note.id === currentNote.id) continue;
    const text = contentMap[note.id] ?? note.content ?? '';
    if (!text) continue;

    const lines = text.split('\n');
    const snippets: string[] = [];

    for (const line of lines) {
      const re = new RegExp(WIKILINK_RE.source, 'g');
      let m: RegExpExecArray | null;
      let lineMatched = false;
      while ((m = re.exec(line)) !== null) {
        const key = normalizeLinkKey(m[1]);
        if (key === currentKey || key === currentFullPathKey) {
          lineMatched = true;
          break;
        }
      }
      if (lineMatched) {
        snippets.push(line.trim());
      }
    }

    if (snippets.length > 0) {
      matches.push({ sourceNote: note, snippets });
    }
  }
  return matches;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDailyNoteTemplate(dateStr: string): string {
  return `# ${dateStr}\n\n> [!NOTE] Daily Journal\n> Capture quick tasks, ideas, and \`[[links]]\` — press **Ctrl+S** whenever you want to save to Google Drive.\n\n## Focus\n- [ ] \n\n## Notes\n- \n\n## Links\n- [[Welcome]]\n`;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderMarkdownToHtml(
  markdown: string,
  existingNoteKeys: Set<string>,
  assetUrlMap: Record<string, string> = {}
): string {
  const codePlaceholders: string[] = [];
  let processed = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(match);
    return `@@CODE_BLOCK_${idx}@@`;
  });

  // Transform Obsidian image embeds ![[filename.png]] into standard Markdown image links
  processed = processed.replace(IMAGE_EMBED_RE, (_full, rawTarget: string) => {
    const clean = rawTarget.trim();
    const assetPath = clean.startsWith('assets/') ? clean : `assets/${clean}`;
    return `![${clean}](${assetPath})`;
  });

  // Transform [[Target]] or [[Target|Alias]] into clickable wiki-link anchors
  processed = processed.replace(WIKILINK_RE, (_full, target: string, _heading?: string, alias?: string) => {
    const cleanTarget = target.trim();
    const label = (alias ?? cleanTarget).trim();
    const exists = existingNoteKeys.has(normalizeLinkKey(cleanTarget));
    const cls = exists ? 'wikilink' : 'wikilink wikilink-missing';
    return `<a href="#wikilink" class="${cls}" data-wikilink="${escapeAttr(cleanTarget)}">${escapeAttr(label)}</a>`;
  });

  // Transform #tags into clickable pills (avoiding headings at start of line)
  processed = processed.replace(/(^|[\s(])#([a-zA-Z][a-zA-Z0-9_/-]*)/g, (_full, prefix: string, tag: string) => {
    return `${prefix}<span class="md-tag" data-tag="${escapeAttr(tag)}">#${escapeAttr(tag)}</span>`;
  });

  // Transform Logseq-style list TODO / DOING / DONE markers into clickable badges
  let logseqTodoIdx = 0;
  processed = processed.replace(
    /^(\s*[-*+]\s+)(TODO|DOING|DONE)(\s+)/gm,
    (_full, prefix: string, status: string, space: string) => {
      const idx = logseqTodoIdx++;
      const lower = status.toLowerCase();
      return `${prefix}<button type="button" class="md-todo-badge md-todo-${lower}" data-todo-idx="${idx}" title="Click to toggle TODO / DONE">${status}</button>${space}`;
    }
  );

  // Restore code blocks
  processed = processed.replace(/@@CODE_BLOCK_(\d+)@@/g, (_full, idxStr: string) => {
    return codePlaceholders[Number(idxStr)] ?? '';
  });

  const rawHtml = marked.parse(processed, {
    gfm: true,
    breaks: true,
  }) as string;

  // Add slug IDs to headings so Outline clicks scroll smoothly to the target section
  const withHeadingIds = rawHtml.replace(
    /<(h[1-6])>([\s\S]*?)<\/\1>/gi,
    (_full, tag: string, inner: string) => {
      const plain = inner.replace(/<[^>]+>/g, '').trim();
      const slug = slugifyHeading(plain);
      return `<${tag} id="heading-${escapeAttr(slug)}">${inner}</${tag}>`;
    }
  );

  // Transform Obsidian-style Callout blockquotes: > [!NOTE] Optional title
  const withCallouts = withHeadingIds.replace(
    /<blockquote>\s*<p>\[!(NOTE|TIP|INFO|WARNING|IMPORTANT|CAUTION)\]([^\n<]*)(?:<br\s*\/?>\s*)?([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (_full, rawKind: string, customTitle: string, firstBody: string, rest: string) => {
      const kind = rawKind.toLowerCase();
      const title = customTitle.trim() || rawKind.toUpperCase();
      return `<div class="callout callout-${kind}"><div class="callout-title">${escapeAttr(title)}</div><p>${firstBody}</p>${rest}</div>`;
    }
  );

  // Enable task-list checkboxes (marked v15 emits attributes in any order)
  let checkboxIndex = 0;
  const interactiveHtml = withCallouts.replace(/<input\b([^>]*)>/gi, (full, attrs: string) => {
    if (!/type=["']checkbox["']/i.test(attrs)) return full;
    const idx = checkboxIndex++;
    const isChecked = /\bchecked\b/i.test(attrs);
    return `<input type="checkbox"${isChecked ? ' checked=""' : ''} data-checkbox-idx="${idx}" class="md-checkbox">`;
  });

  // Resolve private vault image assets (assets/...) via authenticated blob/data URLs
  const withResolvedImages = interactiveHtml.replace(/<img\b([^>]*)>/gi, (full, attrs: string) => {
    const srcMatch = /\bsrc=["']([^"']+)["']/i.exec(attrs);
    if (!srcMatch) return full;
    const rawSrc = srcMatch[1];
    if (!/^(?:\.\/)?assets\//i.test(rawSrc)) return full;

    const normalized = rawSrc.replace(/^\.\//, '');
    const resolved = assetUrlMap[normalized];
    const altMatch = /\balt=["']([^"']*)["']/i.exec(attrs);
    const alt = altMatch ? altMatch[1] : normalized;

    if (!resolved) {
      return `<span class="md-image-loading">Loading image: ${escapeAttr(alt)}…</span>`;
    }
    return `<img src="${escapeAttr(resolved)}" alt="${escapeAttr(alt)}" class="md-image" loading="lazy">`;
  });

  // Open external web links in a new tab so clicking them never navigates away from DriveNotes
  const withSafeExternalLinks = withResolvedImages.replace(
    /<a\b([^>]*href=["']https?:\/\/[^"']+["'][^>]*)>/gi,
    (_full, attrs: string) => {
      if (/\btarget=/i.test(attrs)) return `<a${attrs}>`;
      return `<a${attrs} target="_blank" rel="noopener noreferrer">`;
    }
  );

  return DOMPurify.sanitize(withSafeExternalLinks, {
    ADD_ATTR: ['data-wikilink', 'data-tag', 'data-checkbox-idx', 'data-todo-idx', 'target', 'rel', 'id', 'loading'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|blob):|data:image\/|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
}

export function toggleCheckboxAtIndex(markdown: string, targetIndex: number): string {
  const lines = markdown.split('\n');
  let inCode = false;
  let idx = 0;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;

    const match = /^(\s*[-*+]\s+\[)([ xX])(\])(.*)$/.exec(lines[i]);
    if (match) {
      if (idx === targetIndex) {
        const next = match[2].toLowerCase() === 'x' ? ' ' : 'x';
        lines[i] = `${match[1]}${next}${match[3]}${match[4]}`;
        break;
      }
      idx++;
    }
  }

  return lines.join('\n');
}

export function toggleLogseqTodoAtIndex(markdown: string, targetIndex: number): string {
  const lines = markdown.split('\n');
  let inCode = false;
  let idx = 0;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;

    const match = /^(\s*[-*+]\s+)(TODO|DOING|DONE)(\s+.*)$/.exec(lines[i]);
    if (match) {
      if (idx === targetIndex) {
        const next = match[2] === 'DONE' ? 'TODO' : 'DONE';
        lines[i] = `${match[1]}${next}${match[3]}`;
        break;
      }
      idx++;
    }
  }

  return lines.join('\n');
}

/**
 * Obsidian / Logseq Ctrl+Enter shortcut:
 * - `- [ ] foo` -> `- [x] foo`
 * - `- [x] foo` -> `- [ ] foo`
 * - `- TODO foo` -> `- DONE foo`
 * - `- DONE foo` -> `- TODO foo`
 * - `- foo` -> `- [ ] foo`
 * - `foo` -> `- [ ] foo`
 */
export function toggleTodoOnLine(
  markdown: string,
  cursorPos: number
): { nextText: string; nextCursor: number } {
  const lineStart = markdown.lastIndexOf('\n', cursorPos - 1) + 1;
  const lineEndIdx = markdown.indexOf('\n', cursorPos);
  const lineEnd = lineEndIdx === -1 ? markdown.length : lineEndIdx;
  const line = markdown.slice(lineStart, lineEnd);

  let nextLine = line;
  let delta = 0;

  const checkMatch = /^(\s*[-*+]\s+\[)([ xX])(\])(.*)$/.exec(line);
  const todoMatch = /^(\s*[-*+]\s+)(TODO|DOING|DONE)(\s+.*)$/.exec(line);
  const bulletMatch = /^(\s*[-*+]\s+)(.*)$/.exec(line);

  if (checkMatch) {
    const next = checkMatch[2].toLowerCase() === 'x' ? ' ' : 'x';
    nextLine = `${checkMatch[1]}${next}${checkMatch[3]}${checkMatch[4]}`;
  } else if (todoMatch) {
    const next = todoMatch[2] === 'DONE' ? 'TODO' : 'DONE';
    nextLine = `${todoMatch[1]}${next}${todoMatch[3]}`;
    delta = next.length - todoMatch[2].length;
  } else if (bulletMatch) {
    nextLine = `${bulletMatch[1]}[ ] ${bulletMatch[2]}`;
    delta = 4;
  } else {
    const indentMatch = /^(\s*)(.*)$/.exec(line)!;
    nextLine = `${indentMatch[1]}- [ ] ${indentMatch[2]}`;
    delta = 6;
  }

  const nextText = markdown.slice(0, lineStart) + nextLine + markdown.slice(lineEnd);
  return { nextText, nextCursor: Math.max(lineStart, cursorPos + delta) };
}

/**
 * Logseq / Obsidian Alt+ArrowUp / Alt+ArrowDown line movement.
 */
export function moveLineVertical(
  markdown: string,
  cursorPos: number,
  direction: 'up' | 'down'
): { nextText: string; nextCursor: number } | null {
  const lines = markdown.split('\n');
  let charAcc = 0;
  let lineIdx = 0;
  let colOffset = 0;

  for (let i = 0; i < lines.length; i++) {
    const len = lines[i].length;
    if (cursorPos <= charAcc + len) {
      lineIdx = i;
      colOffset = cursorPos - charAcc;
      break;
    }
    charAcc += len + 1;
  }

  const targetIdx = direction === 'up' ? lineIdx - 1 : lineIdx + 1;
  if (targetIdx < 0 || targetIdx >= lines.length) return null;

  const swapped = [...lines];
  [swapped[lineIdx], swapped[targetIdx]] = [swapped[targetIdx], swapped[lineIdx]];

  let newStart = 0;
  for (let i = 0; i < targetIdx; i++) {
    newStart += swapped[i].length + 1;
  }

  return {
    nextText: swapped.join('\n'),
    nextCursor: newStart + Math.min(colOffset, swapped[targetIdx].length),
  };
}
