import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Edit3,
  Eye,
  Menu,
  Moon,
  PanelLeft,
  PanelRight,
  Pencil,
  Save,
  Sun,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  AuthExpiredError,
  ConflictError,
  type EditorViewMode,
  type FolderItem,
  type NoteItem,
  type ThemeMode,
  type VaultAdapter,
  type VaultConfig,
} from './types';
import { LocalVaultAdapter } from './lib/localAdapter';
import { GoogleDriveAdapter, requestGoogleAccessToken } from './lib/driveAdapter';
import {
  clearDraft,
  loadConfig,
  loadDraft,
  loadUiPrefs,
  saveConfig,
  saveDraft,
  saveUiPrefs,
} from './lib/drafts';
import {
  createDailyNoteTemplate,
  extractHeadings,
  extractTags,
  extractWikiLinks,
  findBacklinks,
  getTodayIsoDate,
  normalizeLinkKey,
} from './lib/markdown';
import { Sidebar } from './components/Sidebar';
import { MarkdownEditor } from './components/MarkdownEditor';
import { RightPanel } from './components/RightPanel';
import { QuickSwitcher } from './components/QuickSwitcher';
import { SettingsModal } from './components/SettingsModal';
import { ConflictModal } from './components/ConflictModal';

interface ToastMessage {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'error';
}

