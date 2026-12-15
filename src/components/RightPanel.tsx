import React from 'react';
import { ArrowUpRight, Hash, Link2, List, Sparkles } from 'lucide-react';
import type { BacklinkMatch, HeadingItem, NoteItem } from '../types';
import { normalizeLinkKey } from '../lib/markdown';

interface RightPanelProps {
  open: boolean;
  currentNote: NoteItem | null;
  backlinks: BacklinkMatch[];
  outgoingLinks: string[];
  existingNoteKeys: Set<string>;
  tags: string[];
  headings: HeadingItem[];
  unindexedDriveCount: number;
  isIndexing: boolean;
  onIndexAllNotes: () => void;
  onSelectNote: (noteId: string) => void;
  onFollowWikiLink: (targetTitle: string) => void;
  onSelectTag: (tag: string) => void;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  open,
  currentNote,
  backlinks,
  outgoingLinks,
  existingNoteKeys,
  tags,
  headings,
  unindexedDriveCount,
  isIndexing,
  onIndexAllNotes,
  onSelectNote,
  onFollowWikiLink,
  onSelectTag,
}) => {
  if (!open) return null;

  return (
    <aside className="right-panel" aria-label="Note context">
      {!currentNote ? (
        <div className="right-empty">Select a note to see backlinks, tags, and outline.</div>
      ) : (
        <div className="right-panel-scroll">
          {unindexedDriveCount > 0 && (
            <div className="index-banner">
              <div className="index-banner-text">
                <Sparkles size={13} />
                <span>{unindexedDriveCount} Drive notes not yet scanned for backlinks</span>
              </div>
              <button
                type="button"
                className="btn-tiny"
                onClick={onIndexAllNotes}
                disabled={isIndexing}
              >
                {isIndexing ? 'Scanning…' : 'Scan All'}
              </button>
            </div>
          )}

          <section className="panel-section">
            <div className="panel-section-title">
              <Link2 size={13} />
              <span>Linked Mentions ({backlinks.length})</span>
            </div>
            {backlinks.length === 0 ? (
              <p className="panel-empty">
                No other loaded notes link to <code>[[{currentNote.title}]]</code> yet.
              </p>
            ) : (
              <div className="backlink-list">
                {backlinks.map((match) => (
                  <button
                    key={match.sourceNote.id}
                    type="button"
                    className="backlink-card"
                    onClick={() => onSelectNote(match.sourceNote.id)}
                  >
                    <div className="backlink-title">{match.sourceNote.title}</div>
                    {match.snippets.slice(0, 2).map((snip, i) => (
                      <div key={i} className="backlink-snippet">
                        {snip}
                      </div>
                    ))}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="panel-section">
            <div className="panel-section-title">
              <ArrowUpRight size={13} />
              <span>Outgoing Links ({outgoingLinks.length})</span>
            </div>
            {outgoingLinks.length === 0 ? (
              <p className="panel-empty">Type <code>[[Note]]</code> to connect ideas.</p>
            ) : (
              <div className="chip-list">
                {outgoingLinks.map((target) => {
                  const exists = existingNoteKeys.has(normalizeLinkKey(target));
                  return (
                    <button
                      key={target}
                      type="button"
                      className={`link-chip ${exists ? '' : 'missing'}`}
                      onClick={() => onFollowWikiLink(target)}
                      title={exists ? `Open ${target}` : `Create "${target}"`}
                    >
                      {target}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel-section">
            <div className="panel-section-title">
              <Hash size={13} />
              <span>Tags ({tags.length})</span>
            </div>
            {tags.length === 0 ? (
              <p className="panel-empty">Add <code>#tags</code> anywhere in your note.</p>
            ) : (
              <div className="chip-list">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="tag-chip"
                    onClick={() => onSelectTag(tag)}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="panel-section">
            <div className="panel-section-title">
              <List size={13} />
              <span>Outline ({headings.length})</span>
            </div>
            {headings.length === 0 ? (
              <p className="panel-empty">Add headings with <code>#</code> or <code>##</code>.</p>
            ) : (
              <ul className="outline-list">
                {headings.map((h, i) => (
                  <li
                    key={`${h.slug}-${i}`}
                    style={{ paddingLeft: `${(h.level - 1) * 10}px` }}
                    className="outline-item"
                  >
                    {h.text}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
