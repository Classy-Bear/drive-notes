import React from 'react';
import { AlertTriangle } from 'lucide-react';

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
  if (!open) return null;

  const formatted = new Date(remoteModifiedTime).toLocaleString();

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <AlertTriangle size={18} className="text-warn" />
            <h2>Remote Change Detected</h2>
          </div>
        </div>
        <div className="modal-body">
          <p>
            <strong>{noteTitle}.md</strong> was modified on Google Drive at{' '}
            <code>{formatted}</code> after you loaded it here.
          </p>
          <p className="text-muted">
            Because DriveNotes saves manually instead of overwriting silently, pick how you want to resolve this:
          </p>
        </div>
        <div className="modal-footer-stack">
          <button type="button" className="btn-primary" onClick={onSaveAsCopy}>
            Save My Edits as a New Copy (Safest)
          </button>
          <button type="button" className="btn-danger" onClick={onOverwrite}>
            Overwrite Google Drive with My Version
          </button>
          <button type="button" className="btn-secondary" onClick={onReloadRemote}>
            Discard My Edits & Reload from Drive
          </button>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
