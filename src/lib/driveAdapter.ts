import {
  AuthExpiredError,
  ConflictError,
  type DriveScopeMode,
  type FolderItem,
  type NoteItem,
  type VaultAdapter,
  type VaultListing,
} from '../types';
import { ensureMdExtension, stripMdExtension } from './markdown';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; expires_in?: number; error?: string; error_description?: string }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

function getScopeUrl(scopeMode: DriveScopeMode): string {
  return scopeMode === 'drive'
    ? 'https://www.googleapis.com/auth/drive'
    : 'https://www.googleapis.com/auth/drive.file';
}

export function requestGoogleAccessToken(
  clientId: string,
  scopeMode: DriveScopeMode,
  prompt: '' | 'consent' | 'select_account' = ''
): Promise<{ accessToken: string; expiresAt: number }> {
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(
        new Error(
          'Google Identity Services script has not loaded yet. Check your internet connection or ad blocker and try again.'
        )
      );
      return;
    }
    if (!clientId.trim()) {
      reject(new Error('Please enter your Google OAuth Client ID first.'));
      return;
    }

    const tokenClient = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: getScopeUrl(scopeMode),
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in was cancelled.'));
          return;
        }
        const expiresIn = resp.expires_in ?? 3500;
        resolve({
          accessToken: resp.access_token,
          expiresAt: Date.now() + (expiresIn - 60) * 1000,
        });
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google sign-in popup was closed or blocked.'));
      },
    });

    tokenClient.requestAccessToken({ prompt });
  });
}

interface DriveFileRecord {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  modifiedTime?: string;
  trashed?: boolean;
}

export class GoogleDriveAdapter implements VaultAdapter {
  readonly mode = 'drive' as const;
  private accessToken: string;
  private folderName: string;
  private rootFolderId: string;

  constructor(accessToken: string, folderName: string, rootFolderId = '') {
    this.accessToken = accessToken;
    this.folderName = folderName.trim() || 'DriveNotes';
    this.rootFolderId = rootFolderId.trim();
  }

  setAccessToken(token: string): void {
    this.accessToken = token;
  }

  getRootFolderId(): string {
    return this.rootFolderId;
  }

  private async fetchDrive(url: string, init: RequestInit = {}): Promise<Response> {
    if (!this.accessToken) {
      throw new AuthExpiredError('Not signed in to Google Drive.');
    }

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);

