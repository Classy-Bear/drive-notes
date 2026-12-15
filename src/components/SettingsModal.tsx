import React, { useState } from 'react';
import { Check, Cloud, Copy, Download, HardDrive, LogOut, X } from 'lucide-react';
import type { DriveScopeMode, VaultConfig } from '../types';

interface SettingsModalProps {
  open: boolean;
  config: VaultConfig;
  isDriveConnected: boolean;
  isConnecting: boolean;
  connectError: string | null;
  onClose: () => void;
  onConnectDrive: (nextConfig: VaultConfig) => void;
  onSwitchToLocal: () => void;
  onDisconnectDrive: () => void;
  onExportBackup: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  config,
  isDriveConnected,
  isConnecting,
  connectError,
  onClose,
  onConnectDrive,
  onSwitchToLocal,
  onDisconnectDrive,
  onExportBackup,
}) => {
  const [clientId, setClientId] = useState(config.googleClientId);
  const [folderName, setFolderName] = useState(config.driveFolderName || 'DriveNotes');
  const [folderId, setFolderId] = useState(config.driveFolderId || '');
  const [scope, setScope] = useState<DriveScopeMode>(config.driveScope || 'drive.file');
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://<user>.github.io';

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConnectDrive({
      mode: 'drive',
      googleClientId: clientId.trim(),
      driveFolderName: folderName.trim() || 'DriveNotes',
      driveFolderId: folderId.trim(),
      driveScope: scope,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <Cloud size={18} className="text-accent" />
            <h2>Vault & Google Drive Settings</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="mode-banner">
            <div>
              <strong>Current Vault:</strong>{' '}
              {config.mode === 'drive'
                ? isDriveConnected
                  ? `Google Drive (${config.driveFolderName || 'DriveNotes'})`
                  : 'Google Drive (Not signed in)'
                : 'Local Demo Vault (Browser storage)'}
            </div>
            <div className="mode-banner-actions">
              {config.mode === 'drive' && isDriveConnected && (
                <button type="button" className="btn-ghost-sm" onClick={onDisconnectDrive}>
                  <LogOut size={13} />
                  <span>Sign Out</span>
                </button>
              )}
              {config.mode === 'drive' && (
                <button type="button" className="btn-secondary-sm" onClick={onSwitchToLocal}>
                  <HardDrive size={13} />
                  <span>Use Local Vault</span>
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="settings-form">
            <label className="form-field">
              <span>Google OAuth Client ID</span>
              <input
                type="text"
                placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                required
              />
            </label>

            <div className="form-row-2">
              <label className="form-field">
                <span>Drive Folder Name</span>
                <input
                  type="text"
                  placeholder="DriveNotes"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                />
              </label>

              <label className="form-field">
                <span>Folder ID (optional)</span>
                <input
                  type="text"
                  placeholder="Leave blank to find/create by name"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                />
              </label>
            </div>

            <div className="form-field">
              <span>Google Drive Permission Scope</span>
              <div className="scope-options">
                <label className={`scope-card ${scope === 'drive.file' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'drive.file'}
                    onChange={() => setScope('drive.file')}
                  />
                  <div>
                    <strong>App-created files only (Recommended)</strong>
                    <p>Only accesses the folder & notes created by DriveNotes.</p>
                  </div>
                </label>

                <label className={`scope-card ${scope === 'drive' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'drive'}
                    onChange={() => setScope('drive')}
                  />
                  <div>
                    <strong>Existing Drive folder (Full Drive access)</strong>
                    <p>Needed only if opening an existing Obsidian/Logseq folder already on Drive.</p>
                  </div>
                </label>
              </div>
            </div>

            {connectError && <div className="error-box">{connectError}</div>}

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={isConnecting}>
                <Cloud size={15} />
                <span>{isConnecting ? 'Connecting…' : 'Sign in & Connect Google Drive'}</span>
              </button>
              <button type="button" className="btn-secondary" onClick={onExportBackup}>
                <Download size={15} />
                <span>Export Vault JSON</span>
              </button>
            </div>
          </form>

          <details className="setup-guide">
            <summary>How to get a free Google OAuth Client ID (2 minutes)</summary>
            <ol>
              <li>
                Open <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">Google Cloud Console</a> and create a new project.
              </li>
              <li>
                Go to <strong>APIs &amp; Services → Library</strong>, enable <strong>Google Drive API</strong>.
              </li>
              <li>
                Under <strong>Google Auth Platform → Audience</strong> (OAuth consent screen), choose <strong>External</strong>, leave it in <strong>Testing</strong>, and add your Gmail address as a <strong>Test user</strong>.
              </li>
              <li>
                Under <strong>Clients → Create Client → Web application</strong>, add this exact origin to <strong>Authorized JavaScript origins</strong>:
                <div className="origin-copy-row">
                  <code>{origin}</code>
                  <button type="button" className="btn-tiny" onClick={handleCopyOrigin}>
                    {copiedOrigin ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedOrigin ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </li>
              <li>Paste the generated Client ID above and click <strong>Sign in &amp; Connect Google Drive</strong>.</li>
            </ol>
          </details>
        </div>
      </div>
    </div>
  );
};
