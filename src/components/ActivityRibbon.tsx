import React from 'react';
import {
  Calendar,
  Cloud,
  FilePlus,
  HardDrive,
  Moon,
  Network,
  PanelLeft,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { ThemeMode, VaultMode } from '@/types';

interface ActivityRibbonProps {
  sidebarOpen: boolean;
  theme: ThemeMode;
  mode: VaultMode;
  isDriveConnected: boolean;
  onToggleSidebar: () => void;
  onOpenQuickSwitcher: () => void;
  onOpenToday: () => void;
  onOpenGraph: () => void;
  onCreateNote: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

interface RibbonButtonProps {
  label: string;
  shortcut?: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

const RibbonButton: React.FC<RibbonButtonProps> = ({
  label,
  shortcut,
  active,
  onClick,
  children,
}) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
          'relative flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer',
          active && 'bg-primary/15 text-primary'
        )}
      >
        {children}
      </button>
    </TooltipTrigger>
    <TooltipContent side="right" className="flex items-center gap-2">
      <span>{label}</span>
      {shortcut && <span className="font-mono text-[10px] text-muted-foreground">{shortcut}</span>}
    </TooltipContent>
  </Tooltip>
);

export const ActivityRibbon: React.FC<ActivityRibbonProps> = ({
  sidebarOpen,
  theme,
  mode,
  isDriveConnected,
  onToggleSidebar,
  onOpenQuickSwitcher,
  onOpenToday,
  onOpenGraph,
  onCreateNote,
  onToggleTheme,
  onOpenSettings,
}) => {
  return (
    <aside
      aria-label="Workspace ribbon"
      className="hidden md:flex w-11 shrink-0 flex-col items-center justify-between border-r border-border bg-ribbon py-2.5 select-none z-20"
    >
      <div className="flex flex-col items-center gap-1.5">
        <RibbonButton
          label={sidebarOpen ? 'Hide Explorer' : 'Show Explorer'}
          shortcut="Ctrl+\"
          active={sidebarOpen}
          onClick={onToggleSidebar}
        >
          <PanelLeft className="h-[17px] w-[17px]" />
        </RibbonButton>

        <div className="my-1 h-px w-5 bg-border" />

        <RibbonButton label="Command Palette" shortcut="Ctrl+K" onClick={onOpenQuickSwitcher}>
          <Search className="h-[17px] w-[17px]" />
        </RibbonButton>

        <RibbonButton label="Today's Journal" shortcut="Alt+D" onClick={onOpenToday}>
          <Calendar className="h-[17px] w-[17px]" />
        </RibbonButton>

        <RibbonButton label="New Note" onClick={onCreateNote}>
          <FilePlus className="h-[17px] w-[17px]" />
        </RibbonButton>

        <RibbonButton label="Graph View" shortcut="Ctrl+G" onClick={onOpenGraph}>
          <Network className="h-[17px] w-[17px]" />
        </RibbonButton>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <RibbonButton
          label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? (
            <Sun className="h-[17px] w-[17px]" />
          ) : (
            <Moon className="h-[17px] w-[17px]" />
          )}
        </RibbonButton>

        <RibbonButton
          label={
            mode === 'drive'
              ? isDriveConnected
                ? 'Google Drive Connected'
                : 'Google Drive Disconnected'
              : 'Connect Google Drive'
          }
          onClick={onOpenSettings}
        >
          <span className="relative flex items-center justify-center">
            {mode === 'drive' ? (
              <Cloud className="h-[17px] w-[17px]" />
            ) : (
              <HardDrive className="h-[17px] w-[17px]" />
            )}
            <span
              className={cn(
                'absolute -right-1 -top-1 h-2 w-2 rounded-full ring-2 ring-ribbon',
                mode === 'drive'
                  ? isDriveConnected
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
                  : 'bg-muted-foreground/50'
              )}
            />
          </span>
        </RibbonButton>

        <RibbonButton label="Vault Settings" onClick={onOpenSettings}>
          <Settings className="h-[17px] w-[17px]" />
        </RibbonButton>
      </div>
    </aside>
  );
};
