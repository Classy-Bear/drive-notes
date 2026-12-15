import React, { useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Download,
  Heading2,
  Italic,
  Link2,
  List,
} from 'lucide-react';
import type { EditorViewMode, NoteItem } from '../types';
import {
  renderMarkdownToHtml,
  toggleCheckboxAtIndex,
  toggleLogseqTodoAtIndex,
} from '../lib/markdown';

interface MarkdownEditorProps {
  note: NoteItem;
  content: string;
  viewMode: EditorViewMode;
  allNotes: NoteItem[];
  existingNoteKeys: Set<string>;
  onChange: (nextContent: string) => void;
  onFollowWikiLink: (targetTitle: string) => void;
  onSelectTag: (tag: string) => void;
  onDownloadMarkdown: () => void;
}

interface WikiSuggestState {
  startOffset: number;
  query: string;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  note,
  content,
  viewMode,
  allNotes,
  existingNoteKeys,
  onChange,
  onFollowWikiLink,
  onSelectTag,
  onDownloadMarkdown,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [wikiSuggest, setWikiSuggest] = useState<WikiSuggestState | null>(null);
  const [suggestIndex, setSuggestIndex] = useState(0);

  const previewHtml = useMemo(
    () => (viewMode === 'edit' ? '' : renderMarkdownToHtml(content, existingNoteKeys)),
    [content, existingNoteKeys, viewMode]
  );

  const stats = useMemo(() => {
    const trimmed = content.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const lines = content ? content.split('\n').length : 0;
    return { words, lines, chars: content.length };
  }, [content]);

  const suggestions = useMemo(() => {
    if (!wikiSuggest) return [];
    const q = wikiSuggest.query.trim().toLowerCase();
    return allNotes
      .filter((n) => n.id !== note.id)
      .filter((n) => !q || n.title.toLowerCase().includes(q))
      .slice(0, 8);
  }, [wikiSuggest, allNotes, note.id]);

  const detectWikiAutocomplete = (value: string, cursorPos: number) => {
    const before = value.slice(0, cursorPos);
    const openIdx = before.lastIndexOf('[[');
    if (openIdx === -1) {
      setWikiSuggest(null);
      return;
    }
    const between = before.slice(openIdx + 2);
    if (between.includes(']]') || between.includes('\n')) {
      setWikiSuggest(null);
      return;
    }
    setWikiSuggest({ startOffset: openIdx, query: between });
    setSuggestIndex(0);
  };

