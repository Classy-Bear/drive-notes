import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  Columns2,
  Edit3,
  Eye,
  FilePlus,
  FileText,
  Menu,
  Moon,
  Network,
  PanelRight,
  Pin,
  Save,
  Sun,
  X,
} from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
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
  loadPinnedIds,
  loadUiPrefs,
  saveConfig,
  saveDraft,
  savePinnedIds,
  saveUiPrefs,
} from './lib/drafts';
import {
  createDailyNoteTemplate,
  extractAssetPaths,
  extractHeadings,
  extractTags,
  extractWikiLinks,
  findBacklinks,
  getTodayIsoDate,
  normalizeLinkKey,
} from './lib/markdown';
import { ActivityRibbon } from './components/ActivityRibbon';
import { Sidebar } from './components/Sidebar';
import { MarkdownEditor } from './components/MarkdownEditor';
import { RightPanel } from './components/RightPanel';
import { QuickSwitcher } from './components/QuickSwitcher';
import { SettingsModal } from './components/SettingsModal';
import { ConflictModal } from './components/ConflictModal';
import { GraphViewModal } from './components/GraphViewModal';
import {
  DeleteNoteDialog,
  NewFolderDialog,
  NewNoteDialog,
  RenameNoteDialog,
} from './components/VaultDialogs';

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
  const [assetUrlMap, setAssetUrlMap] = useState<Record<string, string>>({});
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Multi-tab workspace + Back/Forward history (Obsidian UX)
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [navHistory, setNavHistory] = useState<{ stack: string[]; index: number }>({
    stack: [],
    index: -1,
  });
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => new Set());
  const [scrollToHeading, setScrollToHeading] = useState<{ slug: string; nonce: number } | null>(
    null
  );

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingNote, setIsLoadingNote] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [isDriveConnected, setIsDriveConnected] = useState(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [authExpiredPendingSave, setAuthExpiredPendingSave] = useState(false);

  // Modals & Dialogs (zero window.prompt/window.confirm)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [quickSwitcherQuery, setQuickSwitcherQuery] = useState('');
  const [newNoteModal, setNewNoteModal] = useState<{ open: boolean; folderPath: string }>({
    open: false,
    folderPath: '',
  });
  const [newFolderModal, setNewFolderModal] = useState<{
    open: boolean;
    parentPath: string;
    parentId: string;
  }>({ open: false, parentPath: '', parentId: '' });
  const [renameTarget, setRenameTarget] = useState<NoteItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);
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
    }, 3400);
  }, []);

  // Apply theme & persist UI prefs
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveUiPrefs({ theme, viewMode, leftSidebarOpen, rightPanelOpen });
  }, [theme, viewMode, leftSidebarOpen, rightPanelOpen]);

  const vaultKey = useMemo(
    () => (config.mode === 'drive' ? `drive:${rootFolderId || config.driveFolderName}` : 'local'),
    [config.mode, config.driveFolderName, rootFolderId]
  );

  // Load pinned notes whenever vault changes
  useEffect(() => {
    setPinnedIds(new Set(loadPinnedIds(vaultKey)));
  }, [vaultKey]);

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

  const openTabs = useMemo(
    () =>
      openTabIds
        .map((id) => notes.find((n) => n.id === id))
        .filter((n): n is NoteItem => Boolean(n)),
    [openTabIds, notes]
  );

  const activeContent = activeNote ? (contentMap[activeNote.id] ?? '') : '';
  const isActiveDirty = activeNote ? dirtyNoteIds.has(activeNote.id) : false;

  const existingNoteKeys = useMemo(
    () => new Set(notes.map((n) => normalizeLinkKey(n.title))),
    [notes]
  );

  const activateNote = useCallback(
    async (note: NoteItem, options?: { forceReload?: boolean; skipHistory?: boolean }) => {
      setOpenTabIds((prev) => (prev.includes(note.id) ? prev : [...prev, note.id]));
      setActiveNoteId(note.id);

      if (!options?.skipHistory) {
        setNavHistory((prev) => {
          if (prev.stack[prev.index] === note.id) return prev;
          const nextStack = [...prev.stack.slice(0, prev.index + 1), note.id].slice(-40);
          return { stack: nextStack, index: nextStack.length - 1 };
        });
      }

      if (!options?.forceReload && contentMap[note.id] !== undefined) {
        return;
      }

      setIsLoadingNote(true);
      try {
        const { content, modifiedTime } = await adapterRef.current.readNote(note.id);
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, modifiedTime, content } : n))
        );
        setSavedContentMap((prev) => ({ ...prev, [note.id]: content }));

        const draft = options?.forceReload ? null : loadDraft(vaultKey, note.id);
        if (draft && draft.content !== content) {
          setContentMap((prev) => ({ ...prev, [note.id]: draft.content }));
          pushToast(`Restored unsaved local draft for “${note.title}”`, 'info');
        } else {
          setContentMap((prev) => ({ ...prev, [note.id]: content }));
          if (options?.forceReload) clearDraft(vaultKey, note.id);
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

  const handleCloseTab = (noteId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setOpenTabIds((prev) => {
      const idx = prev.indexOf(noteId);
      const next = prev.filter((id) => id !== noteId);
      if (activeNoteId === noteId) {
        const fallbackId = next[Math.min(idx, next.length - 1)] ?? null;
        setActiveNoteId(fallbackId);
      }
      return next;
    });
  };

  const canGoBack = navHistory.index > 0;
  const canGoForward = navHistory.index >= 0 && navHistory.index < navHistory.stack.length - 1;

  const handleNavBack = () => {
    if (!canGoBack) return;
    const nextIdx = navHistory.index - 1;
    const target = notes.find((n) => n.id === navHistory.stack[nextIdx]);
    setNavHistory((prev) => ({ ...prev, index: nextIdx }));
    if (target) void activateNote(target, { skipHistory: true });
  };

  const handleNavForward = () => {
    if (!canGoForward) return;
    const nextIdx = navHistory.index + 1;
    const target = notes.find((n) => n.id === navHistory.stack[nextIdx]);
    setNavHistory((prev) => ({ ...prev, index: nextIdx }));
    if (target) void activateNote(target, { skipHistory: true });
  };

  const loadVault = useCallback(
    async (preferredNoteId?: string) => {
      setIsRefreshing(true);
      try {
        const listing = await adapterRef.current.listVault();
        setRootFolderId(listing.rootFolderId);
        setVaultName(listing.rootFolderName);
        setFolders(listing.folders);
        setNotes(listing.notes);

        const key =
          adapterRef.current.mode === 'drive' ? `drive:${listing.rootFolderId}` : 'local';

        const nextContent: Record<string, string> = {};
        const nextSaved: Record<string, string> = {};
        for (const n of listing.notes) {
          if (n.content !== undefined) {
            nextSaved[n.id] = n.content;
            const draft = loadDraft(key, n.id);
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
          setOpenTabIds((prev) => {
            const valid = prev.filter((id) => listing.notes.some((n) => n.id === id));
            return valid.includes(target.id) ? valid : [...valid, target.id];
          });
          setActiveNoteId(target.id);
          setNavHistory({ stack: [target.id], index: 0 });

          if (target.content === undefined) {
            const { content, modifiedTime } = await adapterRef.current.readNote(target.id);
            setNotes((prev) =>
              prev.map((n) => (n.id === target.id ? { ...n, modifiedTime, content } : n))
            );
            setSavedContentMap((prev) => ({ ...prev, [target.id]: content }));
            const draft = loadDraft(key, target.id);
            setContentMap((prev) => ({
              ...prev,
              [target.id]: draft ? draft.content : content,
            }));
          }
        } else {
          setOpenTabIds([]);
          setActiveNoteId(null);
        }
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          setIsDriveConnected(false);
          pushToast('Google Drive session expired. Click Connect Drive to sign in.', 'error');
        } else {
          pushToast(err instanceof Error ? err.message : 'Could not load vault', 'error');
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [pushToast]
  );

  // Initial load: start cleanly in Local Demo Vault without jarring modal popups;
  // if user configured Drive previously, show a 1-click "Sign in to Drive" button in the topbar!
  useEffect(() => {
    adapterRef.current = new LocalVaultAdapter();
    void loadVault();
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
        setAssetUrlMap({});
        setRootFolderId(listing.rootFolderId);
        setVaultName(listing.rootFolderName);
        setFolders(listing.folders);
        setNotes(listing.notes);
        setSettingsOpen(false);

        if (listing.notes.length > 0) {
          const first = listing.notes[0];
          setOpenTabIds([first.id]);
          setActiveNoteId(first.id);
          setNavHistory({ stack: [first.id], index: 0 });
          const { content, modifiedTime } = await driveAdapter.readNote(first.id);
          setNotes((prev) =>
            prev.map((n) => (n.id === first.id ? { ...n, modifiedTime, content } : n))
          );
          setSavedContentMap({ [first.id]: content });
          const draft = loadDraft(`drive:${listing.rootFolderId}`, first.id);
          setContentMap({ [first.id]: draft ? draft.content : content });
        } else {
          setOpenTabIds([]);
          setActiveNoteId(null);
        }

        pushToast(`Connected to Google Drive “${listing.rootFolderName}”`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Drive connection failed';
        setConnectError(msg);
        pushToast(msg, 'error');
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
    setAssetUrlMap({});
    setOpenTabIds([]);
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
            'Google session expired — draft saved locally. Click Reconnect & Save.',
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
    async (title: string, folderPath: string, parentFolderId: string, initialContent?: string) => {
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
        setOpenTabIds((prev) => [...prev, created.id]);
        setActiveNoteId(created.id);
        setNavHistory((prev) => {
          const nextStack = [...prev.stack.slice(0, prev.index + 1), created.id].slice(-40);
          return { stack: nextStack, index: nextStack.length - 1 };
        });
        pushToast(`Created “${created.title}.md”`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not create note', 'error');
      }
    },
    [rootFolderId, pushToast]
  );

  const handleCreateFolder = async (name: string, parentPath: string, parentFolderId: string) => {
    try {
      const created = await adapterRef.current.createFolder(
        name,
        parentFolderId || rootFolderId,
        parentPath
      );
      setFolders((prev) => (prev.some((f) => f.id === created.id) ? prev : [...prev, created]));
      pushToast(`Created folder “${created.path}”`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create folder', 'error');
    }
  };

  const handleOpenToday = useCallback(async () => {
    const today = getTodayIsoDate();
    const existing = notes.find((n) => normalizeLinkKey(n.title) === normalizeLinkKey(today));
    if (existing) {
      await activateNote(existing);
      return;
    }

    try {
      let journalsFolder = folders.find((f) => f.path.toLowerCase() === 'journals');
      if (!journalsFolder) {
        journalsFolder = await adapterRef.current.createFolder('journals', rootFolderId, '');
        setFolders((prev) => [...prev, journalsFolder!]);
      }
      await handleCreateNote(
        today,
        journalsFolder.path,
        journalsFolder.id,
        createDailyNoteTemplate(today)
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not open daily journal', 'error');
    }
  }, [notes, folders, rootFolderId, activateNote, handleCreateNote, pushToast]);

  const handleRenameNote = async (note: NoteItem, newTitle: string) => {
    try {
      const res = await adapterRef.current.renameNote(note.id, newTitle);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === note.id
            ? { ...n, name: res.name, title: res.title, modifiedTime: res.modifiedTime }
            : n
        )
      );
      pushToast(`Renamed to “${res.name}”`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Rename failed', 'error');
    }
  };

  const handleDuplicateNote = async (note: NoteItem) => {
    let body = contentMap[note.id] ?? note.content;
    if (body === undefined) {
      try {
        const res = await adapterRef.current.readNote(note.id);
        body = res.content;
      } catch {
        body = `# ${note.title}\n\n`;
      }
    }
    await handleCreateNote(`${note.title} Copy`, note.folderPath, note.parentId, body);
  };

  const handleDeleteNote = async (note: NoteItem) => {
    try {
      await adapterRef.current.deleteNote(note.id);
      clearDraft(vaultKey, note.id);
      const remaining = notes.filter((n) => n.id !== note.id);
      setNotes(remaining);
      setOpenTabIds((prev) => prev.filter((id) => id !== note.id));
      if (activeNoteId === note.id) {
        const nextActive =
          openTabIds.find((id) => id !== note.id) ?? remaining[0]?.id ?? null;
        setActiveNoteId(nextActive);
      }
      pushToast(`Removed “${note.name}”`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleTogglePin = (noteId: string) => {
    setPinnedIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      savePinnedIds(vaultKey, Array.from(next));
      return next;
    });
  };

  const handleFollowWikiLink = useCallback(
    async (targetTitle: string) => {
      const key = normalizeLinkKey(targetTitle);
      const found = notes.find((n) => normalizeLinkKey(n.title) === key);
      if (found) {
        await activateNote(found);
      } else {
        await handleCreateNote(targetTitle, '', rootFolderId, `# ${targetTitle}\n\n- `);
      }
    },
    [notes, rootFolderId, activateNote, handleCreateNote]
  );

  const handleSelectTag = (tag: string) => {
    setQuickSwitcherQuery(`#${tag}`);
    setQuickSwitcherOpen(true);
  };

  const handleDownloadNote = async (note: NoteItem) => {
    let text = contentMap[note.id] ?? note.content;
    if (text === undefined) {
      try {
        const res = await adapterRef.current.readNote(note.id);
        text = res.content;
      } catch {
        text = '';
      }
    }
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = note.name;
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

  const handleIndexAllDriveNotes = async () => {
    const unloaded = notes.filter((n) => contentMap[n.id] === undefined);
    if (unloaded.length === 0) return;
    setIsIndexing(true);
    try {
      const batch = unloaded.slice(0, 60);
      const loadedPairs: Array<[string, string]> = [];
      for (const n of batch) {
        const { content } = await adapterRef.current.readNote(n.id);
        loadedPairs.push([n.id, content]);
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
      pushToast(`Indexed ${loadedPairs.length} notes for backlinks & graph`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed indexing notes', 'error');
    } finally {
      setIsIndexing(false);
    }
  };

  const handleUploadImages = useCallback(
    async (files: File[]): Promise<Array<{ name: string; assetPath: string }>> => {
      setIsUploadingImage(true);
      const uploaded: Array<{ name: string; assetPath: string }> = [];
      try {
        for (const file of files) {
          const result = await adapterRef.current.uploadAsset(file);
          setAssetUrlMap((prev) => ({ ...prev, [result.assetPath]: result.previewUrl }));
          uploaded.push({ name: result.name, assetPath: result.assetPath });
        }
        if (uploaded.length > 0) {
          pushToast(
            adapterRef.current.mode === 'drive'
              ? `Uploaded ${uploaded.length} image${uploaded.length > 1 ? 's' : ''} to DriveNotes/assets/`
              : `Saved ${uploaded.length} image${uploaded.length > 1 ? 's' : ''} locally`,
            'success'
          );
        }
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          setIsDriveConnected(false);
          pushToast('Google session expired — reconnect Drive to upload images.', 'error');
        } else {
          pushToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
        }
      } finally {
        setIsUploadingImage(false);
      }
      return uploaded;
    },
    [pushToast]
  );

  // Resolve any private vault images (assets/...) referenced in the active note
  useEffect(() => {
    const assetPaths = extractAssetPaths(activeContent);
    const missing = assetPaths.filter((p) => !assetUrlMap[p]);
    if (missing.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const path of missing) {
        try {
          const url = await adapterRef.current.resolveAssetUrl(path);
          if (!cancelled && url) {
            setAssetUrlMap((prev) => ({ ...prev, [path]: url }));
          }
        } catch {
          // Ignore individual asset resolution errors cleanly
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeContent, assetUrlMap, isDriveConnected]);

  const handleRunCommand = (commandId: string) => {
    if (commandId === 'today') void handleOpenToday();
    else if (commandId === 'graph') setGraphOpen(true);
    else if (commandId === 'save') void handleSave(false);
    else if (commandId === 'sidebar') setLeftSidebarOpen((o) => !o);
    else if (commandId === 'theme') setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
    else if (commandId === 'settings') {
      setConnectError(null);
      setSettingsOpen(true);
    }
  };

  // Global Obsidian/Logseq shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave(false);
      } else if (mod && e.key.toLowerCase() === 'k') {
        const active = document.activeElement;
        if (
          active instanceof HTMLTextAreaElement &&
          active.selectionStart !== active.selectionEnd
        ) {
          // Let MarkdownEditor wrap the selected word/text into a [label](url) link
          return;
        }
        e.preventDefault();
        setQuickSwitcherQuery('');
        setQuickSwitcherOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickSwitcherQuery('');
        setQuickSwitcherOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGraphOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setViewMode((m) => (m === 'preview' ? 'edit' : 'preview'));
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setLeftSidebarOpen((o) => !o);
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        void handleOpenToday();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, handleOpenToday]);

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

  const showQuickDriveConnect =
    Boolean(config.googleClientId) && !isDriveConnected;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
        {/* Obsidian-style Left Activity Ribbon */}
        <ActivityRibbon
          sidebarOpen={leftSidebarOpen}
          theme={theme}
          mode={config.mode}
          isDriveConnected={isDriveConnected}
          onToggleSidebar={() => setLeftSidebarOpen((o) => !o)}
          onOpenQuickSwitcher={() => {
            setQuickSwitcherQuery('');
            setQuickSwitcherOpen(true);
          }}
          onOpenToday={() => void handleOpenToday()}
          onOpenGraph={() => setGraphOpen(true)}
          onCreateNote={() => setNewNoteModal({ open: true, folderPath: '' })}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenSettings={() => {
            setConnectError(null);
            setSettingsOpen(true);
          }}
        />

        {/* Collapsible Vault Explorer Sidebar */}
        <Sidebar
          mode={config.mode}
          vaultName={vaultName}
          folders={folders}
          notes={notes}
          pinnedIds={pinnedIds}
          activeNoteId={activeNoteId}
          dirtyNoteIds={dirtyNoteIds}
          isConnected={isDriveConnected}
          isRefreshing={isRefreshing}
          desktopOpen={leftSidebarOpen}
          mobileOpen={mobileSidebarOpen}
          rootFolderId={rootFolderId}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSelectNote={(id) => {
            const target = notes.find((n) => n.id === id);
            if (target) void activateNote(target);
          }}
          onOpenToday={() => void handleOpenToday()}
          onRequestNewNote={(folderPath) => setNewNoteModal({ open: true, folderPath })}
          onRequestNewFolder={(parentPath, parentId) =>
            setNewFolderModal({ open: true, parentPath, parentId })
          }
          onTogglePin={handleTogglePin}
          onRequestRenameNote={(n) => setRenameTarget(n)}
          onDuplicateNote={(n) => void handleDuplicateNote(n)}
          onDownloadNote={(n) => void handleDownloadNote(n)}
          onRequestDeleteNote={(n) => setDeleteTarget(n)}
          onRefresh={() => void loadVault(activeNoteId ?? undefined)}
          onOpenSettings={() => {
            setConnectError(null);
            setSettingsOpen(true);
          }}
          onOpenQuickSwitcher={() => {
            setQuickSwitcherQuery('');
            setQuickSwitcherOpen(true);
          }}
        />

        {/* Main Workspace */}
        <main className="flex min-w-0 flex-1 flex-col h-full overflow-hidden">
          {/* Obsidian-style Multi-Tab Strip + Action Bar */}
          <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-sidebar px-2 select-none">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden shrink-0"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open sidebar"
              >
                <Menu className="h-4 w-4" />
              </Button>

              {/* Back / Forward note history */}
              <div className="hidden sm:flex items-center shrink-0 mr-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleNavBack}
                  disabled={!canGoBack}
                  title="Navigate back"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleNavForward}
                  disabled={!canGoForward}
                  title="Navigate forward"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>

              {/* Open Note Tabs */}
              <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                {openTabs.map((tab) => {
                  const isActive = tab.id === activeNoteId;
                  const isDirty = dirtyNoteIds.has(tab.id);
                  return (
                    <div
                      key={tab.id}
                      onClick={() => void activateNote(tab)}
                      onAuxClick={(e) => {
                        if (e.button === 1) handleCloseTab(tab.id, e);
                      }}
                      className={cn(
                        'group flex h-7 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors cursor-pointer',
                        isActive
                          ? 'border-border bg-background text-foreground font-medium shadow-2xs'
                          : 'border-transparent bg-transparent text-muted-foreground hover:bg-accent/70 hover:text-foreground'
                      )}
                    >
                      <FileText className="h-3 w-3 shrink-0 opacity-70" />
                      <span className="truncate">{tab.title}</span>
                      {isDirty && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                          title="Unsaved changes"
                        />
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleCloseTab(tab.id, e)}
                        aria-label={`Close ${tab.title}`}
                        className="ml-0.5 rounded p-0.5 opacity-0 transition-opacity hover:bg-muted group-hover:opacity-100 cursor-pointer"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  onClick={() => setNewNoteModal({ open: true, folderPath: '' })}
                  title="New note tab"
                >
                  <FilePlus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex shrink-0 items-center gap-1.5">
              {showQuickDriveConnect && (
                <Button
                  variant="soft"
                  size="sm"
                  disabled={isConnectingDrive}
                  onClick={() => void handleConnectDrive(config)}
                  title="Sign in to reconnect your Google Drive folder"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {isConnectingDrive ? 'Connecting…' : 'Sign in to Drive'}
                  </span>
                </Button>
              )}

              {activeNote && (
                <>
                  {/* Edit / Split / Preview segmented control */}
                  <div
                    className="inline-flex items-center rounded-md border border-border bg-background p-0.5"
                    role="group"
                    aria-label="View mode"
                  >
                    <button
                      type="button"
                      onClick={() => setViewMode('edit')}
                      title="Edit mode (Ctrl+E)"
                      className={cn(
                        'flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer',
                        viewMode === 'edit'
                          ? 'bg-primary/15 text-primary'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Edit3 className="h-3 w-3" />
                      <span className="hidden xl:inline">Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('split')}
                      title="Split Edit & Preview"
                      className={cn(
                        'hidden lg:flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer',
                        viewMode === 'split'
                          ? 'bg-primary/15 text-primary'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Columns2 className="h-3 w-3" />
                      <span className="hidden xl:inline">Split</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      title="Reading / Preview mode (Ctrl+E)"
                      className={cn(
                        'flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer',
                        viewMode === 'preview'
                          ? 'bg-primary/15 text-primary'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Eye className="h-3 w-3" />
                      <span className="hidden xl:inline">Preview</span>
                    </button>
                  </div>

                  {/* Pin current note */}
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(pinnedIds.has(activeNote.id) && 'text-amber-500')}
                    onClick={() => handleTogglePin(activeNote.id)}
                    title={pinnedIds.has(activeNote.id) ? 'Unpin note' : 'Pin note to sidebar'}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </Button>

                  {/* Explicit Manual Save Button */}
                  {authExpiredPendingSave ? (
                    <Button variant="warning" size="sm" onClick={() => void handleReconnectAndSave()}>
                      <AlertCircle className="h-3.5 w-3.5" />
                      <span>Reconnect &amp; Save</span>
                    </Button>
                  ) : (
                    <Button
                      variant={isActiveDirty ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => void handleSave(false)}
                      disabled={isSaving || !isActiveDirty}
                      title="Save note to vault (Ctrl+S)"
                      className={cn(!isActiveDirty && 'text-muted-foreground')}
                    >
                      {isActiveDirty ? (
                        <Save className="h-3.5 w-3.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                      <span>{isSaving ? 'Saving…' : isActiveDirty ? 'Save' : 'Saved'}</span>
                    </Button>
                  )}
                </>
              )}

              {/* Mobile-only quick buttons (since ribbon hides on mobile) */}
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                onClick={() => setGraphOpen(true)}
                title="Knowledge Graph"
              >
                <Network className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                title="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>

              {/* Right Context Inspector Toggle */}
              <Button
                variant="ghost"
                size="icon"
                className={cn('hidden lg:inline-flex', rightPanelOpen && 'bg-accent text-foreground')}
                onClick={() => setRightPanelOpen((o) => !o)}
                title="Toggle Backlinks & Outline panel"
              >
                <PanelRight className="h-4 w-4" />
              </Button>
            </div>
          </header>

          {/* Workspace Body */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {isLoadingNote ? (
              <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Loading note…
              </div>
            ) : activeNote ? (
              <MarkdownEditor
                note={activeNote}
                content={activeContent}
                viewMode={viewMode}
                allNotes={notes}
                backlinks={backlinks}
                existingNoteKeys={existingNoteKeys}
                assetUrlMap={assetUrlMap}
                isUploadingImage={isUploadingImage}
                scrollToHeading={scrollToHeading}
                onChange={handleContentChange}
                onInlineRename={(nextTitle) => handleRenameNote(activeNote, nextTitle)}
                onUploadImages={handleUploadImages}
                onSelectNote={(id) => {
                  const target = notes.find((n) => n.id === id);
                  if (target) void activateNote(target);
                }}
                onFollowWikiLink={(t) => void handleFollowWikiLink(t)}
                onSelectTag={handleSelectTag}
                onDownloadMarkdown={() => void handleDownloadNote(activeNote)}
              />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                  <FileText className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold">No note open</h2>
                  <p className="text-xs text-muted-foreground">
                    Jump to any note with <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Ctrl+K</kbd> or start today&apos;s journal.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Button onClick={() => void handleOpenToday()}>Open Today&apos;s Journal</Button>
                  <Button
                    variant="outline"
                    onClick={() => setNewNoteModal({ open: true, folderPath: '' })}
                  >
                    New Note
                  </Button>
                </div>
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
                if (target) void activateNote(target);
              }}
              onFollowWikiLink={(t) => void handleFollowWikiLink(t)}
              onSelectTag={handleSelectTag}
              onJumpToHeading={(slug) => {
                if (viewMode === 'edit') setViewMode('split');
                setScrollToHeading({ slug, nonce: Date.now() });
              }}
            />
          </div>
        </main>

        {/* Modals & Dialogs */}
        <QuickSwitcher
          open={quickSwitcherOpen}
          initialQuery={quickSwitcherQuery}
          notes={notes}
          contentMap={contentMap}
          onClose={() => setQuickSwitcherOpen(false)}
          onSelectNote={(id) => {
            const target = notes.find((n) => n.id === id);
            if (target) void activateNote(target);
          }}
          onCreateNoteByTitle={(title) =>
            void handleCreateNote(title, '', rootFolderId, `# ${title}\n\n- `)
          }
          onRunCommand={handleRunCommand}
        />

        <GraphViewModal
          open={graphOpen}
          notes={notes}
          contentMap={contentMap}
          activeNoteId={activeNoteId}
          onClose={() => setGraphOpen(false)}
          onSelectNote={(id) => {
            const target = notes.find((n) => n.id === id);
            if (target) void activateNote(target);
          }}
          onFollowWikiLink={(t) => void handleFollowWikiLink(t)}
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
            if (activeNote) void activateNote(activeNote, { forceReload: true, skipHistory: true });
          }}
          onSaveAsCopy={() => {
            if (!activeNote) return;
            const copyTitle = `${activeNote.title} (copy ${getTodayIsoDate()})`;
            const copyContent = contentMap[activeNote.id] ?? '';
            setConflictState(null);
            void handleCreateNote(copyTitle, activeNote.folderPath, activeNote.parentId, copyContent);
          }}
          onCancel={() => setConflictState(null)}
        />

        <NewNoteDialog
          open={newNoteModal.open}
          initialFolderPath={newNoteModal.folderPath}
          folders={folders}
          rootFolderId={rootFolderId}
          onClose={() => setNewNoteModal({ open: false, folderPath: '' })}
          onConfirm={(title, folderPath, parentId) =>
            void handleCreateNote(title, folderPath, parentId)
          }
        />

        <NewFolderDialog
          open={newFolderModal.open}
          onClose={() => setNewFolderModal({ open: false, parentPath: '', parentId: '' })}
          onConfirm={(name) =>
            void handleCreateFolder(name, newFolderModal.parentPath, newFolderModal.parentId)
          }
        />

        <RenameNoteDialog
          note={renameTarget}
          onClose={() => setRenameTarget(null)}
          onConfirm={(note, nextTitle) => void handleRenameNote(note, nextTitle)}
        />

        <DeleteNoteDialog
          note={deleteTarget}
          mode={config.mode}
          onClose={() => setDeleteTarget(null)}
          onConfirm={(note) => void handleDeleteNote(note)}
        />

        {/* Toast Stack */}
        <div className="fixed bottom-9 right-4 z-60 flex flex-col gap-2 pointer-events-none" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                'pointer-events-auto rounded-lg border bg-popover px-3.5 py-2 text-xs font-medium shadow-xl animate-fade-in',
                t.kind === 'success' && 'border-emerald-500/45 text-foreground',
                t.kind === 'error' && 'border-destructive/50 text-destructive',
                t.kind === 'info' && 'border-border text-foreground'
              )}
            >
              {t.text}
            </div>
          ))}
        </div>
      </div>
    </TooltipProvider>
  );
};

export default App;
