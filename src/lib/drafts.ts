import type { VaultConfig, ThemeMode, EditorViewMode } from '../types';

const CONFIG_KEY = 'drivenotes:config:v1';
const DRAFT_PREFIX = 'drivenotes:draft:v1:';
const UI_PREFS_KEY = 'drivenotes:uiprefs:v1';
const PINNED_KEY = 'drivenotes:pinned:v1';

export const DEFAULT_CONFIG: VaultConfig = {
  mode: 'local',
  googleClientId: '',
  driveFolderName: 'DriveNotes',
  driveFolderId: '',
  driveScope: 'drive.file',
};

export function loadConfig(): VaultConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VaultConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(config: VaultConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

export interface UiPrefs {
  theme: ThemeMode;
  viewMode: EditorViewMode;
  leftSidebarOpen: boolean;
  rightPanelOpen: boolean;
}

export function loadUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) {
      return { theme: 'dark', viewMode: 'split', leftSidebarOpen: true, rightPanelOpen: true };
    }
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      viewMode: parsed.viewMode === 'edit' || parsed.viewMode === 'preview' ? parsed.viewMode : 'split',
      leftSidebarOpen: typeof parsed.leftSidebarOpen === 'boolean' ? parsed.leftSidebarOpen : true,
      rightPanelOpen: typeof parsed.rightPanelOpen === 'boolean' ? parsed.rightPanelOpen : true,
    };
  } catch {
    return { theme: 'dark', viewMode: 'split', leftSidebarOpen: true, rightPanelOpen: true };
  }
}

export function saveUiPrefs(prefs: UiPrefs): void {
  localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
}

export function loadPinnedIds(vaultKey: string): string[] {
  try {
    const raw = localStorage.getItem(`${PINNED_KEY}:${vaultKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function savePinnedIds(vaultKey: string, ids: string[]): void {
  try {
    localStorage.setItem(`${PINNED_KEY}:${vaultKey}`, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export interface StoredDraft {
  content: string;
  updatedAt: string;
}

export function loadDraft(vaultKey: string, noteId: string): StoredDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${vaultKey}:${noteId}`);
    if (!raw) return null;
    return JSON.parse(raw) as StoredDraft;
  } catch {
    return null;
  }
}

export function saveDraft(vaultKey: string, noteId: string, content: string): void {
  try {
    const payload: StoredDraft = { content, updatedAt: new Date().toISOString() };
    localStorage.setItem(`${DRAFT_PREFIX}${vaultKey}:${noteId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearDraft(vaultKey: string, noteId: string): void {
  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${vaultKey}:${noteId}`);
  } catch {
    // Ignore
  }
}
