export type VaultMode = 'local' | 'drive';
export type DriveScopeMode = 'drive.file' | 'drive';
export type EditorViewMode = 'edit' | 'split' | 'preview';
export type ThemeMode = 'dark' | 'light';

export interface FolderItem {
  id: string;
  name: string;
  path: string;
  parentId: string;
}

export interface NoteItem {
  id: string;
  name: string;
  title: string;
  folderPath: string;
  parentId: string;
  modifiedTime: string;
  content?: string;
}

export interface VaultListing {
  rootFolderId: string;
  rootFolderName: string;
  folders: FolderItem[];
  notes: NoteItem[];
}

export interface VaultConfig {
  mode: VaultMode;
  googleClientId: string;
  driveFolderName: string;
  driveFolderId: string;
  driveScope: DriveScopeMode;
}

export interface BacklinkMatch {
  sourceNote: NoteItem;
  snippets: string[];
}

export interface HeadingItem {
  level: number;
  text: string;
  slug: string;
}

export class ConflictError extends Error {
  remoteModifiedTime: string;
  constructor(remoteModifiedTime: string) {
    super('File was modified remotely on Google Drive since you opened it.');
    this.name = 'ConflictError';
    this.remoteModifiedTime = remoteModifiedTime;
  }
}

export class AuthExpiredError extends Error {
  constructor(message = 'Google session expired. Reconnect to save your changes.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export interface UploadedAsset {
  id: string;
  name: string;
  assetPath: string;
  previewUrl: string;
}

export interface VaultAdapter {
  readonly mode: VaultMode;
  listVault(): Promise<VaultListing>;
  readNote(noteId: string): Promise<{ content: string; modifiedTime: string }>;
  saveNote(
    noteId: string,
    content: string,
    options?: { expectedModifiedTime?: string; forceOverwrite?: boolean }
  ): Promise<{ modifiedTime: string }>;
  createNote(
    title: string,
    content: string,
    parentFolderId: string,
    folderPath: string
  ): Promise<NoteItem>;
  createFolder(name: string, parentFolderId: string, parentPath: string): Promise<FolderItem>;
  renameNote(noteId: string, newTitle: string): Promise<{ name: string; title: string; modifiedTime: string }>;
  deleteNote(noteId: string): Promise<void>;
  uploadAsset(file: File): Promise<UploadedAsset>;
  resolveAssetUrl(assetPath: string): Promise<string | null>;
}
