import React from 'react';
import type { AppMode, ThemeMode, UpdateInfo } from '../types';

interface TitleBarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onClose: () => void;
  showLabels?: boolean;
  updateInfo?: UpdateInfo | null;
  installingUpdate?: boolean;
  onInstallUpdate?: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  mode,
  onModeChange,
  themeMode,
  onToggleTheme,
  onClose,
  showLabels = false,
  updateInfo,
  installingUpdate,
  onInstallUpdate,
}) => {
  const themeTitle =
    themeMode === 'auto'
      ? 'Toggle Theme (Auto)'
      : themeMode === 'light'
      ? 'Toggle Theme (Light)'
      : 'Toggle Theme (Dark)';

  return (
    <div className="window-drag-region">
      <div className="brand-title">
        <svg
          className="brand-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
        <span>Browser Picker</span>
      </div>

      <div className="mode-tabs">
        <button
          id="viewPickerBtn"
          type="button"
          className={`mode-tab ${mode === 'picker' ? 'active' : ''}`}
          title="Picker"
          onClick={() => onModeChange('picker')}
        >
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect width="7" height="7" x="3" y="3" rx="1.5" />
            <rect width="7" height="7" x="14" y="3" rx="1.5" />
            <rect width="7" height="7" x="14" y="14" rx="1.5" />
            <rect width="7" height="7" x="3" y="14" rx="1.5" />
          </svg>
          {showLabels && <span>Picker</span>}
        </button>
        <button
          id="viewManageBtn"
          type="button"
          className={`mode-tab ${mode === 'manage' ? 'active' : ''}`}
          title="Settings"
          onClick={() => onModeChange('manage')}
        >
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          {showLabels && <span>Settings</span>}
        </button>
      </div>

      <div className="window-controls">
        {updateInfo?.hasUpdate && (
          <button
            type="button"
            className="shadcn-btn shadcn-btn-primary"
            style={{ height: '24px', padding: '0 8px', fontSize: '11px' }}
            disabled={installingUpdate}
            title={`Update to v${updateInfo.latestVersion}`}
            onClick={onInstallUpdate}
          >
            {installingUpdate ? 'Updating...' : `Update v${updateInfo.latestVersion}`}
          </button>
        )}
        <button
          id="themeToggleBtn"
          type="button"
          className="icon-btn"
          title={themeTitle}
          onClick={onToggleTheme}
        >
          <svg
            id="themeIconSun"
            className="theme-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="5" />
            <line x1="12" y1="1" x2="12" y2="3" />
            <line x1="12" y1="21" x2="12" y2="23" />
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
            <line x1="1" y1="12" x2="3" y2="12" />
            <line x1="21" y1="12" x2="23" y2="12" />
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
          </svg>
        </button>

        <button
          id="closeBtn"
          type="button"
          className="close-btn"
          title="Close (Esc)"
          onClick={onClose}
        >
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  );
};
