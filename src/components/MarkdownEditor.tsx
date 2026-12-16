import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Download,
  Heading2,
  ImagePlus,
  Italic,
  Link,
  Link2,
  List,
  ListTodo,
  Loader2,
  MessageSquareQuote,
  Slash,
  Table,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  getTodayIsoDate,
  moveLineVertical,
  renderMarkdownToHtml,
  toggleCheckboxAtIndex,
  toggleLogseqTodoAtIndex,
  toggleTodoOnLine,
} from '@/lib/markdown';
import type { BacklinkMatch, EditorViewMode, NoteItem } from '@/types';

interface MarkdownEditorProps {
  note: NoteItem;
  content: string;
  viewMode: EditorViewMode;
  allNotes: NoteItem[];
  backlinks: BacklinkMatch[];
  existingNoteKeys: Set<string>;
  assetUrlMap: Record<string, string>;
  isUploadingImage: boolean;
  scrollToHeading: { slug: string; nonce: number } | null;
  onChange: (nextContent: string) => void;
  onInlineRename: (newTitle: string) => Promise<void>;
  onUploadImages: (files: File[]) => Promise<Array<{ name: string; assetPath: string }>>;
  onSelectNote: (noteId: string) => void;
  onFollowWikiLink: (targetTitle: string) => void;
  onSelectTag: (tag: string) => void;
  onDownloadMarkdown: () => void;
}

interface WikiSuggestState {
  startOffset: number;
  query: string;
}

interface SlashState {
  startOffset: number;
  query: string;
}

interface SlashCommand {
  id: string;
  label: string;
  hint: string;
  insert: () => string;
}

