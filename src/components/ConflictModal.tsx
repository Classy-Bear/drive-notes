import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface ConflictModalProps {
  open: boolean;
  noteTitle: string;
  remoteModifiedTime: string;
  onOverwrite: () => void;
  onReloadRemote: () => void;
  onSaveAsCopy: () => void;
  onCancel: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  open,
  noteTitle,
  remoteModifiedTime,
  onOverwrite,
  onReloadRemote,
  onSaveAsCopy,
  onCancel,
}) => {
  const formatted = remoteModifiedTime ? new Date(remoteModifiedTime).toLocaleString() : '';

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="w-[min(440px,calc(100vw-2rem))] p-0">
        <DialogHeader>
          <DialogTitle>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span>Remote Change Detected</span>
          </DialogTitle>
          <DialogDescription>
            <strong>{noteTitle}.md</strong> was updated on Google Drive at <code>{formatted}</code> after you opened it here.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-2.5">
          <Button className="w-full" onClick={onSaveAsCopy}>
            Save My Edits as a New Copy (Safest)
          </Button>
          <Button variant="destructive" className="w-full" onClick={onOverwrite}>
            Overwrite Google Drive with My Version
          </Button>
          <Button variant="outline" className="w-full" onClick={onReloadRemote}>
            Discard My Edits &amp; Reload from Drive
          </Button>
          <Button variant="ghost" className="w-full" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
