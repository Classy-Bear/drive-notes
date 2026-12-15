import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Cloud,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  RefreshCw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { FolderItem, NoteItem, VaultMode } from '../types';

interface SidebarProps {
  mode: VaultMode;
  vaultName: string;
  folders: FolderItem[];
  notes: NoteItem[];
  activeNoteId: string | null;
  dirtyNoteIds: Set<string>;
  isConnected: boolean;
  isRefreshing: boolean;
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectNote: (noteId: string) => void;
  onOpenToday: () => void;
  onCreateNote: (folderPath: string, parentId: string) => void;
  onCreateFolder: (parentPath: string, parentId: string) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOpenQuickSwitcher: () => void;
  rootFolderId: string;
}

interface TreeNode {
  folder: FolderItem;
  children: TreeNode[];
  notes: NoteItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  mode,
  vaultName,
  folders,
  notes,
  activeNoteId,
  dirtyNoteIds,
  isConnected,
  isRefreshing,
  desktopOpen,
  mobileOpen,
  onCloseMobile,
  onSelectNote,
  onOpenToday,
  onCreateNote,
  onCreateFolder,
  onRefresh,
  onOpenSettings,
  onOpenQuickSwitcher,
  rootFolderId,
}) => {
  const [filter, setFilter] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleFolder = (path: string) => {
    setCollapsed((prev) => ({ ...prev, [path]: !prev[path] }));
  };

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
    const sortedFolders = [...folders].sort((a, b) => a.path.localeCompare(b.path));
    for (const f of sortedFolders) {
      nodeMap.set(f.path, { folder: f, children: [], notes: [] });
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
      // Keep journals sorted newest-first, everything else alphabetical
      if (a.folderPath === 'journals' && b.folderPath === 'journals') {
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

    return { rootNotes: rNotes, tree: topNodes, filteredNotes: null };
  }, [folders, notes, filter]);

  const renderNoteRow = (note: NoteItem, depth: number) => {
    const isActive = note.id === activeNoteId;
    const isDirty = dirtyNoteIds.has(note.id);
    return (
      <button
        key={note.id}
        type="button"
        className={`tree-note ${isActive ? 'active' : ''}`}
        style={{ paddingLeft: `${12 + depth * 16}px` }}
        onClick={() => {
          onSelectNote(note.id);
          onCloseMobile();
        }}
        title={note.folderPath ? `${note.folderPath}/${note.name}` : note.name}
      >
        <FileText size={14} className="tree-icon" />
        <span className="tree-label">{note.title}</span>
        {isDirty && <span className="dirty-dot" title="Unsaved changes" />}
      </button>
    );
  };

  const renderFolderNode = (node: TreeNode, depth: number) => {
    const isClosed = !!collapsed[node.folder.path];
    return (
      <div key={node.folder.id}>
        <div
          className="tree-folder-row"
          style={{ paddingLeft: `${8 + depth * 16}px` }}
        >
          <button
            type="button"
            className="tree-folder-toggle"
            onClick={() => toggleFolder(node.folder.path)}
          >
            {isClosed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            {isClosed ? <Folder size={14} className="folder-icon" /> : <FolderOpen size={14} className="folder-icon" />}
            <span className="tree-label">{node.folder.name}</span>
          </button>
          <button
            type="button"
            className="icon-btn-tiny folder-add-btn"
            title={`New note in ${node.folder.path}`}
            onClick={() => onCreateNote(node.folder.path, node.folder.id)}
          >
            <FilePlus size={13} />
          </button>
        </div>
        {!isClosed && (
          <div>
            {node.children.map((child) => renderFolderNode(child, depth + 1))}
            {node.notes.map((note) => renderNoteRow(note, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {mobileOpen && <div className="mobile-backdrop" onClick={onCloseMobile} />}
      <aside className={`sidebar ${desktopOpen ? '' : 'desktop-collapsed'} ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="vault-badge" onClick={onOpenSettings} title="Vault & Google Drive Settings">
            {mode === 'drive' ? (
              <Cloud size={16} className={isConnected ? 'text-accent' : 'text-warn'} />
            ) : (
              <HardDrive size={16} className="text-muted" />
            )}
            <div className="vault-badge-text">
              <span className="vault-title">{vaultName}</span>
              <span className="vault-sub">
                {mode === 'drive'
                  ? isConnected
                    ? 'Google Drive'
                    : 'Drive (Disconnected)'
                  : 'Local Browser Vault'}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
          >
            <X size={16} />
          </button>
        </div>

        <div className="sidebar-actions">
          <button
            type="button"
            className="btn-primary-soft"
            onClick={() => {
              onOpenToday();
              onCloseMobile();
            }}
            title="Open or create today's daily journal (Alt+D)"
          >
            <Calendar size={14} />
            <span>Today</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onCreateNote('', rootFolderId)}
            title="New note"
          >
            <FilePlus size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onCreateFolder('', rootFolderId)}
            title="New folder"
          >
            <FolderPlus size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh file list"
          >
            <RefreshCw size={15} className={isRefreshing ? 'spin' : ''} />
          </button>
        </div>

        <div className="sidebar-search">
          <Search size={13} className="search-icon" />
          <input
            type="text"
            placeholder="Filter notes…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter ? (
            <button
              type="button"
              className="icon-btn-tiny"
              onClick={() => setFilter('')}
              aria-label="Clear filter"
            >
              <X size={12} />
            </button>
          ) : (
            <button
              type="button"
              className="kbd-pill"
              onClick={onOpenQuickSwitcher}
              title="Quick Switcher (Ctrl+K)"
            >
              ⌘K
            </button>
          )}
        </div>

        <nav className="sidebar-tree" aria-label="Vault notes">
          {filteredNotes ? (
            filteredNotes.length > 0 ? (
              filteredNotes.map((n) => renderNoteRow(n, 0))
            ) : (
              <div className="empty-tree">No notes matching “{filter}”</div>
            )
          ) : (
            <>
              {tree.map((node) => renderFolderNode(node, 0))}
              {rootNotes.map((note) => renderNoteRow(note, 0))}
              {notes.length === 0 && (
                <div className="empty-tree">
                  Empty folder. Click <strong>Today</strong> or <strong>+</strong> to create your first note.
                </div>
              )}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="sidebar-footer-btn" onClick={onOpenSettings}>
            <Settings size={14} />
            <span>{mode === 'drive' ? 'Drive Settings' : 'Connect Google Drive'}</span>
          </button>
          <span className="note-count">{notes.length} notes</span>
        </div>
      </aside>
    </>
  );
};