const SLASH_COMMANDS: SlashCommand[] = [
  { id: 'image', label: 'Upload Image', hint: 'Save to assets/', insert: () => '' },
  { id: 'todo', label: 'Checkbox Todo', hint: '- [ ] task', insert: () => '- [ ] ' },
  { id: 'logseq-todo', label: 'Logseq TODO', hint: '- TODO task', insert: () => '- TODO ' },
  { id: 'h2', label: 'Heading 2', hint: '## Section', insert: () => '## ' },
  { id: 'h3', label: 'Heading 3', hint: '### Subsection', insert: () => '### ' },
  {
    id: 'callout-note',
    label: 'Callout: Note',
    hint: '> [!NOTE]',
    insert: () => '> [!NOTE] Note\n> ',
  },
  {
    id: 'callout-tip',
    label: 'Callout: Tip',
    hint: '> [!TIP]',
    insert: () => '> [!TIP] Tip\n> ',
  },
  {
    id: 'code',
    label: 'Code Block',
    hint: '```lang',
    insert: () => '```\n\n```',
  },
  {
    id: 'table',
    label: 'Table',
    hint: '2x2 Markdown table',
    insert: () => '| Column 1 | Column 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |\n',
  },
  {
    id: 'today',
    label: "Today's Date",
    hint: '[[YYYY-MM-DD]]',
    insert: () => `[[${getTodayIsoDate()}]]`,
  },
  { id: 'divider', label: 'Divider', hint: '---', insert: () => '\n---\n' },
];

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  note,
  content,
  viewMode,
  allNotes,
  backlinks,
  existingNoteKeys,
  assetUrlMap,
  isUploadingImage,
  scrollToHeading,
  onChange,
  onInlineRename,
  onUploadImages,
  onSelectNote,
  onFollowWikiLink,
  onSelectTag,
  onDownloadMarkdown,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [wikiSuggest, setWikiSuggest] = useState<WikiSuggestState | null>(null);
  const [slashState, setSlashState] = useState<SlashState | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const [titleDraft, setTitleDraft] = useState(note.title);
  const [isEditingTitle, setIsEditingTitle] = useState(false);

  useEffect(() => {
    setTitleDraft(note.title);
    setIsEditingTitle(false);
    setWikiSuggest(null);
    setSlashState(null);
  }, [note.id, note.title]);

  // Smooth scroll Preview when user clicks an Outline heading
  useEffect(() => {
    if (!scrollToHeading || !previewRef.current) return;
    const el = previewRef.current.querySelector(`#heading-${CSS.escape(scrollToHeading.slug)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [scrollToHeading]);

  const previewHtml = useMemo(
    () => (viewMode === 'edit' ? '' : renderMarkdownToHtml(content, existingNoteKeys, assetUrlMap)),
    [content, existingNoteKeys, assetUrlMap, viewMode]
  );

  const previewHasLeadingH1 = useMemo(
    () => /^\s*#\s+/.test(content),
    [content]
  );

  const stats = useMemo(() => {
    const trimmed = content.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const lines = content ? content.split('\n').length : 0;
    const readMins = Math.max(1, Math.round(words / 220));
    return { words, lines, readMins };
  }, [content]);

  const wikiSuggestions = useMemo(() => {
    if (!wikiSuggest) return [];
    const q = wikiSuggest.query.trim().toLowerCase();
    return allNotes
      .filter((n) => n.id !== note.id)
      .filter((n) => !q || n.title.toLowerCase().includes(q))
      .slice(0, 8);
  }, [wikiSuggest, allNotes, note.id]);

  const slashSuggestions = useMemo(() => {
    if (!slashState) return [];
    const q = slashState.query.trim().toLowerCase();
    return SLASH_COMMANDS.filter(
      (cmd) =>
        !q ||
        cmd.label.toLowerCase().includes(q) ||
        cmd.id.includes(q) ||
        cmd.hint.toLowerCase().includes(q)
    );
  }, [slashState]);

  const detectPopovers = (value: string, cursorPos: number) => {
    const before = value.slice(0, cursorPos);

    // 1. Check [[wiki-link]] trigger
    const openIdx = before.lastIndexOf('[[');
    if (openIdx !== -1) {
      const between = before.slice(openIdx + 2);
      if (!between.includes(']]') && !between.includes('\n')) {
        setWikiSuggest({ startOffset: openIdx, query: between });
        setSlashState(null);
        setMenuIndex(0);
        return;
      }
    }
    setWikiSuggest(null);

    // 2. Check Logseq-style /slash command trigger (at line start or after whitespace)
    const lineStart = before.lastIndexOf('\n') + 1;
    const lineSlice = before.slice(lineStart);
    const slashMatch = /(?:^|\s)\/([a-zA-Z0-9-]*)$/.exec(lineSlice);
    if (slashMatch) {
      const slashPos = lineStart + lineSlice.lastIndexOf('/');
      setSlashState({ startOffset: slashPos, query: slashMatch[1] });
      setMenuIndex(0);
      return;
    }
    setSlashState(null);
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

  const insertImagesAtCursor = async (files: File[], replaceRange?: { start: number; end: number }) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const el = textareaRef.current;
    const start = replaceRange?.start ?? el?.selectionStart ?? content.length;
    const end = replaceRange?.end ?? el?.selectionEnd ?? content.length;

    const uploaded = await onUploadImages(imageFiles);
    if (uploaded.length === 0) return;

    const mdBlock = uploaded
      .map((item) => `![${item.name}](${item.assetPath})`)
      .join('\n');
    const needsLeadingNewline = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
    const insertion = `${needsLeadingNewline}${mdBlock}\n`;
    const next = content.slice(0, start) + insertion + content.slice(end);
    onChange(next);

    const nextCursor = start + insertion.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const applySlashCommand = (cmd: SlashCommand) => {
    const el = textareaRef.current;
    if (!el || !slashState) return;
    const cursorPos = el.selectionStart;

    if (cmd.id === 'image') {
      // Remove the typed /image token, then open the image file picker
      const next = content.slice(0, slashState.startOffset) + content.slice(cursorPos);
      onChange(next);
      setSlashState(null);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(slashState.startOffset, slashState.startOffset);
        fileInputRef.current?.click();
      });
      return;
    }

    const before = content.slice(0, slashState.startOffset);
    const after = content.slice(cursorPos);
    const insertion = cmd.insert();
    const next = before + insertion + after;
    onChange(next);
    setSlashState(null);

    const nextCursor =
      cmd.id === 'code' ? before.length + 4 : before.length + insertion.length;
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

  const insertMarkdownLink = () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end);
    const trimmed = selected.trim();

    if (/^https?:\/\/\S+$/i.test(trimmed)) {
      const label = 'link text';
      const insertion = `[${label}](${trimmed})`;
      const next = content.slice(0, start) + insertion + content.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + 1, start + 1 + label.length);
      });
      return;
    }

    const label = selected || 'link text';
    const placeholderUrl = 'url';
    const insertion = `[${label}](${placeholderUrl})`;
    const next = content.slice(0, start) + insertion + content.slice(end);
    onChange(next);

    const urlStart = start + label.length + 3;
    const urlEnd = urlStart + placeholderUrl.length;
    requestAnimationFrame(() => {
      el.focus();
      if (selected) {
        // Text was selected -> highlight `url` so user can type or Ctrl+V immediately
        el.setSelectionRange(urlStart, urlEnd);
      } else {
        el.setSelectionRange(start + 1, start + 1 + label.length);
      }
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

  const commitInlineTitle = async () => {
    setIsEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === note.title) {
      setTitleDraft(note.title);
      return;
    }
    await onInlineRename(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;

    // Wiki-link autocomplete navigation
    if (wikiSuggest && wikiSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMenuIndex((i) => (i + 1) % wikiSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMenuIndex((i) => (i - 1 + wikiSuggestions.length) % wikiSuggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyWikiSuggestion(wikiSuggestions[menuIndex].title);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setWikiSuggest(null);
        return;
      }
    }

    // Slash command palette navigation
    if (slashState && slashSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMenuIndex((i) => (i + 1) % slashSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMenuIndex((i) => (i - 1 + slashSuggestions.length) % slashSuggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySlashCommand(slashSuggestions[menuIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashState(null);
        return;
      }
    }

    // Ctrl+K with selected text -> wrap selection in [selected](url) link
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
      if (el.selectionStart !== el.selectionEnd) {
        e.preventDefault();
        insertMarkdownLink();
        return;
      }
    }

    // Ctrl+B bold / Ctrl+I italic
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrapSelection('**', '**', 'bold');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      wrapSelection('*', '*', 'italic');
      return;
    }

    // Ctrl+Enter: Obsidian/Logseq toggle todo on current line
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      const { nextText, nextCursor } = toggleTodoOnLine(content, el.selectionStart);
      onChange(nextText);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      });
      return;
    }

    // Alt+ArrowUp / Alt+ArrowDown: Logseq/Obsidian move line up/down
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const moved = moveLineVertical(
        content,
        el.selectionStart,
        e.key === 'ArrowUp' ? 'up' : 'down'
      );
      if (moved) {
        onChange(moved.nextText);
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(moved.nextCursor, moved.nextCursor);
        });
      }
      return;
    }

    // Outliner Tab / Shift+Tab indentation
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

    // Auto-continue bullets, checklists, Logseq TODOs, and numbered lists on Enter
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
          onChange(content.slice(0, lineStart) + content.slice(start));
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
          onChange(content.slice(0, lineStart) + content.slice(start));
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
          onChange(content.slice(0, lineStart) + content.slice(start));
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

    const checkboxEl = target.closest('input[data-checkbox-idx]') as HTMLInputElement | null;
    if (checkboxEl) {
      e.preventDefault();
      const idx = Number(checkboxEl.getAttribute('data-checkbox-idx'));
      if (!Number.isNaN(idx)) {
        onChange(toggleCheckboxAtIndex(content, idx));
      }
      return;
    }

    const todoEl = target.closest('[data-todo-idx]') as HTMLElement | null;
    if (todoEl) {
      e.preventDefault();
      const idx = Number(todoEl.getAttribute('data-todo-idx'));
      if (!Number.isNaN(idx)) {
        onChange(toggleLogseqTodoAtIndex(content, idx));
      }
      return;
    }

    const linkEl = target.closest('a[data-wikilink]') as HTMLElement | null;
    if (linkEl) {
      e.preventDefault();
      const linkTarget = linkEl.getAttribute('data-wikilink');
      if (linkTarget) onFollowWikiLink(linkTarget);
      return;
    }

    const tagEl = target.closest('[data-tag]') as HTMLElement | null;
    if (tagEl) {
      const tag = tagEl.getAttribute('data-tag');
      if (tag) onSelectTag(tag);
    }
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col h-full bg-background">
      {/* Subtle formatting toolbar when editing */}
      {viewMode !== 'preview' && (
        <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-background/80 px-3 py-1">
          <div className="flex items-center gap-0.5 overflow-x-auto">
            <Button variant="ghost" size="icon-sm" onClick={() => prefixCurrentLine('## ')} title="Heading 2">
              <Heading2 className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => wrapSelection('**', '**', 'bold')} title="Bold (Ctrl+B)">
              <Bold className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => wrapSelection('*', '*', 'italic')} title="Italic (Ctrl+I)">
              <Italic className="h-3.5 w-3.5" />
            </Button>
            <div className="mx-1 h-3.5 w-px bg-border" />
            <Button variant="ghost" size="icon-sm" onClick={() => prefixCurrentLine('- ')} title="Bullet item">
              <List className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => prefixCurrentLine('- [ ] ')} title="Checklist todo (Ctrl+Enter)">
              <CheckSquare className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => prefixCurrentLine('- TODO ')} title="Logseq TODO item">
              <ListTodo className="h-3.5 w-3.5" />
            </Button>
            <div className="mx-1 h-3.5 w-px bg-border" />
            <Button variant="ghost" size="icon-sm" onClick={() => prefixCurrentLine('> [!NOTE] Note\n> ')} title="Obsidian Callout">
              <MessageSquareQuote className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => wrapSelection('`', '`', 'code')} title="Inline code">
              <Code className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => prefixCurrentLine('| Column 1 | Column 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |\n')}
              title="Insert Table"
            >
              <Table className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={insertMarkdownLink}
              title="Insert web link (select text + Ctrl+K)"
            >
              <Link className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => wrapSelection('[[', ']]', 'Note Name')} title="Insert [[wiki-link]]">
              <Link2 className="h-3.5 w-3.5" />
            </Button>
            <div className="mx-1 h-3.5 w-px bg-border" />
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={isUploadingImage}
              onClick={() => fileInputRef.current?.click()}
              title="Upload image (or paste Ctrl+V / drag & drop)"
            >
              {isUploadingImage ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (files.length > 0) void insertImagesAtCursor(files);
            }}
          />

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Slash className="h-3 w-3" /> commands
            </span>
            <Button variant="ghost" size="icon-sm" onClick={onDownloadMarkdown} title="Download .md">
              <Download className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Main Editor + Preview Split Canvas */}
      <div
        className={cn(
          'grid min-h-0 flex-1 overflow-hidden',
          viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        )}
      >
        {viewMode !== 'preview' && (
          <div
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer.types).includes('Files')) {
                e.preventDefault();
                setIsDraggingImage(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDraggingImage(false);
              }
            }}
            onDrop={(e) => {
              const files = Array.from(e.dataTransfer.files).filter((f) =>
                f.type.startsWith('image/')
              );
              setIsDraggingImage(false);
              if (files.length > 0) {
                e.preventDefault();
                void insertImagesAtCursor(files);
              }
            }}
            className={cn(
              'relative flex min-h-0 flex-col bg-background overflow-hidden',
              viewMode === 'split' && 'lg:border-r lg:border-border'
            )}
          >
            {isDraggingImage && (
              <div className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-background/90 backdrop-blur-xs">
                <ImagePlus className="h-7 w-7 text-primary" />
                <span className="text-sm font-semibold text-foreground">
                  Drop image to upload into assets/
                </span>
              </div>
            )}
            {/* Obsidian-style inline renameable note title (centered in full Edit mode) */}
            <div
              className={cn(
                'w-full px-6 pt-5 pb-1 sm:px-8',
                viewMode === 'edit' && 'mx-auto max-w-[800px]'
              )}
            >
              {note.folderPath && (
                <div className="mb-1 text-[11px] font-medium text-muted-foreground/80">
                  {note.folderPath}
                </div>
              )}
              {isEditingTitle ? (
                <input
                  type="text"
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => void commitInlineTitle()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void commitInlineTitle();
                    } else if (e.key === 'Escape') {
                      setTitleDraft(note.title);
                      setIsEditingTitle(false);
                    }
                  }}
                  className="w-full bg-transparent text-2xl font-bold tracking-tight text-foreground outline-none border-b border-primary pb-0.5"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  title="Click to rename note"
                  className="block w-full truncate text-left text-2xl font-bold tracking-tight text-foreground hover:text-primary/90 transition-colors cursor-text"
                >
                  {note.title}
                </button>
              )}
            </div>

            <textarea
              ref={textareaRef}
              value={content}
              spellCheck
              placeholder="Write in Markdown… Type / for commands, [[ to link notes, Tab to indent, Alt+↑/↓ to move lines, Ctrl+Enter to toggle todos."
              onChange={(e) => {
                onChange(e.target.value);
                detectPopovers(e.target.value, e.target.selectionStart);
              }}
              onClick={(e) =>
                detectPopovers(e.currentTarget.value, e.currentTarget.selectionStart)
              }
              onKeyDown={handleKeyDown}
              onPaste={(e) => {
                const items = Array.from(e.clipboardData?.items ?? []);
                const imageFiles = items
                  .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                  .map((item) => item.getAsFile())
                  .filter((f): f is File => f !== null);
                if (imageFiles.length > 0) {
                  e.preventDefault();
                  void insertImagesAtCursor(imageFiles);
                  return;
                }

                // Obsidian/Slack UX: pasting a URL onto selected text turns it into [selected](url)
                const el = e.currentTarget;
                if (el.selectionStart !== el.selectionEnd) {
                  const pastedText = (e.clipboardData?.getData('text/plain') ?? '').trim();
                  if (/^https?:\/\/\S+$/i.test(pastedText)) {
                    e.preventDefault();
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const selected = content.slice(start, end);
                    const insertion = `[${selected}](${pastedText})`;
                    const next = content.slice(0, start) + insertion + content.slice(end);
                    onChange(next);
                    const cursor = start + insertion.length;
                    requestAnimationFrame(() => {
                      el.focus();
                      el.setSelectionRange(cursor, cursor);
                    });
                  }
                }
              }}
              className={cn(
                'flex-1 w-full resize-none border-0 bg-transparent px-6 pt-2 pb-16 sm:px-8 font-mono text-[13.5px] leading-[1.78] text-foreground outline-none placeholder:text-muted-foreground/60',
                viewMode === 'edit' && 'mx-auto max-w-[800px]'
              )}
            />

            {/* [[ Wiki-Link Autocomplete Popover */}
            {wikiSuggest && wikiSuggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Link to note"
                className="absolute bottom-4 left-6 z-20 w-[min(320px,calc(100%-3rem))] overflow-hidden rounded-xl border border-border bg-popover shadow-2xl animate-fade-in"
              >
                <div className="border-b border-border px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Link to note
                </div>
                <div className="max-h-56 overflow-y-auto p-1">
                  {wikiSuggestions.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyWikiSuggestion(item.title);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                        idx === menuIndex
                          ? 'bg-primary/15 text-primary font-medium'
                          : 'text-foreground hover:bg-accent'
                      )}
                    >
                      <span className="truncate">{item.title}</span>
                      {item.folderPath && (
                        <span className="shrink-0 text-[10.5px] text-muted-foreground">
                          {item.folderPath}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* / Slash Command Popover */}
            {slashState && slashSuggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Slash commands"
                className="absolute bottom-4 left-6 z-20 w-[min(300px,calc(100%-3rem))] overflow-hidden rounded-xl border border-border bg-popover shadow-2xl animate-fade-in"
              >
                <div className="border-b border-border px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Insert block
                </div>
                <div className="max-h-60 overflow-y-auto p-1">
                  {slashSuggestions.map((cmd, idx) => (
                    <button
                      key={cmd.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applySlashCommand(cmd);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                        idx === menuIndex
                          ? 'bg-primary/15 text-primary font-medium'
                          : 'text-foreground hover:bg-accent'
                      )}
                    >
                      <span>{cmd.label}</span>
                      <span className="font-mono text-[10.5px] text-muted-foreground">
                        {cmd.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {viewMode !== 'edit' && (
          <div
            ref={previewRef}
            onClick={handlePreviewClick}
            className={cn(
              'overflow-y-auto bg-background px-6 py-6 sm:px-10',
              viewMode === 'split' && 'hidden lg:block'
            )}
          >
            <div className="mx-auto max-w-[740px]">
              {viewMode === 'preview' && !previewHasLeadingH1 && (
                <div className="mb-4">
                  {note.folderPath && (
                    <div className="mb-1 text-[11px] font-medium text-muted-foreground/80">
                      {note.folderPath}
                    </div>
                  )}
                  <div className="text-3xl font-bold tracking-tight text-foreground">
                    {note.title}
                  </div>
                </div>
              )}
              <article
                className="obsidian-prose"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />

              {/* Logseq-style inline Linked References footer */}
              {backlinks.length > 0 && (
                <section className="mt-10 border-t border-border pt-5">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Link2 className="h-3.5 w-3.5 text-primary" />
                    <span>{backlinks.length} Linked {backlinks.length === 1 ? 'Reference' : 'References'}</span>
                  </div>
                  <div className="space-y-2.5">
                    {backlinks.map((match) => (
                      <button
                        key={match.sourceNote.id}
                        type="button"
                        onClick={() => onSelectNote(match.sourceNote.id)}
                        className="block w-full rounded-lg border border-border bg-card/70 px-3.5 py-2.5 text-left transition-colors hover:border-primary/60 hover:bg-card cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
                          <span>{match.sourceNote.title}</span>
                          {match.sourceNote.folderPath && (
                            <span className="text-[11px] font-normal text-muted-foreground">
                              {match.sourceNote.folderPath}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 space-y-0.5">
                          {match.snippets.slice(0, 2).map((snip, idx) => (
                            <p key={idx} className="truncate text-xs text-muted-foreground">
                              {snip}
                            </p>
                          ))}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Obsidian-style subtle status bar */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border bg-sidebar px-3.5 text-[11px] text-muted-foreground select-none">
        <span className="truncate">
          {note.folderPath ? `${note.folderPath}/${note.name}` : note.name}
        </span>
        <div className="flex items-center gap-3.5 shrink-0">
          <span>{stats.words} words</span>
          <span className="hidden sm:inline">{stats.lines} lines</span>
          <span className="hidden md:inline">{stats.readMins} min read</span>
          <span className="hidden xl:inline text-muted-foreground/75">
            Ctrl+Enter todo · Alt+↑/↓ move · Ctrl+E mode · Ctrl+S save
          </span>
        </div>
      </footer>
    </div>
  );
};
