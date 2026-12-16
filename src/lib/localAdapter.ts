import type { FolderItem, NoteItem, UploadedAsset, VaultAdapter, VaultListing } from '../types';
import { createDailyNoteTemplate, ensureMdExtension, getTodayIsoDate, stripMdExtension } from './markdown';

const LOCAL_STORAGE_KEY = 'drivenotes:local-vault:v1';

interface LocalVaultStore {
  rootFolderId: string;
  rootFolderName: string;
  folders: FolderItem[];
  notes: NoteItem[];
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function createInitialStore(): LocalVaultStore {
  const now = new Date().toISOString();
  const today = getTodayIsoDate();
  const rootId = 'local_root';
  const journalsId = 'folder_journals';
  const projectsId = 'folder_projects';

  return {
    rootFolderId: rootId,
    rootFolderName: 'Local Demo Vault',
    folders: [
      { id: journalsId, name: 'journals', path: 'journals', parentId: rootId },
      { id: projectsId, name: 'Projects', path: 'Projects', parentId: rootId },
    ],
    notes: [
      {
        id: 'note_welcome',
        name: 'Welcome.md',
        title: 'Welcome',
        folderPath: '',
        parentId: rootId,
        modifiedTime: now,
        content: `# Welcome to DriveNotes

> [!TIP] Obsidian + Logseq UX on Google Drive
> Plain \`.md\` files stored privately in your Google Drive, with multi-tabs, interactive Graph View (\`Ctrl+G\`), \`/\` slash commands, and an explicit **Save** button (\`Ctrl+S\`).

## Power Shortcuts
- **Toggle Todo**: Press \`Ctrl+Enter\` on any line — or click checkboxes and \`TODO\` badges right in Preview!
- **Outliner Move & Indent**: \`Tab\` / \`Shift+Tab\` indents bullets, \`Alt+↑\` / \`Alt+↓\` moves lines up or down.
- **Slash Commands**: Type \`/\` anywhere to insert callouts, todos, headings, tables, or today's date.
- **Wiki-Links & Graph**: Type \`[[\` to link notes like [[Google Drive Setup]] or [[${today}]], and press \`Ctrl+G\` for Knowledge Graph.
- **Command Palette**: Press \`Ctrl+K\` to jump to any note, search content, or run commands.
- **Focus Space**: Press \`Ctrl+\\\` to collapse the sidebar or \`Ctrl+E\` to switch Edit / Preview.

## Try Interactive Todos (Click in Preview!)
- [x] Explore the multi-tab Obsidian workspace
- [ ] Click this checkbox in Preview mode to toggle it
- TODO Try clicking this Logseq-style TODO badge #logseq
- [ ] Open [[Google Drive Setup]] and connect your Drive #setup #drive

## Related Notes
- [[Google Drive Setup]]
- [[Project Ideas]]
- [[${today}]]
`,
      },
      {
        id: 'note_drive_setup',
        name: 'Google Drive Setup.md',
        title: 'Google Drive Setup',
        folderPath: '',
        parentId: rootId,
        modifiedTime: now,
        content: `# Google Drive Setup

Because DriveNotes is a **100% static website** with no backend server, your browser talks directly to the Google Drive API using your own free Google Cloud OAuth Client ID.

## 4-Step Setup
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a free project (e.g. \`DriveNotes\`).
2. Go to **APIs & Services -> Library**, search for **Google Drive API**, and click **Enable**.
3. Go to **Google Auth Platform -> Audience** (or OAuth Consent Screen):
   - Choose **External** -> keep it in **Testing** mode (no Google review needed!).
   - Add your own Gmail address under **Test users**.
4. Go to **Clients -> Create Client -> Web application**:
   - Under **Authorized JavaScript origins**, add your site URL (for example \`http://localhost:5173\` for local dev and \`https://<your-username>.github.io\` for GitHub Pages).
   - Copy the **Client ID** and paste it into DriveNotes **Settings -> Connect Google Drive**.

## Scope Choice
- **Recommended (\`drive.file\`)**: DriveNotes only accesses the folder and Markdown files it creates — safest for privacy.
- **Existing Folder (\`drive\`)**: Use this only if you want to open an existing Obsidian/Logseq folder already sitting in your Google Drive.

Back to [[Welcome]] #setup #drive
`,
      },
      {
        id: 'note_today',
        name: `${today}.md`,
        title: today,
        folderPath: 'journals',
        parentId: journalsId,
        modifiedTime: now,
        content: createDailyNoteTemplate(today),
      },
      {
        id: 'note_projects',
        name: 'Project Ideas.md',
        title: 'Project Ideas',
        folderPath: 'Projects',
        parentId: projectsId,
        modifiedTime: now,
        content: `# Project Ideas

- Build a clean static notes site hosted on GitHub Pages
  - Store plain \`.md\` files in Google Drive
  - Keep a manual **Save** button so there are never background sync conflicts
  - Support \`[[wiki-links]]\`, backlinks, and daily journals
- Check [[Welcome]] and [[Google Drive Setup]] when ready to deploy #ideas #logseq
`,
      },
    ],
  };
}

function loadStore(): LocalVaultStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialStore();
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw) as LocalVaultStore;
  } catch {
    return createInitialStore();
  }
}

