import React, { useEffect, useState } from 'react';
import { FilePlus, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { FolderItem, NoteItem, VaultMode } from '@/types';

interface NewNoteDialogProps {
  open: boolean;
  initialFolderPath: string;
  folders: FolderItem[];
  rootFolderId: string;
  onClose: () => void;
  onConfirm: (title: string, folderPath: string, parentId: string) => void;
}

export const NewNoteDialog: React.FC<NewNoteDialogProps> = ({
  open,
  initialFolderPath,
  folders,
  rootFolderId,
  onClose,
  onConfirm,
}) => {
  const [title, setTitle] = useState('');
  const [folderPath, setFolderPath] = useState(initialFolderPath);

  useEffect(() => {
    if (open) {
      setTitle('');
      setFolderPath(initialFolderPath);
    }
  }, [open, initialFolderPath]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const matched = folders.find((f) => f.path === folderPath);
    onConfirm(clean, matched ? matched.path : '', matched ? matched.id : rootFolderId);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(420px,calc(100vw-2rem))] p-0">
        <DialogHeader>
          <DialogTitle>
            <FilePlus className="h-4 w-4 text-primary" />
            <span>New Note</span>
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="p-5 space-y-3 text-xs">
            <label className="block space-y-1.5">
              <span className="font-medium text-foreground">Note Title</span>
              <Input
                autoFocus
                placeholder="e.g. Meeting Notes"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1.5">
              <span className="font-medium text-foreground">Folder</span>
              <select
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                className="flex h-8 w-full rounded-md border border-border bg-background px-2.5 text-[13px] text-foreground outline-none focus:border-primary"
              >
                <option value="">/ (Vault root)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.path}>
                    {f.path}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Create Note</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface NewFolderDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (name: string) => void;
}

export const NewFolderDialog: React.FC<NewFolderDialogProps> = ({ open, onClose, onConfirm }) => {
  const [name, setName] = useState('');

  useEffect(() => {
    if (open) setName('');
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    onConfirm(clean);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(400px,calc(100vw-2rem))] p-0">
        <DialogHeader>
          <DialogTitle>
            <FolderPlus className="h-4 w-4 text-primary" />
            <span>New Folder</span>
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="p-5 text-xs">
            <label className="block space-y-1.5">
              <span className="font-medium text-foreground">Folder Name</span>
              <Input
                autoFocus
                placeholder="e.g. Projects"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Create Folder</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface RenameNoteDialogProps {
  note: NoteItem | null;
  onClose: () => void;
  onConfirm: (note: NoteItem, newTitle: string) => void;
}

export const RenameNoteDialog: React.FC<RenameNoteDialogProps> = ({ note, onClose, onConfirm }) => {
  const [title, setTitle] = useState('');

  useEffect(() => {
    if (note) setTitle(note.title);
  }, [note]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note) return;
    const clean = title.trim();
    if (!clean || clean === note.title) {
      onClose();
      return;
    }
    onConfirm(note, clean);
    onClose();
  };

  return (
    <Dialog open={!!note} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(400px,calc(100vw-2rem))] p-0">
        <DialogHeader>
          <DialogTitle>
            <Pencil className="h-4 w-4 text-primary" />
            <span>Rename Note</span>
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="p-5 text-xs">
            <label className="block space-y-1.5">
              <span className="font-medium text-foreground">New Title</span>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Rename</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface DeleteNoteDialogProps {
  note: NoteItem | null;
  mode: VaultMode;
  onClose: () => void;
  onConfirm: (note: NoteItem) => void;
}

export const DeleteNoteDialog: React.FC<DeleteNoteDialogProps> = ({
  note,
  mode,
  onClose,
  onConfirm,
}) => (
  <Dialog open={!!note} onOpenChange={(next) => !next && onClose()}>
    <DialogContent className="w-[min(400px,calc(100vw-2rem))] p-0">
      <DialogHeader>
        <DialogTitle>
          <Trash2 className="h-4 w-4 text-destructive" />
          <span>{mode === 'drive' ? 'Move Note to Drive Trash' : 'Delete Note'}</span>
        </DialogTitle>
        <DialogDescription>
          {mode === 'drive'
            ? `“${note?.name}” will be moved to your Google Drive Trash where you can still restore it later.`
            : `“${note?.name}” will be removed from your Local Demo Vault.`}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={() => {
            if (note) onConfirm(note);
            onClose();
          }}
        >
          {mode === 'drive' ? 'Move to Trash' : 'Delete'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
