import React, { useEffect, useState } from 'react';
import { Check, Cloud, Copy, Download, HardDrive, LogOut } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { DriveScopeMode, VaultConfig } from '@/types';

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

  useEffect(() => {
    if (open) {
      setClientId(config.googleClientId);
      setFolderName(config.driveFolderName || 'DriveNotes');
      setFolderId(config.driveFolderId || '');
      setScope(config.driveScope || 'drive.file');
    }
  }, [open, config]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://<user>.github.io';

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      // ignore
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
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="p-0">
        <DialogHeader>
          <DialogTitle>
            <Cloud className="h-4 w-4 text-primary" />
            <span>Vault &amp; Google Drive Settings</span>
          </DialogTitle>
          <DialogDescription>
            Store plain Markdown files privately in your own Google Drive with manual Save.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-4 text-xs">
          {/* Current status banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3">
            <div className="flex items-center gap-2">
              <span className="font-medium text-foreground">Current Vault:</span>
              {config.mode === 'drive' ? (
                <Badge variant={isDriveConnected ? 'success' : 'warning'}>
                  {isDriveConnected
                    ? `Drive · ${config.driveFolderName || 'DriveNotes'}`
                    : 'Drive · Not signed in'}
                </Badge>
              ) : (
                <Badge variant="secondary">Local Demo Vault</Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {config.mode === 'drive' && isDriveConnected && (
                <Button variant="ghost" size="sm" onClick={onDisconnectDrive}>
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </Button>
              )}
              {config.mode === 'drive' && (
                <Button variant="outline" size="sm" onClick={onSwitchToLocal}>
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>Local Vault</span>
                </Button>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <label className="block space-y-1.5">
              <span className="font-medium text-foreground">Google OAuth Client ID</span>
              <Input
                type="text"
                placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                required
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="font-medium text-foreground">Drive Folder Name</span>
                <Input
                  type="text"
                  placeholder="DriveNotes"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-medium text-foreground">Folder ID (optional)</span>
                <Input
                  type="text"
                  placeholder="Auto-find or create by name"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="font-medium text-foreground">Google Drive Permission Scope</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors',
                    scope === 'drive.file'
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-background hover:bg-accent/50'
                  )}
                >
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'drive.file'}
                    onChange={() => setScope('drive.file')}
                    className="mt-0.5 accent-primary"
                  />
                  <div>
                    <div className="font-semibold text-foreground">App-created files only</div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                      Recommended. Only accesses the DriveNotes folder &amp; notes this app creates.
                    </p>
                  </div>
                </label>

                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors',
                    scope === 'drive'
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-background hover:bg-accent/50'
                  )}
                >
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'drive'}
                    onChange={() => setScope('drive')}
                    className="mt-0.5 accent-primary"
                  />
                  <div>
                    <div className="font-semibold text-foreground">Existing Drive folder</div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                      Needed only to open an existing Obsidian/Logseq folder already on Drive.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {connectError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
                {connectError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" disabled={isConnecting}>
                <Cloud className="h-3.5 w-3.5" />
                <span>{isConnecting ? 'Connecting…' : 'Sign in & Connect Google Drive'}</span>
              </Button>
              <Button type="button" variant="outline" onClick={onExportBackup}>
                <Download className="h-3.5 w-3.5" />
                <span>Export Vault JSON</span>
              </Button>
            </div>
          </form>

          <details className="rounded-lg border border-border bg-background p-3">
            <summary className="cursor-pointer font-semibold text-primary">
              How to get a free Google OAuth Client ID (2 minutes)
            </summary>
            <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-muted-foreground leading-relaxed">
              <li>
                Open{' '}
                <a
                  href="https://console.cloud.google.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline"
                >
                  Google Cloud Console
                </a>{' '}
                and create a free project.
              </li>
              <li>
                Go to <strong className="text-foreground">APIs &amp; Services → Library</strong> and enable{' '}
                <strong className="text-foreground">Google Drive API</strong>.
              </li>
              <li>
                Under <strong className="text-foreground">Google Auth Platform → Audience</strong>, choose{' '}
                <strong className="text-foreground">External</strong>, keep it in{' '}
                <strong className="text-foreground">Testing</strong>, and add your Gmail under{' '}
                <strong className="text-foreground">Test users</strong>.
              </li>
              <li>
                Create a <strong className="text-foreground">Web application</strong> client and add this exact{' '}
                <strong className="text-foreground">Authorized JavaScript origin</strong>:
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="rounded bg-muted px-2 py-1 font-mono text-[11px] text-foreground">
                    {origin}
                  </code>
                  <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={handleCopyOrigin}>
                    {copiedOrigin ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedOrigin ? 'Copied' : 'Copy'}</span>
                  </Button>
                </div>
              </li>
            </ol>
          </details>
        </div>
      </DialogContent>
    </Dialog>
  );
};
