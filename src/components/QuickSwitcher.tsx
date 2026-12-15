import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Cloud,
  FilePlus,
  FileText,
  Moon,
  Network,
  PanelLeft,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/lib/utils';
import type { NoteItem } from '@/types';

interface QuickSwitcherProps {
  open: boolean;
  initialQuery?: string;
  notes: NoteItem[];
  contentMap: Record<string, string>;
  onClose: () => void;
  onSelectNote: (noteId: string) => void;
  onCreateNoteByTitle: (title: string) => void;
  onRunCommand: (commandId: string) => void;
}

interface CommandItem {
  id: string;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
}

const COMMANDS: CommandItem[] = [
  { id: 'today', label: "Open Today's Journal", shortcut: 'Alt+D', icon: <Calendar className="h-3.5 w-3.5 text-primary" /> },
  { id: 'graph', label: 'Open Knowledge Graph', shortcut: 'Ctrl+G', icon: <Network className="h-3.5 w-3.5 text-primary" /> },
  { id: 'save', label: 'Save Active Note', shortcut: 'Ctrl+S', icon: <Save className="h-3.5 w-3.5 text-primary" /> },
  { id: 'sidebar', label: 'Toggle Sidebar Explorer', shortcut: 'Ctrl+\\', icon: <PanelLeft className="h-3.5 w-3.5 text-muted-foreground" /> },
  { id: 'theme', label: 'Toggle Dark / Light Theme', icon: <Moon className="h-3.5 w-3.5 text-muted-foreground" /> },
  { id: 'settings', label: 'Vault & Google Drive Settings', icon: <Cloud className="h-3.5 w-3.5 text-muted-foreground" /> },
];

type PaletteRow =
  | { kind: 'note'; note: NoteItem; snippet?: string }
  | { kind: 'create'; title: string }
  | { kind: 'command'; command: CommandItem };

export const QuickSwitcher: React.FC<QuickSwitcherProps> = ({
  open,
  initialQuery = '',
  notes,
  contentMap,
  onClose,
  onSelectNote,
  onCreateNoteByTitle,
  onRunCommand,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 15);
    }
  }, [open, initialQuery]);

  const rows = useMemo<PaletteRow[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteRow[] = [];

    if (!q) {
      const recent = [...notes]
        .sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))
        .slice(0, 7);
      for (const note of recent) list.push({ kind: 'note', note });
      for (const command of COMMANDS) list.push({ kind: 'command', command });
      return list;
    }

    const noteMatches = notes
      .map((note) => {
        const titleLower = note.title.toLowerCase();
        const pathLower = note.folderPath.toLowerCase();
        const content = contentMap[note.id] ?? note.content ?? '';
        const contentLower = content.toLowerCase();

        let score = 0;
        let snippet: string | undefined;

        if (titleLower === q) score += 100;
        else if (titleLower.startsWith(q)) score += 60;
        else if (titleLower.includes(q)) score += 40;
        if (pathLower.includes(q)) score += 15;

        const matchIdx = contentLower.indexOf(q);
        if (matchIdx !== -1) {
          score += 12;
          const lineStart = content.lastIndexOf('\n', matchIdx) + 1;
          const lineEndIdx = content.indexOf('\n', matchIdx);
          snippet = content
            .slice(lineStart, lineEndIdx === -1 ? content.length : lineEndIdx)
            .trim();
        }

        return { note, score, snippet };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    for (const m of noteMatches) {
      list.push({ kind: 'note', note: m.note, snippet: m.snippet });
    }

    const cmdMatches = COMMANDS.filter((c) => c.label.toLowerCase().includes(q));
    for (const command of cmdMatches) {
      list.push({ kind: 'command', command });
    }

    const trimmed = query.trim();
    const exactExists = noteMatches.some((m) => m.note.title.toLowerCase() === q);
    if (trimmed && !trimmed.startsWith('#') && !exactExists) {
      list.push({ kind: 'create', title: trimmed });
    }

    return list;
  }, [notes, contentMap, query]);

  const executeRow = (row: PaletteRow) => {
    if (row.kind === 'note') onSelectNote(row.note.id);
    else if (row.kind === 'create') onCreateNoteByTitle(row.title);
    else onRunCommand(row.command.id);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (rows.length > 0 ? (prev + 1) % rows.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (rows.length > 0 ? (prev - 1 + rows.length) % rows.length : 0));
    } else if (e.key === 'Enter' && rows[selectedIndex]) {
      e.preventDefault();
      executeRow(rows[selectedIndex]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        hideClose
        className="top-[18%] translate-y-0 w-[min(560px,calc(100vw-2rem))] p-0 overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        <DialogTitle className="sr-only">Command Palette &amp; Quick Switcher</DialogTitle>
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Jump to note, search #tag, or run a command…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Kbd>ESC</Kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-1.5 space-y-0.5">
          {rows.map((row, idx) => {
            const isSelected = idx === selectedIndex;
            const prevKind = idx > 0 ? rows[idx - 1].kind : null;
            const showCommandDivider = row.kind === 'command' && prevKind !== 'command';

            return (
              <React.Fragment key={row.kind === 'note' ? row.note.id : row.kind === 'command' ? row.command.id : 'create'}>
                {showCommandDivider && (
                  <div className="flex items-center gap-1.5 px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Sparkles className="h-3 w-3" />
                    Commands
                  </div>
                )}

                <button
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => executeRow(row)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer',
                    isSelected ? 'bg-primary/14 text-foreground' : 'text-foreground/85 hover:bg-accent'
                  )}
                >
                  {row.kind === 'note' && (
                    <>
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-medium">{row.note.title}</span>
                          {row.note.folderPath && (
                            <span className="truncate text-[11px] text-muted-foreground">
                              {row.note.folderPath}
                            </span>
                          )}
                        </div>
                        {row.snippet && (
                          <div className="truncate text-[11.5px] text-muted-foreground">
                            {row.snippet}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {row.kind === 'command' && (
                    <>
                      {row.command.icon}
                      <span className="flex-1 text-[13px]">{row.command.label}</span>
                      {row.command.shortcut && <Kbd>{row.command.shortcut}</Kbd>}
                    </>
                  )}

                  {row.kind === 'create' && (
                    <>
                      <FilePlus className="h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-primary">
                          Create “{row.title}”
                        </div>
                        <div className="text-[11px] text-muted-foreground">New Markdown note</div>
                      </div>
                    </>
                  )}
                </button>
              </React.Fragment>
            );
          })}

          {rows.length === 0 && (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No matching notes or commands.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