export const App: React.FC = () => {
  const [config, setConfig] = useState<VaultConfig>(() => loadConfig());
  const initialPrefs = useMemo(() => loadUiPrefs(), []);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [viewMode, setViewMode] = useState<EditorViewMode>(initialPrefs.viewMode);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState<boolean>(initialPrefs.leftSidebarOpen);
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(initialPrefs.rightPanelOpen);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [rootFolderId, setRootFolderId] = useState('local_root');
  const [vaultName, setVaultName] = useState('Local Demo Vault');
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [contentMap, setContentMap] = useState<Record<string, string>>({});
  const [savedContentMap, setSavedContentMap] = useState<Record<string, string>>({});
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingNote, setIsLoadingNote] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [isDriveConnected, setIsDriveConnected] = useState(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [authExpiredPendingSave, setAuthExpiredPendingSave] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [quickSwitcherQuery, setQuickSwitcherQuery] = useState('');
  const [conflictState, setConflictState] = useState<{
    noteId: string;
    remoteModifiedTime: string;
  } | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const adapterRef = useRef<VaultAdapter>(new LocalVaultAdapter());
  const accessTokenRef = useRef<string>('');

  const pushToast = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Apply theme attribute & persist UI preferences
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveUiPrefs({ theme, viewMode, leftSidebarOpen, rightPanelOpen });
  }, [theme, viewMode, leftSidebarOpen, rightPanelOpen]);

  const vaultKey = useMemo(
    () => (config.mode === 'drive' ? `drive:${rootFolderId || config.driveFolderName}` : 'local'),
    [config.mode, config.driveFolderName, rootFolderId]
  );

  const dirtyNoteIds = useMemo(() => {
    const dirty = new Set<string>();
    for (const note of notes) {
      const current = contentMap[note.id];
      const saved = savedContentMap[note.id];
      if (current !== undefined && saved !== undefined && current !== saved) {
        dirty.add(note.id);
      }
    }
    return dirty;
  }, [notes, contentMap, savedContentMap]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );

  const activeContent = activeNote ? (contentMap[activeNote.id] ?? '') : '';
  const isActiveDirty = activeNote ? dirtyNoteIds.has(activeNote.id) : false;

  const existingNoteKeys = useMemo(
    () => new Set(notes.map((n) => normalizeLinkKey(n.title))),
    [notes]
  );

  const loadNoteContent = useCallback(
    async (note: NoteItem, forceReload = false) => {
      if (!forceReload && contentMap[note.id] !== undefined) {
        setActiveNoteId(note.id);
        return;
      }

      setActiveNoteId(note.id);
      setIsLoadingNote(true);
      try {
        const { content, modifiedTime } = await adapterRef.current.readNote(note.id);
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, modifiedTime, content } : n))
        );
        setSavedContentMap((prev) => ({ ...prev, [note.id]: content }));

        // Restore local draft if user had unsaved edits before closing/expiring
        const draft = forceReload ? null : loadDraft(vaultKey, note.id);
        if (draft && draft.content !== content) {
          setContentMap((prev) => ({ ...prev, [note.id]: draft.content }));
          pushToast(`Restored unsaved local draft for “${note.title}”`, 'info');
        } else {
          setContentMap((prev) => ({ ...prev, [note.id]: content }));
          if (forceReload) clearDraft(vaultKey, note.id);
        }
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          setIsDriveConnected(false);
          pushToast(err.message, 'error');
        } else {
          pushToast(err instanceof Error ? err.message : 'Failed to read note', 'error');
        }
      } finally {
        setIsLoadingNote(false);
      }
    },
    [contentMap, vaultKey, pushToast]
  );

  const loadVault = useCallback(
    async (preferredNoteId?: string) => {
      setIsRefreshing(true);
      try {
        const listing = await adapterRef.current.listVault();
        setRootFolderId(listing.rootFolderId);
        setVaultName(listing.rootFolderName);
        setFolders(listing.folders);
        setNotes(listing.notes);

        // Cache any eagerly returned content (local adapter provides content inline)
        const nextContent: Record<string, string> = {};
        const nextSaved: Record<string, string> = {};
        for (const n of listing.notes) {
          if (n.content !== undefined) {
            nextSaved[n.id] = n.content;
            const draft = loadDraft(
              adapterRef.current.mode === 'drive'
                ? `drive:${listing.rootFolderId}`
                : 'local',
              n.id
            );
            nextContent[n.id] = draft ? draft.content : n.content;
          }
        }
        setSavedContentMap((prev) => ({ ...prev, ...nextSaved }));
        setContentMap((prev) => ({ ...prev, ...nextContent }));

        if (listing.notes.length > 0) {
          const target =
            listing.notes.find((n) => n.id === preferredNoteId) ||
            listing.notes.find((n) => n.title.toLowerCase() === 'welcome') ||
            listing.notes[0];
          setActiveNoteId(target.id);
          if (target.content === undefined) {
            const { content, modifiedTime } = await adapterRef.current.readNote(target.id);
            setNotes((prev) =>
              prev.map((n) => (n.id === target.id ? { ...n, modifiedTime, content } : n))
            );
            setSavedContentMap((prev) => ({ ...prev, [target.id]: content }));
            const key =
              adapterRef.current.mode === 'drive'
                ? `drive:${listing.rootFolderId}`
                : 'local';
            const draft = loadDraft(key, target.id);
            setContentMap((prev) => ({
              ...prev,
              [target.id]: draft ? draft.content : content,
            }));
          }
        } else {
          setActiveNoteId(null);
        }
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          setIsDriveConnected(false);
          pushToast('Google Drive session expired. Reconnect in Settings.', 'error');
        } else {
          pushToast(err instanceof Error ? err.message : 'Could not load vault', 'error');
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [pushToast]
  );

  // Initial load: start in local demo vault (or show prompt if configured for Drive)
  useEffect(() => {
    if (config.mode === 'local') {
      adapterRef.current = new LocalVaultAdapter();
      void loadVault();
    } else {
      // Pure static app needs user gesture for Google OAuth popup; open local preview until signed in
      adapterRef.current = new LocalVaultAdapter();
      void loadVault();
      setSettingsOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectDrive = useCallback(
    async (nextConfig: VaultConfig) => {
      setIsConnectingDrive(true);
      setConnectError(null);
      try {
        const { accessToken } = await requestGoogleAccessToken(
          nextConfig.googleClientId,
          nextConfig.driveScope,
          ''
        );
        accessTokenRef.current = accessToken;
        const driveAdapter = new GoogleDriveAdapter(
          accessToken,
          nextConfig.driveFolderName,
          nextConfig.driveFolderId
        );
        adapterRef.current = driveAdapter;

        const listing = await driveAdapter.listVault();
        const savedCfg: VaultConfig = {
          ...nextConfig,
          mode: 'drive',
          driveFolderName: listing.rootFolderName,
          driveFolderId: listing.rootFolderId,
        };
        setConfig(savedCfg);
        saveConfig(savedCfg);
        setIsDriveConnected(true);
        setAuthExpiredPendingSave(false);
        setContentMap({});
        setSavedContentMap({});
        setRootFolderId(listing.rootFolderId);
        setVaultName(listing.rootFolderName);
        setFolders(listing.folders);
        setNotes(listing.notes);
        setSettingsOpen(false);

        if (listing.notes.length > 0) {
          const first = listing.notes[0];
          setActiveNoteId(first.id);
          const { content, modifiedTime } = await driveAdapter.readNote(first.id);
          setNotes((prev) =>
            prev.map((n) => (n.id === first.id ? { ...n, modifiedTime, content } : n))
          );
          setSavedContentMap({ [first.id]: content });
          const draft = loadDraft(`drive:${listing.rootFolderId}`, first.id);
          setContentMap({ [first.id]: draft ? draft.content : content });
        } else {
          setActiveNoteId(null);
        }

        pushToast(`Connected to Google Drive folder “${listing.rootFolderName}”`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Drive connection failed';
        setConnectError(msg);
      } finally {
        setIsConnectingDrive(false);
      }
    },
    [pushToast]
  );

  const handleSwitchToLocal = () => {
    const nextCfg: VaultConfig = { ...config, mode: 'local' };
    setConfig(nextCfg);
    saveConfig(nextCfg);
    setIsDriveConnected(false);
    setAuthExpiredPendingSave(false);
    adapterRef.current = new LocalVaultAdapter();
    setContentMap({});
    setSavedContentMap({});
    setSettingsOpen(false);
    void loadVault();
    pushToast('Switched to Local Demo Vault', 'info');
  };

  const handleDisconnectDrive = () => {
    if (accessTokenRef.current && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(accessTokenRef.current);
    }
    accessTokenRef.current = '';
    setIsDriveConnected(false);
    pushToast('Signed out of Google Drive', 'info');
  };

  const handleContentChange = (nextContent: string) => {
    if (!activeNote) return;
    setContentMap((prev) => ({ ...prev, [activeNote.id]: nextContent }));
    saveDraft(vaultKey, activeNote.id, nextContent);
  };

  const handleSave = useCallback(
    async (forceOverwrite = false) => {
      if (!activeNote) return;
      const contentToSave = contentMap[activeNote.id] ?? '';
      setIsSaving(true);
      try {
        const { modifiedTime } = await adapterRef.current.saveNote(activeNote.id, contentToSave, {
          expectedModifiedTime: activeNote.modifiedTime,
          forceOverwrite,
        });
        setNotes((prev) =>
          prev.map((n) =>
            n.id === activeNote.id ? { ...n, modifiedTime, content: contentToSave } : n
          )
        );
        setSavedContentMap((prev) => ({ ...prev, [activeNote.id]: contentToSave }));
        clearDraft(vaultKey, activeNote.id);
        setAuthExpiredPendingSave(false);
        setConflictState(null);
        pushToast(
          adapterRef.current.mode === 'drive'
            ? `Saved “${activeNote.title}.md” to Google Drive`
            : `Saved “${activeNote.title}.md”`,
          'success'
        );
      } catch (err) {
        if (err instanceof ConflictError) {
          setConflictState({
            noteId: activeNote.id,
            remoteModifiedTime: err.remoteModifiedTime,
          });
        } else if (err instanceof AuthExpiredError) {
          setIsDriveConnected(false);
          setAuthExpiredPendingSave(true);
          pushToast(
            'Google session expired — your draft is safe locally. Click Reconnect & Save.',
            'error'
          );
        } else {
          pushToast(err instanceof Error ? err.message : 'Save failed', 'error');
        }
      } finally {
        setIsSaving(false);
      }
    },
    [activeNote, contentMap, vaultKey, pushToast]
  );

  const handleReconnectAndSave = async () => {
    if (!config.googleClientId) {
      setSettingsOpen(true);
      return;
    }
    try {
      const { accessToken } = await requestGoogleAccessToken(
        config.googleClientId,
        config.driveScope,
        ''
      );
      accessTokenRef.current = accessToken;
      if (adapterRef.current instanceof GoogleDriveAdapter) {
        adapterRef.current.setAccessToken(accessToken);
      } else {
        adapterRef.current = new GoogleDriveAdapter(
          accessToken,
          config.driveFolderName,
          config.driveFolderId
        );
      }
      setIsDriveConnected(true);
      setAuthExpiredPendingSave(false);
      await handleSave(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Reconnect cancelled', 'error');
    }
  };

  const handleCreateNote = useCallback(
    async (
      folderPath: string,
      parentFolderId: string,
      explicitTitle?: string,
      initialContent?: string
    ) => {
      const title =
        explicitTitle?.trim() ||
        window.prompt(
          folderPath ? `New note title in ${folderPath}/:` : 'New note title:',
          'Untitled Note'
        )?.trim();
      if (!title) return;

      try {
        const body = initialContent ?? `# ${title}\n\n- `;
        const created = await adapterRef.current.createNote(
          title,
          body,
          parentFolderId || rootFolderId,
          folderPath
        );
        setNotes((prev) => [...prev, created]);
        setContentMap((prev) => ({ ...prev, [created.id]: body }));
        setSavedContentMap((prev) => ({ ...prev, [created.id]: body }));
        setActiveNoteId(created.id);
        pushToast(`Created “${created.title}.md”`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not create note', 'error');
      }
    },
    [rootFolderId, pushToast]
  );

  const handleCreateFolder = async (parentPath: string, parentFolderId: string) => {
    const name = window.prompt('New folder name:', 'Projects')?.trim();
    if (!name) return;
    try {
      const created = await adapterRef.current.createFolder(
        name,
        parentFolderId || rootFolderId,
        parentPath
      );
      setFolders((prev) =>
        prev.some((f) => f.id === created.id) ? prev : [...prev, created]
      );
      pushToast(`Created folder “${created.path}”`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create folder', 'error');
    }
  };

  const handleOpenToday = useCallback(async () => {
    const today = getTodayIsoDate();
    const existing = notes.find(
      (n) => normalizeLinkKey(n.title) === normalizeLinkKey(today)
    );
    if (existing) {
      await loadNoteContent(existing);
      return;
    }

    try {
      let journalsFolder = folders.find((f) => f.path.toLowerCase() === 'journals');
      if (!journalsFolder) {
        journalsFolder = await adapterRef.current.createFolder('journals', rootFolderId, '');
        setFolders((prev) => [...prev, journalsFolder!]);
      }
      await handleCreateNote(
        journalsFolder.path,
        journalsFolder.id,
        today,
        createDailyNoteTemplate(today)
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not open daily journal', 'error');
    }
  }, [notes, folders, rootFolderId, loadNoteContent, handleCreateNote, pushToast]);

  const handleRenameActiveNote = async () => {
    if (!activeNote) return;
    const nextTitle = window.prompt('Rename note:', activeNote.title)?.trim();
    if (!nextTitle || nextTitle === activeNote.title) return;
    try {
      const res = await adapterRef.current.renameNote(activeNote.id, nextTitle);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === activeNote.id
            ? { ...n, name: res.name, title: res.title, modifiedTime: res.modifiedTime }
            : n
        )
      );
      pushToast(`Renamed to “${res.name}”`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Rename failed', 'error');
    }
  };

  const handleDeleteActiveNote = async () => {
    if (!activeNote) return;
    const ok = window.confirm(
      adapterRef.current.mode === 'drive'
        ? `Move “${activeNote.name}” to Google Drive Trash?`
        : `Delete “${activeNote.name}”?`
    );
    if (!ok) return;
    try {
      await adapterRef.current.deleteNote(activeNote.id);
      clearDraft(vaultKey, activeNote.id);
      const remaining = notes.filter((n) => n.id !== activeNote.id);
      setNotes(remaining);
      setActiveNoteId(remaining[0]?.id ?? null);
      pushToast(`Removed “${activeNote.name}”`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleFollowWikiLink = useCallback(
    async (targetTitle: string) => {
      const key = normalizeLinkKey(targetTitle);
      const found = notes.find((n) => normalizeLinkKey(n.title) === key);
      if (found) {
        await loadNoteContent(found);
      } else {
        await handleCreateNote('', rootFolderId, targetTitle, `# ${targetTitle}\n\n- `);
      }
    },
    [notes, rootFolderId, loadNoteContent, handleCreateNote]
  );

  const handleSelectTag = (tag: string) => {
    setQuickSwitcherQuery(`#${tag}`);
    setQuickSwitcherOpen(true);
  };

  const handleIndexAllDriveNotes = async () => {
    const unloaded = notes.filter((n) => contentMap[n.id] === undefined);
    if (unloaded.length === 0) return;
    setIsIndexing(true);
    try {
      const batch = unloaded.slice(0, 60);
      const loadedPairs: Array<[string, string, string]> = [];
      for (const n of batch) {
        const { content, modifiedTime } = await adapterRef.current.readNote(n.id);
        loadedPairs.push([n.id, content, modifiedTime]);
      }
      setContentMap((prev) => {
        const next = { ...prev };
        for (const [id, content] of loadedPairs) {
          if (next[id] === undefined) next[id] = content;
        }
        return next;
      });
      setSavedContentMap((prev) => {
        const next = { ...prev };
        for (const [id, content] of loadedPairs) {
          next[id] = content;
        }
        return next;
      });
      pushToast(`Indexed ${loadedPairs.length} notes for backlinks & search`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed indexing notes', 'error');
    } finally {
      setIsIndexing(false);
    }
  };

  const handleDownloadActiveMarkdown = () => {
    if (!activeNote) return;
    const blob = new Blob([activeContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeNote.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportVaultBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      vaultName,
      notes: notes.map((n) => ({
        path: n.folderPath ? `${n.folderPath}/${n.name}` : n.name,
        modifiedTime: n.modifiedTime,
        content: contentMap[n.id] ?? n.content ?? '',
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drivenotes-backup-${getTodayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported vault backup JSON', 'success');
  };

  // Global keyboard shortcuts: Ctrl+S (save), Ctrl+K (quick switcher), Alt+D (today)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSwitcherQuery('');
        setQuickSwitcherOpen((prev) => !prev);
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        void handleOpenToday();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setLeftSidebarOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, handleOpenToday]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyNoteIds.size > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirtyNoteIds]);

  const backlinks = useMemo(
    () => (activeNote ? findBacklinks(activeNote, notes, contentMap) : []),
    [activeNote, notes, contentMap]
  );
  const outgoingLinks = useMemo(() => extractWikiLinks(activeContent), [activeContent]);
  const tags = useMemo(() => extractTags(activeContent), [activeContent]);
  const headings = useMemo(() => extractHeadings(activeContent), [activeContent]);
  const unindexedDriveCount = useMemo(
    () =>
      adapterRef.current.mode === 'drive'
        ? notes.filter((n) => contentMap[n.id] === undefined).length
        : 0,
    [notes, contentMap]
  );

  return (
    <div className="app-layout">
      <Sidebar
        mode={config.mode}
        vaultName={vaultName}
        folders={folders}
        notes={notes}
        activeNoteId={activeNoteId}
        dirtyNoteIds={dirtyNoteIds}
        isConnected={isDriveConnected}
        isRefreshing={isRefreshing}
        desktopOpen={leftSidebarOpen}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectNote={(id) => {
          const target = notes.find((n) => n.id === id);
          if (target) void loadNoteContent(target);
        }}
        onOpenToday={() => void handleOpenToday()}
        onCreateNote={(folderPath, parentId) => void handleCreateNote(folderPath, parentId)}
        onCreateFolder={(parentPath, parentId) => void handleCreateFolder(parentPath, parentId)}
        onRefresh={() => void loadVault(activeNoteId ?? undefined)}
        onOpenSettings={() => {
          setConnectError(null);
          setSettingsOpen(true);
        }}
        onOpenQuickSwitcher={() => {
          setQuickSwitcherQuery('');
          setQuickSwitcherOpen(true);
        }}
        rootFolderId={rootFolderId}
      />

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu size={17} />
            </button>
            <button
              type="button"
              className={`icon-btn hide-mobile ${leftSidebarOpen ? 'active-btn' : ''}`}
              onClick={() => setLeftSidebarOpen((o) => !o)}
              title="Toggle sidebar (Ctrl+\)"
              aria-label="Toggle sidebar"
            >
              <PanelLeft size={16} />
            </button>

            {activeNote ? (
              <div className="note-header-meta">
                {activeNote.folderPath && (
                  <span className="note-breadcrumb">{activeNote.folderPath} /</span>
                )}
                <h1 className="note-title">{activeNote.title}</h1>
                <button
                  type="button"
                  className="icon-btn-tiny"
                  onClick={() => void handleRenameActiveNote()}
                  title="Rename note"
                >
                  <Pencil size={12} />
                </button>
              </div>
            ) : (
              <h1 className="note-title text-muted">DriveNotes</h1>
            )}
          </div>

          <div className="topbar-right">
            {activeNote && (
              <>
                <div className="view-toggle" role="group" aria-label="Editor view mode">
                  <button
                    type="button"
                    className={viewMode === 'edit' ? 'active' : ''}
                    onClick={() => setViewMode('edit')}
                    title="Edit only"
                  >
                    <Edit3 size={14} />
                  </button>
                  <button
                    type="button"
                    className={`hide-mobile ${viewMode === 'split' ? 'active' : ''}`}
                    onClick={() => setViewMode('split')}
                    title="Split Edit & Preview"
                  >
                    <Columns2 size={14} />
                  </button>
                  <button
                    type="button"
                    className={viewMode === 'preview' ? 'active' : ''}
                    onClick={() => setViewMode('preview')}
                    title="Preview only"
                  >
                    <Eye size={14} />
                  </button>
                </div>

                {authExpiredPendingSave ? (
                  <button
                    type="button"
                    className="btn-warn"
                    onClick={() => void handleReconnectAndSave()}
                  >
                    <AlertCircle size={14} />
                    <span>Reconnect &amp; Save</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`save-btn ${isActiveDirty ? 'dirty' : ''}`}
                    onClick={() => void handleSave(false)}
                    disabled={isSaving || !isActiveDirty}
                    title="Save to vault (Ctrl+S)"
                  >
                    {isActiveDirty ? <Save size={14} /> : <Check size={14} />}
                    <span>
                      {isSaving ? 'Saving…' : isActiveDirty ? 'Save' : 'Saved'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleDeleteActiveNote()}
                  title="Delete note"
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}

            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              className={`icon-btn hide-mobile ${rightPanelOpen ? 'active-btn' : ''}`}
              onClick={() => setRightPanelOpen((o) => !o)}
              title="Toggle Backlinks & Outline panel"
            >
              <PanelRight size={15} />
            </button>
          </div>
        </header>

        <div className="workspace-body">
          {isLoadingNote ? (
            <div className="empty-workspace">Loading note…</div>
          ) : activeNote ? (
            <MarkdownEditor
              note={activeNote}
              content={activeContent}
              viewMode={viewMode}
              allNotes={notes}
              existingNoteKeys={existingNoteKeys}
              onChange={handleContentChange}
              onFollowWikiLink={(t) => void handleFollowWikiLink(t)}
              onSelectTag={handleSelectTag}
              onDownloadMarkdown={handleDownloadActiveMarkdown}
            />
          ) : (
            <div className="empty-workspace">
              <p>Select a note or create a new one to begin.</p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleOpenToday()}
              >
                Open Today&apos;s Journal
              </button>
            </div>
          )}

          <RightPanel
            open={rightPanelOpen}
            currentNote={activeNote}
            backlinks={backlinks}
            outgoingLinks={outgoingLinks}
            existingNoteKeys={existingNoteKeys}
            tags={tags}
            headings={headings}
            unindexedDriveCount={unindexedDriveCount}
            isIndexing={isIndexing}
            onIndexAllNotes={() => void handleIndexAllDriveNotes()}
            onSelectNote={(id) => {
              const target = notes.find((n) => n.id === id);
              if (target) void loadNoteContent(target);
            }}
            onFollowWikiLink={(t) => void handleFollowWikiLink(t)}
            onSelectTag={handleSelectTag}
          />
        </div>
      </main>

      <QuickSwitcher
        open={quickSwitcherOpen}
        initialQuery={quickSwitcherQuery}
        notes={notes}
        contentMap={contentMap}
        onClose={() => setQuickSwitcherOpen(false)}
        onSelectNote={(id) => {
          const target = notes.find((n) => n.id === id);
          if (target) void loadNoteContent(target);
        }}
        onCreateNoteByTitle={(title) =>
          void handleCreateNote('', rootFolderId, title, `# ${title}\n\n- `)
        }
      />

      <SettingsModal
        open={settingsOpen}
        config={config}
        isDriveConnected={isDriveConnected}
        isConnecting={isConnectingDrive}
        connectError={connectError}
        onClose={() => setSettingsOpen(false)}
        onConnectDrive={(next) => void handleConnectDrive(next)}
        onSwitchToLocal={handleSwitchToLocal}
        onDisconnectDrive={handleDisconnectDrive}
        onExportBackup={handleExportVaultBackup}
      />

      <ConflictModal
        open={!!conflictState && !!activeNote}
        noteTitle={activeNote?.title ?? ''}
        remoteModifiedTime={conflictState?.remoteModifiedTime ?? ''}
        onOverwrite={() => void handleSave(true)}
        onReloadRemote={() => {
          setConflictState(null);
          if (activeNote) void loadNoteContent(activeNote, true);
        }}
        onSaveAsCopy={() => {
          if (!activeNote) return;
          const copyTitle = `${activeNote.title} (copy ${getTodayIsoDate()})`;
          const copyContent = contentMap[activeNote.id] ?? '';
          setConflictState(null);
          void handleCreateNote(
            activeNote.folderPath,
            activeNote.parentId,
            copyTitle,
            copyContent
          );
        }}
        onCancel={() => setConflictState(null)}
      />

      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
