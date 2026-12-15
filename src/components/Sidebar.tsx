import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { FolderItem, NoteItem, VaultMode } from '@/types';

interface SidebarProps {
  mode: VaultMode;
  vaultName: string;
  folders: FolderItem[];
  notes: NoteItem[];
  pinnedIds: Set<string>;
  activeNoteId: string | null;
  dirtyNoteIds: Set<string>;
  isConnected: boolean;
  isRefreshing: boolean;
  desktopOpen: boolean;
  mobileOpen: boolean;
  rootFolderId: string;
  onCloseMobile: () => void;
  onSelectNote: (noteId: string) => void;
  onOpenToday: () => void;
  onRequestNewNote: (folderPath: string, parentId: string) => void;
  onRequestNewFolder: (parentPath: string, parentId: string) => void;
  onTogglePin: (noteId: string) => void;
  onRequestRenameNote: (note: NoteItem) => void;
  onDuplicateNote: (note: NoteItem) => void;
  onDownloadNote: (note: NoteItem) => void;
  onRequestDeleteNote: (note: NoteItem) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOpenQuickSwitcher: () => void;
}

interface TreeNode {
  folder: FolderItem;
  children: TreeNode[];
  notes: NoteItem[];
  totalCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  mode,
  vaultName,
  folders,
  notes,
  pinnedIds,
  activeNoteId,
  dirtyNoteIds,
  isConnected,
  isRefreshing,
  desktopOpen,
  mobileOpen,
  rootFolderId,
  onCloseMobile,
  onSelectNote,
  onOpenToday,
  onRequestNewNote,
  onRequestNewFolder,
  onTogglePin,
  onRequestRenameNote,
  onDuplicateNote,
  onDownloadNote,
  onRequestDeleteNote,
  onRefresh,
  onOpenSettings,
  onOpenQuickSwitcher,
}) => {
  const [filter, setFilter] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [pinnedExpanded, setPinnedExpanded] = useState(true);

  const toggleFolder = (path: string) => {
    setCollapsed((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const pinnedNotes = useMemo(
    () =>
      notes
        .filter((n) => pinnedIds.has(n.id))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [notes, pinnedIds]
  );

  const { rootNotes, tree, filteredNotes } = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (q) {
      const matches = notes
        .filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.folderPath.toLowerCase().includes(q)
        )
        .sort((a, b) => a.title.localeCompare(b.title));
      return { rootNotes: [], tree: [], filteredNotes: matches };
    }

    const nodeMap = new Map<string, TreeNode>();
    const sortedFolders = [...folders].sort((a, b) => {
      // Pin journals folder to top (Logseq feel)
      if (a.path.toLowerCase() === 'journals') return -1;
      if (b.path.toLowerCase() === 'journals') return 1;
      return a.path.localeCompare(b.path);
    });

    for (const f of sortedFolders) {
      nodeMap.set(f.path, { folder: f, children: [], notes: [], totalCount: 0 });
    }

    const topNodes: TreeNode[] = [];
    for (const f of sortedFolders) {
      const node = nodeMap.get(f.path)!;
      const lastSlash = f.path.lastIndexOf('/');
      if (lastSlash === -1) {
        topNodes.push(node);
      } else {
        const parentPath = f.path.slice(0, lastSlash);
        const parentNode = nodeMap.get(parentPath);
        if (parentNode) {
          parentNode.children.push(node);
        } else {
          topNodes.push(node);
        }
      }
    }

    const rNotes: NoteItem[] = [];
    const sortedNotes = [...notes].sort((a, b) => {
      if (a.folderPath.toLowerCase() === 'journals' && b.folderPath.toLowerCase() === 'journals') {
        return b.title.localeCompare(a.title);
      }
      return a.title.localeCompare(b.title);
    });

    for (const note of sortedNotes) {
      if (!note.folderPath) {
        rNotes.push(note);
      } else {
        const target = nodeMap.get(note.folderPath);
        if (target) {
          target.notes.push(note);
        } else {
          rNotes.push(note);
        }
      }
    }

    const countNode = (node: TreeNode): number => {
      let c = node.notes.length;
      for (const ch of node.children) c += countNode(ch);
      node.totalCount = c;
      return c;
    };
    topNodes.forEach(countNode);

    return { rootNotes: rNotes, tree: topNodes, filteredNotes: null };
  }, [folders, notes, filter]);

  const renderNoteRow = (note: NoteItem, depth: number, keyPrefix = 'tree') => {
    const isActive = note.id === activeNoteId;
    const isDirty = dirtyNoteIds.has(note.id);
    const isPinned = pinnedIds.has(note.id);

    return (
      <div
        key={`${keyPrefix}-${note.id}`}
        className={cn(
          'group relative flex items-center rounded-md pr-1 transition-colors',
          isActive
            ? 'bg-primary/14 text-primary font-medium'
            : 'text-foreground/85 hover:bg-accent hover:text-foreground'
        )}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
      >
        {isActive && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-primary" />
        )}
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-[13px] cursor-pointer"
          onClick={() => {
            onSelectNote(note.id);
            onCloseMobile();
          }}
          title={note.folderPath ? `${note.folderPath}/${note.name}` : note.name}
        >
          <FileText
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              isActive ? 'text-primary' : 'text-muted-foreground/75'
            )}
          />
          <span className="truncate flex-1">{note.title}</span>
          {isDirty && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
              title="Unsaved changes"
            />
          )}
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Actions for ${note.title}`}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-background/70 hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100 cursor-pointer"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onTogglePin(note.id)}>
              {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
              <span>{isPinned ? 'Unpin note' : 'Pin to top'}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onRequestRenameNote(note)}>
              <Pencil className="h-3.5 w-3.5" />
              <span>Rename</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDuplicateNote(note)}>
              <Copy className="h-3.5 w-3.5" />
              <span>Duplicate</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDownloadNote(note)}>
              <Download className="h-3.5 w-3.5" />
              <span>Download .md</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onClick={() => onRequestDeleteNote(note)}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>{mode === 'drive' ? 'Move to Drive Trash' : 'Delete note'}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  const renderFolderNode = (node: TreeNode, depth: number) => {
    const isClosed = !!collapsed[node.folder.path];
    return (
      <div key={node.folder.id}>
        <div
          className="group flex items-center justify-between rounded-md pr-1 hover:bg-accent/70 transition-colors"
          style={{ paddingLeft: `${6 + depth * 14}px` }}
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left text-[12.5px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            onClick={() => toggleFolder(node.folder.path)}
          >
            {isClosed ? (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
            )}
            {isClosed ? (
              <Folder className="h-3.5 w-3.5 shrink-0 text-primary/80" />
            ) : (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary/80" />
            )}
            <span className="truncate">{node.folder.name}</span>
            <span className="ml-auto pr-1 text-[10.5px] text-muted-foreground/65">
              {node.totalCount}
            </span>
          </button>
          <button
            type="button"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-background/70 hover:text-foreground group-hover:opacity-100 cursor-pointer"
            title={`New note in ${node.folder.path}`}
            onClick={() => onRequestNewNote(node.folder.path, node.folder.id)}
          >
            <FilePlus className="h-3.5 w-3.5" />
          </button>
        </div>

        {!isClosed && (
          <div className="relative">
            {node.children.map((child) => renderFolderNode(child, depth + 1))}
            {node.notes.map((note) => renderNoteRow(note, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[2px] md:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={cn(
          'flex h-full flex-col border-r border-border bg-sidebar select-none transition-[width,min-width,opacity] duration-200 ease-out overflow-hidden',
          // Mobile slide-over drawer
          'fixed inset-y-0 left-0 z-40 w-[272px] shadow-2xl md:static md:z-10 md:shadow-none',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
          // Desktop collapsible state
          desktopOpen
            ? 'md:w-[258px] md:min-w-[258px] md:opacity-100'
            : 'md:w-0 md:min-w-0 md:border-r-0 md:opacity-0 md:pointer-events-none'
        )}
      >
        {/* Vault Header */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 pt-2.5 pb-1.5">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent cursor-pointer"
            title="Vault & Google Drive Settings"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/14 text-primary">
              {mode === 'drive' ? (
                <Cloud className="h-4 w-4" />
              ) : (
                <HardDrive className="h-4 w-4" />
              )}
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] font-semibold leading-tight">{vaultName}</span>
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    mode === 'drive'
                      ? isConnected
                        ? 'bg-emerald-500'
                        : 'bg-amber-500'
                      : 'bg-muted-foreground/60'
                  )}
                />
                {mode === 'drive'
                  ? isConnected
                    ? 'Google Drive'
                    : 'Reconnect Drive'
                  : 'Local Demo Vault'}
              </span>
            </div>
          </button>

          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Quick Actions Bar */}
        <div className="flex items-center gap-1.5 px-2.5 pb-2">
          <Button
            variant="soft"
            size="sm"
            className="flex-1 justify-center font-semibold"
            onClick={() => {
              onOpenToday();
              onCloseMobile();
            }}
            title="Open or create today's daily journal (Alt+D)"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Today</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onRequestNewNote('', rootFolderId)}
            title="New note"
          >
            <FilePlus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onRequestNewFolder('', rootFolderId)}
            title="New folder"
          >
            <FolderPlus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh file list from vault"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
          </Button>
        </div>

        {/* Search / Filter Input */}
        <div className="px-2.5 pb-2">
          <div className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-background/80 px-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/25">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              placeholder="Filter files…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
            />
            {filter ? (
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground cursor-pointer"
                onClick={() => setFilter('')}
                aria-label="Clear filter"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenQuickSwitcher}
                title="Open Command Palette (Ctrl+K)"
                className="cursor-pointer"
              >
                <Kbd>⌘K</Kbd>
              </button>
            )}
          </div>
        </div>

        {/* Tree */}
        <nav className="flex-1 overflow-y-auto px-1.5 pb-4 space-y-2" aria-label="Vault explorer">
          {filteredNotes ? (
            filteredNotes.length > 0 ? (
              <div className="space-y-0.5">
                {filteredNotes.map((n) => renderNoteRow(n, 0, 'search'))}
              </div>
            ) : (
              <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                No notes matching “{filter}”
              </div>
            )
          ) : (
            <>
              {pinnedNotes.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setPinnedExpanded((v) => !v)}
                    className="flex w-full items-center gap-1.5 px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {pinnedExpanded ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    <Star className="h-3 w-3 text-amber-500" />
                    <span>Pinned</span>
                    <span className="ml-auto text-[10px] opacity-65">{pinnedNotes.length}</span>
                  </button>
                  {pinnedExpanded && (
                    <div className="mt-0.5 space-y-0.5">
                      {pinnedNotes.map((n) => renderNoteRow(n, 0, 'pinned'))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-0.5">
                {tree.map((node) => renderFolderNode(node, 0))}
                {rootNotes.map((note) => renderNoteRow(note, 0))}
                {notes.length === 0 && (
                  <div className="px-3 py-6 text-center text-xs text-muted-foreground leading-relaxed">
                    Empty folder. Click <strong>Today</strong> or <strong>+</strong> to create your first note.
                  </div>
                )}
              </div>
            </>
          )}
        </nav>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-2.5 py-2 text-xs">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{mode === 'drive' ? 'Drive Settings' : 'Connect Google Drive'}</span>
          </button>
          <span className="pr-1 text-[11px] text-muted-foreground">{notes.length} notes</span>
        </div>
      </aside>
    </>
  );
};