    const res = await fetch(url, { ...init, headers });
    if (res.status === 401) {
      throw new AuthExpiredError();
    }
    if (!res.ok) {
      let detail = `${res.status} ${res.statusText}`;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body.error?.message) detail = body.error.message;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(`Google Drive API error: ${detail}`);
    }
    return res;
  }

  private async ensureRootFolder(): Promise<{ id: string; name: string }> {
    if (this.rootFolderId) {
      try {
        const res = await this.fetchDrive(
          `${DRIVE_API}/files/${encodeURIComponent(this.rootFolderId)}?fields=id,name,mimeType,trashed`
        );
        const folder = (await res.json()) as DriveFileRecord;
        if (folder.id && !folder.trashed && folder.mimeType === FOLDER_MIME) {
          this.folderName = folder.name;
          return { id: folder.id, name: folder.name };
        }
      } catch (err) {
        if (err instanceof AuthExpiredError) throw err;
        // Fall through to search by name
      }
    }

    const escaped = this.folderName.replace(/'/g, "\\'");
    const q = `name = '${escaped}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
    const searchUrl = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&orderBy=modifiedTime desc`;
    const res = await this.fetchDrive(searchUrl);
    const data = (await res.json()) as { files?: DriveFileRecord[] };

    if (data.files && data.files.length > 0) {
      this.rootFolderId = data.files[0].id;
      return { id: data.files[0].id, name: data.files[0].name };
    }

    // Create the root folder if it does not exist yet
    const createRes = await this.fetchDrive(`${DRIVE_API}/files?fields=id,name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: this.folderName,
        mimeType: FOLDER_MIME,
      }),
    });
    const created = (await createRes.json()) as DriveFileRecord;
    this.rootFolderId = created.id;
    return { id: created.id, name: created.name };
  }

  private async listChildren(folderId: string): Promise<DriveFileRecord[]> {
    const all: DriveFileRecord[] = [];
    let pageToken = '';

    do {
      const q = `'${folderId}' in parents and trashed = false`;
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,name,mimeType,parents,modifiedTime)',
        pageSize: '200',
        orderBy: 'name',
      });
      if (pageToken) params.set('pageToken', pageToken);

      const res = await this.fetchDrive(`${DRIVE_API}/files?${params.toString()}`);
      const data = (await res.json()) as { files?: DriveFileRecord[]; nextPageToken?: string };
      if (data.files) all.push(...data.files);
      pageToken = data.nextPageToken ?? '';
    } while (pageToken);

    return all;
  }

  async listVault(): Promise<VaultListing> {
    const root = await this.ensureRootFolder();
    const folders: FolderItem[] = [];
    const notes: NoteItem[] = [];

    const walk = async (folderId: string, currentPath: string, depth: number): Promise<void> => {
      if (depth > 8) return;
      const children = await this.listChildren(folderId);
      const subfolders: FolderItem[] = [];

      for (const item of children) {
        if (item.mimeType === FOLDER_MIME) {
          if (item.name.startsWith('.')) continue;
          const nextPath = currentPath ? `${currentPath}/${item.name}` : item.name;
          const folder: FolderItem = {
            id: item.id,
            name: item.name,
            path: nextPath,
            parentId: folderId,
          };
          folders.push(folder);
          subfolders.push(folder);
        } else if (
          item.name.toLowerCase().endsWith('.md') ||
          item.mimeType === 'text/markdown' ||
          item.mimeType === 'text/plain'
        ) {
          if (!item.name.toLowerCase().endsWith('.md') && !item.name.toLowerCase().endsWith('.txt')) {
            continue;
          }
          notes.push({
            id: item.id,
            name: item.name,
            title: stripMdExtension(item.name),
            folderPath: currentPath,
            parentId: folderId,
            modifiedTime: item.modifiedTime ?? new Date().toISOString(),
          });
        }
      }

      await Promise.all(subfolders.map((sub) => walk(sub.id, sub.path, depth + 1)));
    };

    await walk(root.id, '', 0);

    return {
      rootFolderId: root.id,
      rootFolderName: root.name,
      folders,
      notes,
    };
  }

  async readNote(noteId: string): Promise<{ content: string; modifiedTime: string }> {
    const [metaRes, contentRes] = await Promise.all([
      this.fetchDrive(`${DRIVE_API}/files/${encodeURIComponent(noteId)}?fields=modifiedTime`),
      this.fetchDrive(`${DRIVE_API}/files/${encodeURIComponent(noteId)}?alt=media`),
    ]);
    const meta = (await metaRes.json()) as { modifiedTime?: string };
    const content = await contentRes.text();
    return {
      content,
      modifiedTime: meta.modifiedTime ?? new Date().toISOString(),
    };
  }

  async saveNote(
    noteId: string,
    content: string,
    options?: { expectedModifiedTime?: string; forceOverwrite?: boolean }
  ): Promise<{ modifiedTime: string }> {
    // Safety check before overwriting Drive: detect if modified remotely
    if (options?.expectedModifiedTime && !options?.forceOverwrite) {
      const metaRes = await this.fetchDrive(
        `${DRIVE_API}/files/${encodeURIComponent(noteId)}?fields=modifiedTime`
      );
      const meta = (await metaRes.json()) as { modifiedTime?: string };
      if (
        meta.modifiedTime &&
        new Date(meta.modifiedTime).getTime() > new Date(options.expectedModifiedTime).getTime() + 1000
      ) {
        throw new ConflictError(meta.modifiedTime);
      }
    }

    const res = await this.fetchDrive(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(noteId)}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'text/markdown; charset=UTF-8' },
        body: content,
      }
    );
    const updated = (await res.json()) as { modifiedTime?: string };
    return { modifiedTime: updated.modifiedTime ?? new Date().toISOString() };
  }

  async createNote(
    title: string,
    content: string,
    parentFolderId: string,
    folderPath: string
  ): Promise<NoteItem> {
    const name = ensureMdExtension(title);
    const parent = parentFolderId || (await this.ensureRootFolder()).id;

    const boundary = `drivenotes_${Date.now()}`;
    const metadata = JSON.stringify({
      name,
      mimeType: 'text/markdown',
      parents: [parent],
    });
    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadata,
      `--${boundary}`,
      'Content-Type: text/markdown; charset=UTF-8',
      '',
      content,
      `--${boundary}--`,
    ].join('\r\n');

    const res = await this.fetchDrive(
      `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,modifiedTime,parents`,
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    const created = (await res.json()) as DriveFileRecord;

    return {
      id: created.id,
      name: created.name,
      title: stripMdExtension(created.name),
      folderPath,
      parentId: parent,
      modifiedTime: created.modifiedTime ?? new Date().toISOString(),
      content,
    };
  }

  async createFolder(name: string, parentFolderId: string, parentPath: string): Promise<FolderItem> {
    const cleanName = name.trim().replace(/[\\/:"*?<>|]/g, '-');
    const parent = parentFolderId || (await this.ensureRootFolder()).id;
    const res = await this.fetchDrive(`${DRIVE_API}/files?fields=id,name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: cleanName,
        mimeType: FOLDER_MIME,
        parents: [parent],
      }),
    });
    const created = (await res.json()) as DriveFileRecord;
    return {
      id: created.id,
      name: created.name,
      path: parentPath ? `${parentPath}/${created.name}` : created.name,
      parentId: parent,
    };
  }

  async renameNote(
    noteId: string,
    newTitle: string
  ): Promise<{ name: string; title: string; modifiedTime: string }> {
    const name = ensureMdExtension(newTitle);
    const res = await this.fetchDrive(
      `${DRIVE_API}/files/${encodeURIComponent(noteId)}?fields=id,name,modifiedTime`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      }
    );
    const updated = (await res.json()) as DriveFileRecord;
    return {
      name: updated.name,
      title: stripMdExtension(updated.name),
      modifiedTime: updated.modifiedTime ?? new Date().toISOString(),
    };
  }

  async deleteNote(noteId: string): Promise<void> {
    // Move to Drive Trash instead of permanent deletion for safety
    await this.fetchDrive(`${DRIVE_API}/files/${encodeURIComponent(noteId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }
}