  const applyWikiSuggestion = (targetTitle: string) => {
    const el = textareaRef.current;
    if (!el || !wikiSuggest) return;
    const cursorPos = el.selectionStart;
    const before = content.slice(0, wikiSuggest.startOffset);
    const after = content.slice(cursorPos);
    const needsClose = !after.startsWith(']]');
    const insertion = `[[${targetTitle}${needsClose ? ']]' : ''}`;
    const next = before + insertion + after;
    onChange(next);
    setWikiSuggest(null);

    const nextCursor = before.length + insertion.length + (needsClose ? 0 : 2);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const wrapSelection = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next = content.slice(0, start) + before + selected + after + content.slice(end);
    onChange(next);
    const selStart = start + before.length;
    const selEnd = selStart + selected.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selStart, selEnd);
    });
  };

  const prefixCurrentLine = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    const next = content.slice(0, lineStart) + prefix + content.slice(lineStart);
    onChange(next);
    const nextPos = start + prefix.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;

    // Wiki-link autocomplete navigation
    if (wikiSuggest && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSuggestIndex((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSuggestIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyWikiSuggestion(suggestions[suggestIndex].title);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setWikiSuggest(null);
        return;
      }
    }

    // Outliner-friendly Tab / Shift+Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      const block = content.slice(lineStart, end);
      const lines = block.split('\n');

      if (e.shiftKey) {
        let removedFirst = 0;
        let removedTotal = 0;
        const updated = lines
          .map((line, idx) => {
            const match = /^( {1,2}|\t)/.exec(line);
            if (match) {
              if (idx === 0) removedFirst = match[1].length;
              removedTotal += match[1].length;
              return line.slice(match[1].length);
            }
            return line;
          })
          .join('\n');
        onChange(content.slice(0, lineStart) + updated + content.slice(end));
        requestAnimationFrame(() => {
          el.setSelectionRange(
            Math.max(lineStart, start - removedFirst),
            Math.max(lineStart, end - removedTotal)
          );
        });
      } else {
        const updated = lines.map((line) => `  ${line}`).join('\n');
        onChange(content.slice(0, lineStart) + updated + content.slice(end));
        requestAnimationFrame(() => {
          el.setSelectionRange(start + 2, end + lines.length * 2);
        });
      }
      return;
    }

    // Auto-continue bullets, checkboxes, and numbered lists on Enter
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (start !== end) return;

      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      const lineBeforeCursor = content.slice(lineStart, start);

      const checkMatch = /^(\s*)([-*+])\s+\[[ xX]\]\s*(.*)$/.exec(lineBeforeCursor);
      if (checkMatch) {
        e.preventDefault();
        const [, indent, bullet, rest] = checkMatch;
        if (!rest.trim()) {
          // Empty checklist item -> exit list
          const next = content.slice(0, lineStart) + content.slice(start);
          onChange(next);
          requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
        } else {
          const insert = `\n${indent}${bullet} [ ] `;
          onChange(content.slice(0, start) + insert + content.slice(start));
          requestAnimationFrame(() =>
            el.setSelectionRange(start + insert.length, start + insert.length)
          );
        }
        return;
      }

      const bulletMatch = /^(\s*)([-*+])\s+(.*)$/.exec(lineBeforeCursor);
      if (bulletMatch) {
        e.preventDefault();
        const [, indent, bullet, rest] = bulletMatch;
        if (!rest.trim()) {
          const next = content.slice(0, lineStart) + content.slice(start);
          onChange(next);
          requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
        } else {
          const insert = `\n${indent}${bullet} `;
          onChange(content.slice(0, start) + insert + content.slice(start));
          requestAnimationFrame(() =>
            el.setSelectionRange(start + insert.length, start + insert.length)
          );
        }
        return;
      }

      const numMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(lineBeforeCursor);
      if (numMatch) {
        e.preventDefault();
        const [, indent, numStr, rest] = numMatch;
        if (!rest.trim()) {
          const next = content.slice(0, lineStart) + content.slice(start);
          onChange(next);
          requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
        } else {
          const insert = `\n${indent}${Number(numStr) + 1}. `;
          onChange(content.slice(0, start) + insert + content.slice(start));
          requestAnimationFrame(() =>
            el.setSelectionRange(start + insert.length, start + insert.length)
          );
        }
      }
    }
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    // Interactive Markdown checklist toggle (- [ ] / - [x])
    const checkboxEl = target.closest('input[data-checkbox-idx]') as HTMLInputElement | null;
    if (checkboxEl) {
      e.preventDefault();
      const idx = Number(checkboxEl.getAttribute('data-checkbox-idx'));
      if (!Number.isNaN(idx)) {
        onChange(toggleCheckboxAtIndex(content, idx));
      }
      return;
    }

    // Interactive Logseq-style TODO / DOING / DONE toggle
    const todoEl = target.closest('[data-todo-idx]') as HTMLElement | null;
    if (todoEl) {
      e.preventDefault();
      const idx = Number(todoEl.getAttribute('data-todo-idx'));
      if (!Number.isNaN(idx)) {
        onChange(toggleLogseqTodoAtIndex(content, idx));
      }
      return;
    }

    // Wiki-link navigation
    const linkEl = target.closest('a[data-wikilink]') as HTMLElement | null;
    if (linkEl) {
      e.preventDefault();
      const linkTarget = linkEl.getAttribute('data-wikilink');
      if (linkTarget) onFollowWikiLink(linkTarget);
      return;
    }

    // Tag filter
    const tagEl = target.closest('[data-tag]') as HTMLElement | null;
    if (tagEl) {
      const tag = tagEl.getAttribute('data-tag');
      if (tag) onSelectTag(tag);
    }
  };

  return (
    <div className="editor-shell">
      {viewMode !== 'preview' && (
        <div className="format-toolbar">
          <div className="format-toolbar-group">
            <button type="button" className="fmt-btn" onClick={() => prefixCurrentLine('## ')} title="Heading">
              <Heading2 size={14} />
            </button>
            <button type="button" className="fmt-btn" onClick={() => wrapSelection('**', '**', 'bold')} title="Bold">
              <Bold size={14} />
            </button>
            <button type="button" className="fmt-btn" onClick={() => wrapSelection('*', '*', 'italic')} title="Italic">
              <Italic size={14} />
            </button>
            <button type="button" className="fmt-btn" onClick={() => prefixCurrentLine('- ')} title="Bullet item">
              <List size={14} />
            </button>
            <button type="button" className="fmt-btn" onClick={() => prefixCurrentLine('- [ ] ')} title="Checklist item">
              <CheckSquare size={14} />
            </button>
            <button type="button" className="fmt-btn" onClick={() => wrapSelection('`', '`', 'code')} title="Inline code">
              <Code size={14} />
            </button>
            <button
              type="button"
              className="fmt-btn"
              onClick={() => wrapSelection('[[', ']]', 'Note Name')}
              title="Insert [[wiki-link]]"
            >
              <Link2 size={14} />
            </button>
          </div>
          <div className="format-toolbar-group">
            <button type="button" className="fmt-btn" onClick={onDownloadMarkdown} title="Download .md file">
              <Download size={14} />
            </button>
          </div>
        </div>
      )}

      <div className={`editor-panes mode-${viewMode}`}>
        {viewMode !== 'preview' && (
          <div className="editor-pane-write">
            <textarea
              ref={textareaRef}
              className="markdown-textarea"
              value={content}
              spellCheck
              placeholder="Start writing in Markdown… Use - for bullets, Tab to indent, [[ to link notes, and Ctrl+S to save."
              onChange={(e) => {
                onChange(e.target.value);
                detectWikiAutocomplete(e.target.value, e.target.selectionStart);
              }}
              onClick={(e) =>
                detectWikiAutocomplete(e.currentTarget.value, e.currentTarget.selectionStart)
              }
              onKeyDown={handleKeyDown}
            />

            {wikiSuggest && suggestions.length > 0 && (
              <div className="wiki-suggest-popover" role="listbox" aria-label="Link to note">
                <div className="wiki-suggest-header">Link to note</div>
                {suggestions.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`wiki-suggest-item ${idx === suggestIndex ? 'active' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyWikiSuggestion(item.title);
                    }}
                  >
                    <span>{item.title}</span>
                    {item.folderPath && <span className="wiki-suggest-path">{item.folderPath}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {viewMode !== 'edit' && (
          <div className="editor-pane-preview" onClick={handlePreviewClick}>
            <article
              className="markdown-preview"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        )}
      </div>

      <footer className="editor-statusbar">
        <span>
          {note.folderPath ? `${note.folderPath}/${note.name}` : note.name}
        </span>
        <div className="editor-statusbar-right">
          <span>{stats.words} words</span>
          <span>{stats.lines} lines</span>
          <span className="hide-mobile">Tab indents · [[ links · Ctrl+S saves</span>
        </div>
      </footer>
    </div>
  );
};
