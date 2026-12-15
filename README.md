# DriveNotes

An open-source, **pure static** Logseq & Obsidian–inspired Markdown note-taking web app backed by **Google Drive** — designed for free hosting on **GitHub Pages** with an explicit **Save** button (no fragile background real-time sync).

## Features
- **Plain `.md` files in Google Drive** — zero database, zero backend server, full file ownership.
- **Explicit Save (`Ctrl+S` / Save button)** — checks Drive's `modifiedTime` before writing so you never silently overwrite edits from another device (offers *Save as Copy*, *Overwrite*, or *Reload*).
- **Local Draft Safety** — unsaved edits are cached in `localStorage`; if your browser reloads or your 1-hour Google session expires, your typing is preserved and you can click **Reconnect & Save**.
- **Logseq + Obsidian Workflow**:
  - Daily Journals (`Today` / `Alt+D`) saved under `journals/YYYY-MM-DD.md`
  - Nested folders & file tree
  - Outliner editing (`Tab` / `Shift+Tab` indent/outdent, `Enter` continues bullets & checklists)
  - `[[wiki-links]]` with inline autocomplete and clickable creation of missing notes
  - Live **Backlinks (Linked Mentions)**, Outgoing Links, `#tags`, and Heading Outline
  - Interactive checkboxes in Preview mode
  - Quick Switcher (`Ctrl+K` / `Cmd+K`)
  - Dark & Light themes + mobile-friendly sidebar drawer
- **Instant Local Demo Mode** — works out of the box in browser storage before you connect Google Drive.

## Run Locally
```bash
npm install
npm run dev
```

## Deploy to GitHub Pages (Free)
1. Push this folder to a new GitHub repository (branch `main`).
2. In your GitHub repo, go to **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**.
3. Push to `main` (or trigger the workflow in **Actions**). Your site goes live at `https://<your-username>.github.io/<repo-name>/`.

## Connect Google Drive (2-Minute Setup)
Because DriveNotes is 100% static with no backend, your browser signs in directly with Google using your own free OAuth Client ID:

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. `DriveNotes`).
2. Go to **APIs & Services → Library**, search **Google Drive API**, and click **Enable**.
3. Go to **Google Auth Platform → Audience** (OAuth consent screen):
   - Choose **External**, keep the app in **Testing** (no Google app verification needed).
   - Add your Gmail address under **Test users**.
4. Go to **Clients → Create Client → Web application**:
   - Add your URL(s) under **Authorized JavaScript origins**:
     - `http://localhost:5173` (for local testing)
     - `https://<your-username>.github.io` (for GitHub Pages — origin only, no path)
5. Copy the **Client ID**, open DriveNotes → **Connect Google Drive**, paste it, and sign in.

### Permission Scopes
- **`drive.file` (Recommended default):** DriveNotes can only access the folder and `.md` files it creates.
- **`drive` (Optional):** Choose this in Settings only if you want to open an existing Obsidian/Logseq folder already stored in your Google Drive.
