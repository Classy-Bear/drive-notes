import React from 'react';
import { ArrowUpRight, Hash, Link2, ListTree, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { normalizeLinkKey } from '@/lib/markdown';
import type { BacklinkMatch, HeadingItem, NoteItem } from '@/types';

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
  onJumpToHeading: (slug: string) => void;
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
  onJumpToHeading,
}) => {
  return (
    <aside
      aria-label="Note context inspector"
      className={cn(
        'hidden lg:flex h-full flex-col border-l border-border bg-sidebar transition-[width,min-width,opacity] duration-200 ease-out overflow-hidden',
        open
          ? 'w-[272px] min-w-[272px] opacity-100'
          : 'w-0 min-w-0 border-l-0 opacity-0 pointer-events-none'
      )}
    >
      {!currentNote ? (
        <div className="p-4 text-xs text-muted-foreground">
          Select a note to inspect backlinks, tags, and headings.
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
          {unindexedDriveCount > 0 && (
            <div className="rounded-lg border border-primary/25 bg-primary/8 p-2.5 space-y-2">
              <div className="flex items-start gap-2 text-[11.5px] text-foreground/85 leading-snug">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{unindexedDriveCount} Drive notes haven’t been indexed for backlinks yet.</span>
              </div>
              <Button
                variant="soft"
                size="sm"
                className="w-full h-7 text-[11.5px]"
                onClick={onIndexAllNotes}
                disabled={isIndexing}
              >
                {isIndexing ? 'Scanning vault…' : 'Scan All for Backlinks'}
              </Button>
            </div>
          )}

          {/* Linked Mentions (Backlinks) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5" />
                Linked Mentions
              </span>
              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                {backlinks.length}
              </Badge>
            </div>

            {backlinks.length === 0 ? (
              <p className="text-xs text-muted-foreground/80 leading-relaxed">
                No other loaded notes reference{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
                  [[{currentNote.title}]]
                </code>
                .
              </p>
            ) : (
              <div className="space-y-2">
                {backlinks.map((match) => (
                  <button
                    key={match.sourceNote.id}
                    type="button"
                    onClick={() => onSelectNote(match.sourceNote.id)}
                    className="w-full rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:border-primary/60 hover:bg-accent/50 cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-primary">
                        {match.sourceNote.title}
                      </span>
                      {match.sourceNote.folderPath && (
                        <span className="truncate text-[10px] text-muted-foreground">
                          {match.sourceNote.folderPath}
                        </span>
                      )}
                    </div>
                    {match.snippets.slice(0, 2).map((snip, i) => (
                      <div
                        key={i}
                        className="line-clamp-2 text-[11.5px] text-muted-foreground leading-snug"
                      >
                        {snip}
                      </div>
                    ))}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Outgoing Links */}
          <section className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <ArrowUpRight className="h-3.5 w-3.5" />
                Outgoing Links
              </span>
              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                {outgoingLinks.length}
              </Badge>
            </div>

            {outgoingLinks.length === 0 ? (
              <p className="text-xs text-muted-foreground/80">
                Type <code className="rounded bg-muted px-1 py-0.5 text-[11px]">[[</code> to link notes.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {outgoingLinks.map((target) => {
                  const exists = existingNoteKeys.has(normalizeLinkKey(target));
                  return (
                    <button
                      key={target}
                      type="button"
                      onClick={() => onFollowWikiLink(target)}
                      title={exists ? `Open "${target}"` : `Create "${target}"`}
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-xs transition-colors cursor-pointer',
                        exists
                          ? 'border-border bg-card text-primary hover:border-primary/60 hover:bg-primary/10'
                          : 'border-dashed border-muted-foreground/45 bg-transparent text-muted-foreground hover:border-primary hover:text-primary'
                      )}
                    >
                      {target}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tags */}
          <section className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Hash className="h-3.5 w-3.5" />
                Tags
              </span>
              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                {tags.length}
              </Badge>
            </div>

            {tags.length === 0 ? (
              <p className="text-xs text-muted-foreground/80">
                Add <code className="rounded bg-muted px-1 py-0.5 text-[11px]">#tags</code> anywhere.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag(tag)}
                    className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/20 cursor-pointer"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Clickable Outline */}
          <section className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <ListTree className="h-3.5 w-3.5" />
                Outline
              </span>
              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                {headings.length}
              </Badge>
            </div>

            {headings.length === 0 ? (
              <p className="text-xs text-muted-foreground/80">
                Add headings with <code className="rounded bg-muted px-1 py-0.5 text-[11px]">##</code>.
              </p>
            ) : (
              <div className="space-y-0.5">
                {headings.map((h, i) => (
                  <button
                    key={`${h.slug}-${i}`}
                    type="button"
                    onClick={() => onJumpToHeading(h.slug)}
                    style={{ paddingLeft: `${8 + (h.level - 1) * 11}px` }}
                    className="block w-full truncate rounded-md py-1 pr-2 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                  >
                    {h.text}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
