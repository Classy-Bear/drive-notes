import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { BacklinkMatch, HeadingItem, NoteItem } from '../types';

const WIKILINK_RE = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;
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

export function extractWikiLinks(content: string): string[] {
  const links = new Set<string>();
  const withoutCode = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');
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
      const slug = text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-');
      headings.push({ level: m[1].length, text, slug });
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
  return `# ${dateStr}\n\n## Focus\n- [ ] \n\n## Notes\n- \n\n## Links\n- [[Welcome]]\n`;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderMarkdownToHtml(markdown: string, existingNoteKeys: Set<string>): string {
  // Protect fenced and inline code blocks before transforming [[wiki-links]] and #tags
  const codePlaceholders: string[] = [];
  let processed = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(match);
    return `@@CODE_BLOCK_${idx}@@`;
  });

  // Transform [[Target]] or [[Target|Alias]] into clickable wiki-link anchors
  processed = processed.replace(WIKILINK_RE, (_full, target: string, _heading?: string, alias?: string) => {
    const cleanTarget = target.trim();
    const label = (alias ?? cleanTarget).trim();
    const exists = existingNoteKeys.has(normalizeLinkKey(cleanTarget));
    const cls = exists ? 'wikilink' : 'wikilink wikilink-missing';
    return `<a href="#wikilink" class="${cls}" data-wikilink="${escapeAttr(cleanTarget)}">${escapeAttr(label)}</a>`;
  });

  // Transform #tags into subtle clickable pills (avoiding markdown headings at start of line)
  processed = processed.replace(/(^|[\s(])#([a-zA-Z][a-zA-Z0-9_/-]*)/g, (_full, prefix: string, tag: string) => {
    return `${prefix}<span class="md-tag" data-tag="${escapeAttr(tag)}">#${escapeAttr(tag)}</span>`;
  });

  // Restore code blocks
  processed = processed.replace(/@@CODE_BLOCK_(\d+)@@/g, (_full, idxStr: string) => {
    return codePlaceholders[Number(idxStr)] ?? '';
  });

  const rawHtml = marked.parse(processed, {
    gfm: true,
    breaks: true,
  }) as string;

  // Enable task-list checkboxes so clicking them toggles the markdown source
  let checkboxIndex = 0;
  const interactiveHtml = rawHtml.replace(
    /<input([^>]*?)type="checkbox"([^>]*?)disabled=""([^>]*?)>/gi,
    (_m, a: string, b: string, c: string) => {
      const idx = checkboxIndex++;
      return `<input${a}type="checkbox"${b} data-checkbox-idx="${idx}" class="md-checkbox"${c}>`;
    }
  );

  return DOMPurify.sanitize(interactiveHtml, {
    ADD_ATTR: ['data-wikilink', 'data-tag', 'data-checkbox-idx', 'target'],
  });
}

export function toggleCheckboxAtIndex(markdown: string, targetIndex: number): string {
  let idx = 0;
  return markdown.replace(/^(\s*[-*+]\s+\[)([ xX])(\])/gm, (full, before: string, state: string, after: string) => {
    if (idx++ === targetIndex) {
      const next = state.toLowerCase() === 'x' ? ' ' : 'x';
      return `${before}${next}${after}`;
    }
    return full;
  });
}