function persistStore(store: LocalVaultStore): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
}

export class LocalVaultAdapter implements VaultAdapter {
  readonly mode = 'local' as const;

  async listVault(): Promise<VaultListing> {
    const store = loadStore();
    return {
      rootFolderId: store.rootFolderId,
      rootFolderName: store.rootFolderName,
      folders: [...store.folders],
      notes: store.notes.map((n) => ({ ...n })),
    };
  }

  async readNote(noteId: string): Promise<{ content: string; modifiedTime: string }> {
    const store = loadStore();
    const note = store.notes.find((n) => n.id === noteId);
    if (!note) throw new Error('Note not found in local vault.');
    return { content: note.content ?? '', modifiedTime: note.modifiedTime };
  }

  async saveNote(noteId: string, content: string): Promise<{ modifiedTime: string }> {
    const store = loadStore();
    const note = store.notes.find((n) => n.id === noteId);
    if (!note) throw new Error('Note not found.');
    const modifiedTime = new Date().toISOString();
    note.content = content;
    note.modifiedTime = modifiedTime;
    persistStore(store);
    return { modifiedTime };
  }

  async createNote(
    title: string,
    content: string,
    parentFolderId: string,
    folderPath: string
  ): Promise<NoteItem> {
    const store = loadStore();
    const name = ensureMdExtension(title);
    const cleanTitle = stripMdExtension(name);
    const note: NoteItem = {
      id: makeId('note'),
      name,
      title: cleanTitle,
      folderPath,
      parentId: parentFolderId || store.rootFolderId,
      modifiedTime: new Date().toISOString(),
      content,
    };
    store.notes.push(note);
    persistStore(store);
    return { ...note };
  }

  async createFolder(name: string, parentFolderId: string, parentPath: string): Promise<FolderItem> {
    const store = loadStore();
    const cleanName = name.trim().replace(/[\\/:"*?<>|]/g, '-');
    const path = parentPath ? `${parentPath}/${cleanName}` : cleanName;
    const existing = store.folders.find((f) => f.path.toLowerCase() === path.toLowerCase());
    if (existing) return existing;

    const folder: FolderItem = {
      id: makeId('folder'),
      name: cleanName,
      path,
      parentId: parentFolderId || store.rootFolderId,
    };
    store.folders.push(folder);
    persistStore(store);
    return folder;
  }

  async renameNote(
    noteId: string,
    newTitle: string
  ): Promise<{ name: string; title: string; modifiedTime: string }> {
    const store = loadStore();
    const note = store.notes.find((n) => n.id === noteId);
    if (!note) throw new Error('Note not found.');
    note.name = ensureMdExtension(newTitle);
    note.title = stripMdExtension(note.name);
    note.modifiedTime = new Date().toISOString();
    persistStore(store);
    return { name: note.name, title: note.title, modifiedTime: note.modifiedTime };
  }

  async deleteNote(noteId: string): Promise<void> {
    const store = loadStore();
    store.notes = store.notes.filter((n) => n.id !== noteId);
    persistStore(store);
  }

  async uploadAsset(file: File): Promise<UploadedAsset> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

    const ext = file.name.includes('.')
      ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
      : `.${(file.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '')}`;
    const base = file.name
      ? file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32)
      : 'image';
    const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
    const name = `${base || 'image'}-${stamp}${ext}`;
    const assetPath = `assets/${name}`;

    try {
      localStorage.setItem(`drivenotes:local-asset:v1:${assetPath}`, dataUrl);
    } catch {
      throw new Error(
        'Image is too large for Local Demo Vault browser storage. Connect Google Drive to store full-size images.'
      );
    }

    return {
      id: makeId('asset'),
      name,
      assetPath,
      previewUrl: dataUrl,
    };
  }

  async resolveAssetUrl(assetPath: string): Promise<string | null> {
    const normalized = assetPath.replace(/^\.\//, '');
    return localStorage.getItem(`drivenotes:local-asset:v1:${normalized}`);
  }
}
