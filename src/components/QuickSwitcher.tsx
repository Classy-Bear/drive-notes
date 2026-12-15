import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus, FileText, Search } from 'lucide-react';
import type { NoteItem } from '../types';

interface QuickSwitcherProps {
  open: boolean;
  initialQuery?: string;
  notes: NoteItem[];
  contentMap: Record<string, string>;
  onClose: () => void;
  onSelectNote: (noteId: string) => void;
  onCreateNoteByTitle: (title: string) => void;
}

export const QuickSwitcher: React.FC<QuickSwitcherProps> = ({
  open,
  initialQuery = '',
  notes,
  contentMap,
  onClose,
  onSelectNote,
  onCreateNoteByTitle,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open, initialQuery]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [...notes]
        .sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))
        .slice(0, 12);
    }

    return notes
      .map((note) => {
        const titleLower = note.title.toLowerCase();
        const pathLower = note.folderPath.toLowerCase();
        const contentLower = (contentMap[note.id] ?? note.content ?? '').toLowerCase();

        let score = 0;
        if (titleLower === q) score += 100;
        else if (titleLower.startsWith(q)) score += 60;
        else if (titleLower.includes(q)) score += 40;
        if (pathLower.includes(q)) score += 15;
        if (contentLower.includes(q)) score += 10;

        return { note, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 14)
      .map((item) => item.note);
  }, [notes, contentMap, query]);

  const trimmedQuery = query.trim();
  const hasExactMatch = results.some(
    (n) => n.title.toLowerCase() === trimmedQuery.toLowerCase()
  );
  const showCreateOption = trimmedQuery.length > 0 && !trimmedQuery.startsWith('#') && !hasExactMatch;
  const totalOptions = results.length + (showCreateOption ? 1 : 0);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (totalOptions > 0 ? (prev + 1) % totalOptions : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        totalOptions > 0 ? (prev - 1 + totalOptions) % totalOptions : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex < results.length && results[selectedIndex]) {
        onSelectNote(results[selectedIndex].id);
        onClose();
      } else if (showCreateOption) {
        onCreateNoteByTitle(trimmedQuery);
        onClose();
      }
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="quick-switcher" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="quick-switcher-input-wrap">
          <Search size={16} className="text-muted" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Jump to note, search #tag, or type a new title…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
          />
          <span className="kbd-pill">ESC</span>
        </div>

        <div className="quick-switcher-list">
          {results.map((note, idx) => (
            <button
              key={note.id}
              type="button"
              className={`quick-switcher-item ${idx === selectedIndex ? 'selected' : ''}`}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => {
                onSelectNote(note.id);
                onClose();
              }}
            >
              <FileText size={15} className="text-muted" />
              <div className="quick-switcher-meta">
                <span className="quick-switcher-title">{note.title}</span>
                {note.folderPath && (
                  <span className="quick-switcher-path">{note.folderPath}</span>
                )}
              </div>
            </button>
          ))}

          {showCreateOption && (
            <button
              type="button"
              className={`quick-switcher-item create-item ${selectedIndex === results.length ? 'selected' : ''}`}
              onMouseEnter={() => setSelectedIndex(results.length)}
              onClick={() => {
                onCreateNoteByTitle(trimmedQuery);
                onClose();
              }}
            >
              <FilePlus size={15} className="text-accent" />
              <div className="quick-switcher-meta">
                <span className="quick-switcher-title">Create “{trimmedQuery}”</span>
                <span className="quick-switcher-path">New Markdown note</span>
              </div>
            </button>
          )}

          {totalOptions === 0 && (
            <div className="quick-switcher-empty">No matching notes found.</div>
          )}
        </div>
      </div>
    </div>
  );
};
