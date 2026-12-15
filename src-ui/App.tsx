import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TitleBar } from './components/TitleBar';
import { LiquidGlassDefs } from './components/LiquidGlassDefs';
import { PickerView } from './components/PickerView';
import { ManageView } from './components/ManageView';
import { CreateProfileModal } from './components/CreateProfileModal';
import { readImageFileAsDataUrl } from './types';
import type {
  AppConfig,
  AppMode,
  BrowserCatalogItem,
  InstalledBrowser,
  ProfileItem,
  SortMode,
  ThemeMode,
  UpdateInfo,
} from './types';

export const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>('picker');
  const [targetUrl, setTargetUrl] = useState('');
  const [allProfiles, setAllProfiles] = useState<ProfileItem[]>([]);
  const [installedBrowsers, setInstalledBrowsers] = useState<InstalledBrowser[]>([]);
  const [browserCatalog, setBrowserCatalog] = useState<BrowserCatalogItem[]>([]);
  const [appConfig, setAppConfig] = useState<AppConfig>({
    hiddenProfileIds: [],
    rules: [],
    customBrowsers: [],
  });

  const [currentFilter, setCurrentFilter] = useState<string>('all');
  const [currentSort, setCurrentSort] = useState<SortMode>('default');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [themeMode, setThemeMode] = useState<ThemeMode>('auto');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [isInstalledMode, setIsInstalledMode] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [avatarModalProfile, setAvatarModalProfile] = useState<ProfileItem | null>(null);
  const [avatarDraftUrl, setAvatarDraftUrl] = useState('');
  const avatarFileRef = useRef<HTMLInputElement | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2400);
  }, []);

  useEffect(() => {
    if (!window.api) return;

    window.api.onInitData((data) => {
      setTargetUrl(data.url || '');
      setAllProfiles(data.profiles || []);
      setInstalledBrowsers(data.installedBrowsers || []);
      setBrowserCatalog(data.browserCatalog || []);
      setAppConfig(data.config || { hiddenProfileIds: [], rules: [], customBrowsers: [] });
      if (data.mode === 'manage') {
        setMode('manage');
      }
    });

    window.api.onProfilesUpdated((data) => {
      setAllProfiles(data.profiles || []);
      if (data.installedBrowsers) setInstalledBrowsers(data.installedBrowsers);
      if (data.browserCatalog) setBrowserCatalog(data.browserCatalog);
    });

    window.api.onUpdateAvailable?.((info) => {
      setUpdateInfo(info);
      if (info.hasUpdate) {
        showToast(`Update v${info.latestVersion} available!`);
      }
    });

    window.api.getAppVersion?.().then((res) => {
      if (res?.version) setAppVersion(res.version);
      setIsInstalledMode(Boolean(res?.isInstalled));
    });
  }, [showToast]);

  const refreshData = useCallback(async () => {
    if (!window.api?.refreshData) return;
    const refreshed = await window.api.refreshData();
    if (refreshed) {
      setAllProfiles(refreshed.profiles || []);
      setInstalledBrowsers(refreshed.installedBrowsers || []);
      setBrowserCatalog(refreshed.browserCatalog || []);
      if (refreshed.config) setAppConfig(refreshed.config);
    }
  }, []);

  const filteredProfiles = useMemo(() => {
    const hiddenSet = new Set(appConfig.hiddenProfileIds || []);
    let list = allProfiles.filter((p) => !hiddenSet.has(p.id));

    if (currentFilter !== 'all') {
      list = list.filter((p) => p.browserType === currentFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          (p.nickname || '').toLowerCase().includes(q) ||
          (p.displayName || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q) ||
          (p.browserName || '').toLowerCase().includes(q) ||
          (p.profileDir || '').toLowerCase().includes(q)
      );
    }

    if (currentSort === 'name-asc') {
      list = [...list].sort((a, b) => a.nickname.localeCompare(b.nickname));
    } else if (currentSort === 'name-desc') {
      list = [...list].sort((a, b) => b.nickname.localeCompare(a.nickname));
    } else if (currentSort === 'browser') {
      list = [...list].sort(
        (a, b) =>
          a.browserName.localeCompare(b.browserName) || a.nickname.localeCompare(b.nickname)
      );
    }

    return list;
  }, [allProfiles, appConfig.hiddenProfileIds, currentFilter, searchQuery, currentSort]);

  useEffect(() => {
    if (selectedIndex >= filteredProfiles.length) {
      setSelectedIndex(0);
    }
  }, [filteredProfiles.length, selectedIndex]);

  const handleFilterChange = useCallback((filter: string) => {
    setCurrentFilter(filter);
    setSelectedIndex(0);
  }, []);

  const handleSearchChange = useCallback((q: string) => {
    setSearchQuery(q);
    setSelectedIndex(0);
  }, []);

  const handleLaunchProfile = useCallback(
    (profileId: string) => {
      window.api?.launchProfile(profileId, targetUrl.trim());
    },
    [targetUrl]
  );

  const handleCopyUrl = useCallback(() => {
    window.api?.copyToClipboard(targetUrl.trim());
    showToast('URL Copied');
  }, [targetUrl, showToast]);

  const handleSaveConfig = useCallback((nextConfig: AppConfig) => {
    setAppConfig(nextConfig);
    window.api?.saveConfig(nextConfig);
  }, []);

  const handleRenameProfile = useCallback(
    async (profileId: string, newName: string) => {
      let targetBrowser = '';
      setAllProfiles((prev) =>
        prev.map((p) => {
          if (p.id === profileId) {
            targetBrowser = p.browserName;
            return { ...p, nickname: newName, displayName: newName };
          }
          return p;
        })
      );
      const res = await window.api.renameProfile(profileId, newName);
      if (res?.diskUpdated) {
        showToast(`Renamed in ${targetBrowser} & BrowserPicker!`);
      } else {
        showToast(`Renamed to "${newName}"`);
      }
    },
    [showToast]
  );

  const handleHideProfile = useCallback(
    (p: ProfileItem) => {
      setConfirmModal({
        title: `Hide "${p.nickname}"?`,
        description:
          'This profile will be hidden from the quick picker. You can re-enable it anytime in Settings → Profiles Visibility.',
        confirmLabel: 'Hide Profile',
        destructive: false,
        onConfirm: () => {
          const nextHidden = [...new Set([...(appConfig.hiddenProfileIds || []), p.id])];
          const nextConfig = { ...appConfig, hiddenProfileIds: nextHidden };
          setAppConfig(nextConfig);
          window.api?.saveConfig(nextConfig);
          showToast(`"${p.nickname}" hidden`);
        },
      });
    },
    [appConfig, showToast]
  );

  const handleDeleteProfile = useCallback(
    (p: ProfileItem) => {
      setConfirmModal({
        title: `Delete "${p.nickname}"?`,
        description: `This will remove "${p.nickname}" from ${p.browserName} and Browser Picker. This action cannot be undone.`,
        confirmLabel: 'Delete Profile',
        destructive: true,
        onConfirm: async () => {
          setAllProfiles((prev) => prev.filter((prof) => prof.id !== p.id));
          const res = await window.api.deleteProfile(p.id);
          if (res?.diskUpdated) {
            showToast(`Deleted from ${p.browserName} & BrowserPicker`);
          } else {
            showToast(`Profile "${p.nickname}" removed`);
          }
        },
      });
    },
    [showToast]
  );

  const handleSaveAvatarModal = useCallback(
    async (newAvatar: string) => {
      if (!avatarModalProfile) return;
      const targetId = avatarModalProfile.id;
      const trimmed = newAvatar.trim();
      await window.api.setProfileAvatar(targetId, trimmed);
      setAllProfiles((prev) =>
        prev.map((p) =>
          p.id === targetId ? { ...p, avatarBase64: trimmed || null } : p
        )
      );
      setAvatarModalProfile(null);
      showToast(trimmed ? 'Profile image updated' : 'Profile image reset');
    },
    [avatarModalProfile, showToast]
  );

  const handleCreateProfile = useCallback(
    async (data: {
      browserType: string;
      nickname: string;
      profileDir: string;
      avatarColor: string;
      avatarBase64?: string;
    }) => {
      const res = await window.api.createProfile(data);
      if (res?.createdItem) {
        setAllProfiles((prev) => [...prev, res.createdItem!]);
      }
      setCreateModalOpen(false);
      showToast(`Profile "${data.nickname}" created in browser & BrowserPicker!`);
    },
    [showToast]
  );

  const handleCheckForUpdates = useCallback(async () => {
    if (!window.api?.checkForUpdates || checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const info = await window.api.checkForUpdates();
      setUpdateInfo(info);
      if (info.error) {
        showToast(`Update check failed: ${info.error}`);
      } else if (info.hasUpdate) {
        showToast(`Update v${info.latestVersion} available!`);
      } else {
        showToast(`You're on the latest version (v${info.currentVersion})`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, [checkingUpdate, showToast]);

  const handleInstallUpdate = useCallback(async () => {
    if (!window.api?.installUpdate || !updateInfo?.downloadUrl || !updateInfo?.assetName || installingUpdate) {
      if (updateInfo?.releaseUrl) {
        window.api?.openInstallUrl(updateInfo.releaseUrl);
      }
      return;
    }
    setInstallingUpdate(true);
    showToast(`Downloading v${updateInfo.latestVersion} & verifying SHA-256...`);
    try {
      const res = await window.api.installUpdate(
        updateInfo.downloadUrl,
        updateInfo.assetName,
        updateInfo.sha256
      );
      if (!res?.success) {
        showToast(`Update failed: ${res?.error || 'Unknown error'}`);
        setInstallingUpdate(false);
      } else {
        showToast('Applying update & restarting...');
      }
    } catch (e) {
      showToast(`Update failed: ${String(e)}`);
      setInstallingUpdate(false);
    }
  }, [updateInfo, installingUpdate, showToast]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    if (themeMode === 'light') {
      root.classList.add('light');
    } else if (themeMode === 'dark') {
      root.classList.add('dark');
    }
  }, [themeMode]);

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      if (prev === 'auto') {
        showToast('Theme: Light');
        return 'light';
      }
      if (prev === 'light') {
        showToast('Theme: Dark');
        return 'dark';
      }
      showToast('Theme: System Auto');
      return 'auto';
    });
  }, [showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmModal) {
          setConfirmModal(null);
          return;
        }
        if (avatarModalProfile) {
          setAvatarModalProfile(null);
          return;
        }
        if (createModalOpen) {
          setCreateModalOpen(false);
          return;
        }
        e.preventDefault();
        window.api?.close();
        return;
      }

      if (createModalOpen || confirmModal || avatarModalProfile) return;

      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);
      if (isInput) {
        if (e.key === 'Enter' && target?.id === 'targetUrlInput') {
          const item = filteredProfiles[selectedIndex];
          if (item) handleLaunchProfile(item.id);
        }
        return;
      }

      if (mode === 'picker') {
        if (e.key === 'Enter') {
          e.preventDefault();
          const item = filteredProfiles[selectedIndex];
          if (item) handleLaunchProfile(item.id);
          return;
        }

        if (e.key >= '1' && e.key <= '9' && !e.ctrlKey && !e.altKey) {
          const targetIdx = parseInt(e.key, 10) - 1;
          const item = filteredProfiles[targetIdx];
          if (item) {
            e.preventDefault();
            handleLaunchProfile(item.id);
            return;
          }
        }

        if (e.key === 'c' || e.key === 'C') {
          e.preventDefault();
          handleCopyUrl();
          return;
        }

        if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          if (filteredProfiles.length === 0) return;
          const cols = Math.floor((gridRef.current?.clientWidth || 185) / 185) || 1;
          setSelectedIndex((prev) => {
            if (e.key === 'ArrowRight') return (prev + 1) % filteredProfiles.length;
            if (e.key === 'ArrowLeft')
              return (prev - 1 + filteredProfiles.length) % filteredProfiles.length;
            if (e.key === 'ArrowDown')
              return prev + cols < filteredProfiles.length ? prev + cols : prev;
            if (e.key === 'ArrowUp') return prev - cols >= 0 ? prev - cols : prev;
            return prev;
          });
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [
    createModalOpen,
    confirmModal,
    avatarModalProfile,
    filteredProfiles,
    selectedIndex,
    mode,
    handleLaunchProfile,
    handleCopyUrl,
  ]);

  return (
    <>
      <LiquidGlassDefs />
      <TitleBar
        mode={mode}
        onModeChange={setMode}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
        onClose={() => window.api?.close()}
        showLabels={Boolean(appConfig.showLabels)}
        updateInfo={updateInfo}
        installingUpdate={installingUpdate}
        onInstallUpdate={handleInstallUpdate}
      />

      <PickerView
        visible={mode === 'picker'}
        targetUrl={targetUrl}
        onTargetUrlChange={setTargetUrl}
        allProfiles={allProfiles}
        filteredProfiles={filteredProfiles}
        installedBrowsers={installedBrowsers}
        appConfig={appConfig}
        currentFilter={currentFilter}
        onFilterChange={handleFilterChange}
        currentSort={currentSort}
        onSortChange={setCurrentSort}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        selectedIndex={selectedIndex}
        onSelectIndex={setSelectedIndex}
        onLaunchProfile={handleLaunchProfile}
        onRenameProfile={handleRenameProfile}
        onChangeAvatar={(p) => {
          setAvatarModalProfile(p);
          setAvatarDraftUrl(p.avatarBase64 || '');
        }}
        onHideProfile={handleHideProfile}
        onDeleteProfile={handleDeleteProfile}
        onOpenCreateModal={() => setCreateModalOpen(true)}
        onCopyUrl={handleCopyUrl}
        showToast={showToast}
        gridRef={gridRef}
      />

      <ManageView
        visible={mode === 'manage'}
        allProfiles={allProfiles}
        installedBrowsers={installedBrowsers}
        browserCatalog={browserCatalog}
        appConfig={appConfig}
        onSaveConfig={handleSaveConfig}
        onRefreshData={refreshData}
        onRenameProfile={handleRenameProfile}
        onDeleteProfile={handleDeleteProfile}
        showToast={showToast}
        appVersion={appVersion}
        isInstalledMode={isInstalledMode}
        updateInfo={updateInfo}
        checkingUpdate={checkingUpdate}
        installingUpdate={installingUpdate}
        onCheckForUpdates={handleCheckForUpdates}
        onInstallUpdate={handleInstallUpdate}
      />

      <CreateProfileModal
        open={createModalOpen}
        installedBrowsers={installedBrowsers}
        allProfiles={allProfiles}
        onClose={() => setCreateModalOpen(false)}
        onCreate={handleCreateProfile}
        showToast={showToast}
      />

      {avatarModalProfile && (
        <div
          className="modal-backdrop"
          style={{ display: 'flex' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAvatarModalProfile(null);
          }}
        >
          <div className="modal-dialog" style={{ maxWidth: '430px' }}>
            <div className="modal-header">
              <div className="modal-title-row">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                <div>
                  <div className="modal-title">Change Profile Image</div>
                  <div className="modal-desc">{avatarModalProfile.nickname}</div>
                </div>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setAvatarModalProfile(null)}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className="modal-body">
              <div className="avatar-picker-row">
                <div
                  className="avatar-preview-circle"
                  style={{ backgroundColor: avatarModalProfile.initialColor }}
                >
                  {avatarDraftUrl.trim() ? (
                    <img src={avatarDraftUrl.trim()} alt="Preview" className="avatar-preview-img" />
                  ) : (
                    <span>{avatarModalProfile.initials}</span>
                  )}
                </div>
                <div className="avatar-picker-controls">
                  <label className="form-label">Upload Image or Paste URL</label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      ref={avatarFileRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await readImageFileAsDataUrl(file);
                          setAvatarDraftUrl(dataUrl);
                        } catch {
                          showToast('Could not load selected image');
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      className="shadcn-btn shadcn-btn-secondary"
                      style={{ flexShrink: 0 }}
                      onClick={() => avatarFileRef.current?.click()}
                    >
                      Upload...
                    </button>
                    <input
                      type="text"
                      className="shadcn-input"
                      placeholder="https://example.com/avatar.png"
                      value={avatarDraftUrl.startsWith('data:') ? '' : avatarDraftUrl}
                      onChange={(e) => setAvatarDraftUrl(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="shadcn-btn shadcn-btn-secondary"
                onClick={() => handleSaveAvatarModal('')}
              >
                Reset
              </button>
              <button
                type="button"
                className="shadcn-btn shadcn-btn-secondary"
                onClick={() => setAvatarModalProfile(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="shadcn-btn shadcn-btn-primary"
                onClick={() => handleSaveAvatarModal(avatarDraftUrl)}
              >
                Save Image
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmModal && (
        <div
          className="modal-backdrop"
          style={{ display: 'flex' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmModal(null);
          }}
        >
          <div className="modal-dialog" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <div className="modal-title-row">
                <div>
                  <div className="modal-title">{confirmModal.title}</div>
                  <div className="modal-desc" style={{ marginTop: '4px' }}>
                    {confirmModal.description}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setConfirmModal(null)}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="shadcn-btn shadcn-btn-secondary"
                onClick={() => setConfirmModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="shadcn-btn shadcn-btn-primary"
                style={
                  confirmModal.destructive
                    ? { backgroundColor: '#dc2626', color: '#fff', borderColor: '#dc2626' }
                    : undefined
                }
                onClick={async () => {
                  const action = confirmModal.onConfirm;
                  setConfirmModal(null);
                  await action();
                }}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      <div id="toast" className={`toast ${toastMsg ? 'show' : ''}`}>
        {toastMsg || ''}
      </div>
    </>
  );
};
