import type { FolderItem, NoteItem, VaultAdapter, VaultListing } from '../types';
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

A lightweight, **open-source**, Logseq & Obsidian inspired Markdown workspace built to run as a pure static site (GitHub Pages) backed by **Google Drive** — with an explicit **Save** button instead of fragile real-time sync.

## Quick Highlights
- **Manual Save (\`Ctrl+S\`)**: Edit freely; hit **Save** when you want to write to Google Drive.
- **Draft Protection**: Unsaved edits stay cached in your browser so you never lose work if your tab reloads or your Google session expires.
- **Outliner-Friendly**: Press \`Tab\` / \`Shift+Tab\` on bullet lines to indent/outdent, and \`Enter\` to continue bullets or checklists.
- **Wiki-Links & Backlinks**: Type \`[[\` to autocomplete links like [[Google Drive Setup]] or [[${today}]].
- **Quick Switcher**: Press \`Ctrl+K\` (or \`Cmd+K\`) to search across notes and tags.

## Try Interactive Checklists
- [x] Explore the local demo vault
- [ ] Click a \`[[wiki-link]]\` in the Preview pane (try [[Google Drive Setup]])
- [ ] Press **Today** in the sidebar to open your daily journal
- [ ] Connect your Google Drive in **Settings** #setup #drive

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
}
