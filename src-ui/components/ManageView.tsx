import React, { useEffect, useState } from 'react';
import type {
  AppConfig,
  BrowserCatalogItem,
  InstalledBrowser,
  ManageTab,
  ProfileItem,
  UpdateInfo,
} from '../types';

interface ManageViewProps {
  visible: boolean;
  allProfiles: ProfileItem[];
  installedBrowsers: InstalledBrowser[];
  browserCatalog: BrowserCatalogItem[];
  appConfig: AppConfig;
  onSaveConfig: (nextConfig: AppConfig) => void;
  onRefreshData: () => Promise<void>;
  onRenameProfile: (profileId: string, newName: string) => Promise<void>;
  onDeleteProfile: (profile: ProfileItem) => void;
  showToast: (msg: string) => void;
  appVersion: string;
  isInstalledMode: boolean;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  onCheckForUpdates: () => void;
  onInstallUpdate: () => void;
}

export const ManageView: React.FC<ManageViewProps> = ({
  visible,
  allProfiles,
  installedBrowsers,
  browserCatalog,
  appConfig,
  onSaveConfig,
  onRefreshData,
  onRenameProfile,
  onDeleteProfile,
  showToast,
  appVersion,
  isInstalledMode,
  updateInfo,
  checkingUpdate,
  installingUpdate,
  onCheckForUpdates,
  onInstallUpdate,
}) => {
  const [activeTab, setActiveTab] = useState<ManageTab>('profilesTab');
  const [cbName, setCbName] = useState('');
  const [cbType, setCbType] = useState('brave');
  const [cbExe, setCbExe] = useState('');
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRuleProfile, setNewRuleProfile] = useState('');
  const [cbTypeOpen, setCbTypeOpen] = useState(false);
  const [ruleProfileOpen, setRuleProfileOpen] = useState(false);
  const [visibilityView, setVisibilityView] = useState<'list' | 'grid'>('list');
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [regStatus, setRegStatus] = useState<'checking' | 'registered' | 'unregistered'>('checking');
  const manageContentRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (manageContentRef.current) {
      manageContentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'systemTab' && window.api?.checkRegistration) {
      setRegStatus('checking');
      window.api
        .checkRegistration()
        .then((res) => setRegStatus(res?.registered ? 'registered' : 'unregistered'))
        .catch(() => setRegStatus('unregistered'));
    }
  }, [activeTab, visible]);

  useEffect(() => {
    const closeMenus = () => {
      setCbTypeOpen(false);
      setRuleProfileOpen(false);
    };
    document.addEventListener('click', closeMenus);
    return () => document.removeEventListener('click', closeMenus);
  }, []);

  useEffect(() => {
    if (allProfiles.length > 0 && !allProfiles.some((p) => p.id === newRuleProfile)) {
      setNewRuleProfile(allProfiles[0]?.id ?? '');
    }
  }, [allProfiles, newRuleProfile]);

  const hiddenSet = new Set(appConfig.hiddenProfileIds || []);
  const selectedSet = new Set(selectedProfileIds);
  const visibleProfileCount = allProfiles.filter((p) => !hiddenSet.has(p.id)).length;
  const allSelected =
    allProfiles.length > 0 && allProfiles.every((p) => selectedSet.has(p.id));

  const toggleSelectOne = (id: string) => {
    setSelectedProfileIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = (checked: boolean) => {
    setSelectedProfileIds(checked ? allProfiles.map((p) => p.id) : []);
  };

  const handleShowAll = () => {
    onSaveConfig({ ...appConfig, hiddenProfileIds: [] });
    showToast('All profiles shown');
  };

  const handleHideAll = () => {
    onSaveConfig({ ...appConfig, hiddenProfileIds: allProfiles.map((p) => p.id) });
    showToast('All profiles hidden');
  };

  const handleShowSelected = () => {
    if (selectedProfileIds.length === 0) return;
    const nextHidden = (appConfig.hiddenProfileIds || []).filter((id) => !selectedSet.has(id));
    onSaveConfig({ ...appConfig, hiddenProfileIds: nextHidden });
    showToast(`Shown ${selectedProfileIds.length} selected profile(s)`);
    setSelectedProfileIds([]);
  };

  const handleHideSelected = () => {
    if (selectedProfileIds.length === 0) return;
    const nextHidden = [...new Set([...(appConfig.hiddenProfileIds || []), ...selectedProfileIds])];
    onSaveConfig({ ...appConfig, hiddenProfileIds: nextHidden });
    showToast(`Hidden ${selectedProfileIds.length} selected profile(s)`);
    setSelectedProfileIds([]);
  };

  const catalog: BrowserCatalogItem[] =
    browserCatalog.length > 0
      ? browserCatalog
      : installedBrowsers.map((b) => ({
          browserType: b.browserType,
          browserName: b.browserName,
          shortName: b.shortName,
          engine: b.engine,
          badgePng: b.badgePng,
          defaultColor: b.defaultColor,
          installed: true,
          exePath: b.exePath,
          profileCount: allProfiles.filter((p) => p.browserType === b.browserType).length,
          installUrl: null,
        }));

  const installedItems = catalog.filter((item) => item.installed);
  const availableItems = catalog.filter((item) => !item.installed);

  const handleToggleProfile = (profileId: string, checked: boolean) => {
    const currentHidden = new Set(appConfig.hiddenProfileIds || []);
    if (checked) {
      currentHidden.delete(profileId);
    } else {
      currentHidden.add(profileId);
    }
    onSaveConfig({
      ...appConfig,
      hiddenProfileIds: [...currentHidden],
    });
  };

  const handleBrowseExe = async () => {
    const filePath = await window.api.browseExe();
    if (filePath) {
      setCbExe(filePath);
      if (!cbName.trim()) {
        const base = (filePath.split(/[\\/]/).pop() || '').replace(/\.exe$/i, '');
        if (base) {
          setCbName(base.charAt(0).toUpperCase() + base.slice(1));
        }
      }
    }
  };

  const handleSaveCustomBrowser = async () => {
    const name = cbName.trim();
    const exePath = cbExe.trim();
    if (!name || !exePath) {
      showToast('Please enter both name and executable path');
      return;
    }

    const nextCustom = [
      ...(appConfig.customBrowsers || []),
      {
        id: `cb-${Date.now()}`,
        name,
        exePath,
        browserType: cbType,
        isChromium: cbType !== 'firefox',
        profiles: [
          {
            id: 'default',
            name: 'Default',
            profileDir: 'Default',
            launchArg: '--profile-directory="Default"',
          },
        ],
      },
    ];

    onSaveConfig({ ...appConfig, customBrowsers: nextCustom });
    setCbName('');
    setCbExe('');
    await onRefreshData();
    showToast('Custom browser added');
  };

  const handleDeleteCustomBrowser = async (idx: number) => {
    const nextCustom = [...(appConfig.customBrowsers || [])];
    nextCustom.splice(idx, 1);
    onSaveConfig({ ...appConfig, customBrowsers: nextCustom });
    await onRefreshData();
    showToast('Custom browser deleted');
  };

  const handleAddRule = () => {
    const pat = newRulePattern.trim();
    if (!pat) {
      showToast('Please enter a URL pattern');
      return;
    }
    const profId = newRuleProfile || allProfiles[0]?.id || '';
    const nextRules = [
      ...(appConfig.rules || []),
      {
        id: `rule-${Date.now()}`,
        pattern: pat,
        profileId: profId,
        enabled: true,
      },
    ];
    onSaveConfig({ ...appConfig, rules: nextRules });
    setNewRulePattern('');
    showToast('New routing rule added');
  };

  const handleDeleteRule = (idx: number) => {
    const nextRules = [...(appConfig.rules || [])];
    nextRules.splice(idx, 1);
    onSaveConfig({ ...appConfig, rules: nextRules });
    showToast('Rule deleted');
  };

  return (
    <div
      id="manageContainer"
      className="main-container"
      style={{ display: visible ? 'flex' : 'none' }}
    >
      <div className="manage-layout">
        {/* Sidebar Tabs */}
        <div className="manage-sidebar">
          <button
            type="button"
            className={`manage-nav-btn ${activeTab === 'profilesTab' ? 'active' : ''}`}
            onClick={() => setActiveTab('profilesTab')}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span>Profiles Visibility</span>
          </button>

          <button
            type="button"
            className={`manage-nav-btn ${activeTab === 'customBrowsersTab' ? 'active' : ''}`}
            onClick={() => setActiveTab('customBrowsersTab')}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="20" height="14" x="2" y="3" rx="2" />
              <line x1="8" x2="16" y1="21" y2="21" />
              <line x1="12" x2="12" y1="17" y2="21" />
            </svg>
            <span>Browsers &amp; Install</span>
          </button>

          <button
            type="button"
            className={`manage-nav-btn ${activeTab === 'rulesTab' ? 'active' : ''}`}
            onClick={() => setActiveTab('rulesTab')}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>Auto-Routing Rules</span>
          </button>

          <button
            type="button"
            className={`manage-nav-btn ${activeTab === 'systemTab' ? 'active' : ''}`}
            onClick={() => setActiveTab('systemTab')}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>System &amp; Defaults</span>
          </button>
        </div>

        {/* Tab Content Area */}
        <div className="manage-content" ref={manageContentRef}>
          {/* 1. Profiles Visibility Tab */}
          <div id="profilesTab" className={`tab-pane ${activeTab === 'profilesTab' ? 'active' : ''}`}>
            <div className="pane-header">
              <h2 className="pane-title">Profiles Visibility</h2>
              <p className="pane-desc">
                Choose which profiles show up in the quick picker. Turn off family/unused profiles
                to keep your picker ultra-focused.
              </p>
            </div>

            <div className="visibility-toolbar">
              <div className="visibility-toolbar-left">
                <label className="visibility-select-all" title="Select all profiles">
                  <input
                    type="checkbox"
                    className="visibility-checkbox"
                    checked={allSelected}
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                  />
                  <span className="visibility-count-text">
                    {selectedProfileIds.length > 0
                      ? `${selectedProfileIds.length} selected`
                      : `${visibleProfileCount}/${allProfiles.length} visible`}
                  </span>
                </label>

                <button
                  type="button"
                  className="shadcn-btn shadcn-btn-secondary visibility-btn"
                  onClick={handleShowAll}
                >
                  Show All
                </button>
                <button
                  type="button"
                  className="shadcn-btn shadcn-btn-secondary visibility-btn"
                  onClick={handleHideAll}
                >
                  Hide All
                </button>

                {selectedProfileIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="shadcn-btn shadcn-btn-primary visibility-btn"
                      onClick={handleShowSelected}
                    >
                      Show Selected ({selectedProfileIds.length})
                    </button>
                    <button
                      type="button"
                      className="shadcn-btn shadcn-btn-secondary visibility-btn"
                      onClick={handleHideSelected}
                    >
                      Hide Selected ({selectedProfileIds.length})
                    </button>
                  </>
                )}
              </div>

              <div className="view-mode-toggle" role="group" aria-label="View mode">
                <button
                  type="button"
                  className={`view-mode-btn ${visibilityView === 'list' ? 'active' : ''}`}
                  title="List View"
                  onClick={() => setVisibilityView('list')}
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="8" y1="6" x2="21" y2="6" />
                    <line x1="8" y1="12" x2="21" y2="12" />
                    <line x1="8" y1="18" x2="21" y2="18" />
                    <line x1="3" y1="6" x2="3.01" y2="6" />
                    <line x1="3" y1="12" x2="3.01" y2="12" />
                    <line x1="3" y1="18" x2="3.01" y2="18" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={`view-mode-btn ${visibilityView === 'grid' ? 'active' : ''}`}
                  title="Grid View"
                  onClick={() => setVisibilityView('grid')}
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                  </svg>
                </button>
              </div>
            </div>

            <div
              className={visibilityView === 'grid' ? 'profile-toggle-grid' : 'profile-toggle-list'}
              id="profileToggleList"
            >
              {allProfiles.map((p) => {
                const isVisible = !hiddenSet.has(p.id);
                const isSelected = selectedSet.has(p.id);
                return (
                  <div
                    key={p.id}
                    className={`toggle-item ${isSelected ? 'selected' : ''}`}
                  >
                    <div className="toggle-profile-info">
                      <input
                        type="checkbox"
                        className="visibility-checkbox"
                        checked={isSelected}
                        title={`Select ${p.nickname}`}
                        onChange={() => toggleSelectOne(p.id)}
                      />
                      <div className="toggle-avatar-wrap">
                        {p.avatarBase64 ? (
                          <img className="toggle-avatar" src={p.avatarBase64} alt={p.nickname} />
                        ) : (
                          <div className="toggle-initials" style={{ backgroundColor: p.initialColor }}>
                            {p.initials}
                          </div>
                        )}
                        <img src={p.badgePng} className="toggle-browser-badge" alt={p.browserName} />
                      </div>
                      <div className="toggle-text-wrap">
                        <div className="toggle-name">{p.nickname}</div>
                        <div className="toggle-sub">
                          {p.displayName || p.email || p.profileDir || 'Profile'}
                        </div>
                      </div>
                    </div>
                    <div className="toggle-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        className="card-action-btn edit-btn"
                        title="Rename Profile"
                        onClick={async () => {
                          const newName = prompt(
                            `Enter new name for profile "${p.nickname}":`,
                            p.nickname
                          );
                          if (newName && newName.trim() && newName.trim() !== p.nickname) {
                            await onRenameProfile(p.id, newName.trim());
                          }
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                          <path d="m15 5 4 4" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="card-action-btn delete-btn"
                        title="Delete Profile"
                        onClick={() => onDeleteProfile(p)}
                      >
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={isVisible}
                          onChange={(e) => handleToggleProfile(p.id, e.target.checked)}
                        />
                        <span className="slider"></span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Browsers & Install Directory Tab */}
          <div
            id="customBrowsersTab"
            className={`tab-pane ${activeTab === 'customBrowsersTab' ? 'active' : ''}`}
          >
            <div className="pane-header browser-pane-header">
              <div>
                <h2 className="pane-title">Browsers &amp; Install Links</h2>
                <p className="pane-desc">
                  Auto-detected installed browsers, direct install links for missing browsers, or
                  manual portable EXEs.
                </p>
              </div>
              <button
                type="button"
                id="rescanBrowsersBtn"
                className="shadcn-btn shadcn-btn-secondary"
                title="Rescan Windows for newly installed or uninstalled browsers"
                onClick={async () => {
                  await onRefreshData();
                  showToast(`Detected ${installedBrowsers.length} installed browser(s)`);
                }}
              >
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 16h5v5" />
                </svg>
                <span>Rescan</span>
              </button>
            </div>

            <div className="browser-catalog-section">
              <div className="browser-section-header">
                <span>Installed Browsers</span>
                <span className="tab-count" id="installedBrowsersCount">
                  {installedItems.length}
                </span>
              </div>
              <div className="rules-list" id="installedBrowsersList">
                {installedItems.length === 0 ? (
                  <div style={{ color: 'var(--muted-foreground)', fontSize: '13px', padding: '8px 0' }}>
                    No browsers detected.
                  </div>
                ) : (
                  installedItems.map((item) => {
                    const profLabel =
                      item.profileCount === 1 ? '1 profile' : `${item.profileCount} profiles`;
                    return (
                      <div key={item.browserType} className="browser-row">
                        <div className="browser-row-left">
                          <img src={item.badgePng} className="browser-row-icon" alt={item.browserName} />
                          <div className="browser-row-info">
                            <div className="browser-row-title">
                              <span>{item.browserName}</span>
                              <span className="browser-engine-pill">{item.engine}</span>
                              <span className="browser-engine-pill">{profLabel}</span>
                            </div>
                            <div className="browser-row-sub" title={item.exePath || ''}>
                              {item.exePath || ''}
                            </div>
                          </div>
                        </div>
                        <div className="browser-row-actions">
                          <span className="browser-status-badge installed">Installed</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="browser-catalog-section">
              <div className="browser-section-header">
                <span>Not Installed (Direct Install Links)</span>
                <span className="tab-count" id="availableBrowsersCount">
                  {availableItems.length}
                </span>
              </div>
              <div className="rules-list" id="availableBrowsersList">
                {availableItems.length === 0 ? (
                  <div style={{ color: 'var(--muted-foreground)', fontSize: '13px', padding: '8px 0' }}>
                    All supported browsers are installed!
                  </div>
                ) : (
                  availableItems.map((item) => {
                    const cleanHost = item.installUrl
                      ? item.installUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '')
                      : 'Official website';
                    return (
                      <div key={item.browserType} className="browser-row">
                        <div className="browser-row-left">
                          <img src={item.badgePng} className="browser-row-icon" alt={item.browserName} />
                          <div className="browser-row-info">
                            <div className="browser-row-title">
                              <span>{item.browserName}</span>
                              <span className="browser-engine-pill">{item.engine}</span>
                            </div>
                            <div className="browser-row-sub" title={item.installUrl || ''}>
                              {cleanHost}
                            </div>
                          </div>
                        </div>
                        <div className="browser-row-actions">
                          <button
                            type="button"
                            className="shadcn-btn shadcn-btn-primary install-link-btn"
                            title={`Open ${item.installUrl || ''}`}
                            onClick={() => {
                              if (item.installUrl) {
                                window.api.openInstallUrl(item.installUrl);
                                showToast(
                                  `Opening ${item.shortName || item.browserName} download page...`
                                );
                              }
                            }}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              width="12"
                              height="12"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                              <polyline points="7 10 12 15 17 10" />
                              <line x1="12" y1="15" x2="12" y2="3" />
                            </svg>
                            <span>Install</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="browser-catalog-section">
              <div className="browser-section-header">
                <span>Custom / Portable Browsers</span>
              </div>
              <div className="add-rule-card" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--foreground)' }}>
                  Add Portable or Custom Browser EXE
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    id="cbName"
                    className="shadcn-input"
                    placeholder="Browser Name (e.g. Comet, Helium, Portable Brave)"
                    value={cbName}
                    onChange={(e) => setCbName(e.target.value)}
                  />
                  <div
                    className={`custom-select cb-type-select ${cbTypeOpen ? 'open' : ''}`}
                    style={{ width: '165px', flexShrink: 0 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {(() => {
                      const cbOptions = [
                        { value: 'brave', label: 'Brave' },
                        { value: 'vivaldi', label: 'Vivaldi' },
                        { value: 'opera', label: 'Opera' },
                        { value: 'arc', label: 'Arc' },
                        { value: 'firefox', label: 'Firefox' },
                        { value: 'other', label: 'Other' },
                      ];
                      const getIcon = (val: string) =>
                        browserCatalog.find((b) => b.browserType === val)?.badgePng ||
                        (val === 'other' ? '' : `icons/${val}.png`);
                      const activeOpt = cbOptions.find((o) => o.value === cbType) || cbOptions[0]!;
                      const activeIcon = getIcon(activeOpt.value);
                      return (
                        <>
                          <button
                            type="button"
                            id="cbType"
                            className="custom-select-trigger"
                            onClick={() => {
                              setRuleProfileOpen(false);
                              setCbTypeOpen((prev) => !prev);
                            }}
                          >
                            <div className="custom-select-value">
                              {activeIcon ? (
                                <img src={activeIcon} className="select-item-icon" alt={activeOpt.label} />
                              ) : (
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                                  <circle cx="12" cy="12" r="10" />
                                  <line x1="2" y1="12" x2="22" y2="12" />
                                </svg>
                              )}
                              <span>{activeOpt.label}</span>
                            </div>
                            <svg className="select-chevron" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </button>
                          <div className="custom-select-menu">
                            {cbOptions.map((opt) => {
                              const icon = getIcon(opt.value);
                              return (
                                <div
                                  key={opt.value}
                                  className={`custom-select-option ${cbType === opt.value ? 'selected' : ''}`}
                                  onClick={() => {
                                    setCbType(opt.value);
                                    setCbTypeOpen(false);
                                  }}
                                >
                                  <div className="select-option-content">
                                    {icon ? (
                                      <img src={icon} className="select-item-icon" alt={opt.label} />
                                    ) : (
                                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                                        <circle cx="12" cy="12" r="10" />
                                        <line x1="2" y1="12" x2="22" y2="12" />
                                      </svg>
                                    )}
                                    <span>{opt.label}</span>
                                  </div>
                                  <svg className="check-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    id="cbExe"
                    className="shadcn-input"
                    placeholder="Executable Path (e.g. C:\...\browser.exe)"
                    value={cbExe}
                    onChange={(e) => setCbExe(e.target.value)}
                  />
                  <button
                    type="button"
                    id="cbBrowseBtn"
                    className="shadcn-btn shadcn-btn-secondary"
                    style={{ flexShrink: 0 }}
                    onClick={handleBrowseExe}
                  >
                    Browse...
                  </button>
                </div>
                <button
                  type="button"
                  id="cbSaveBtn"
                  className="shadcn-btn shadcn-btn-primary"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={handleSaveCustomBrowser}
                >
                  + Add Browser
                </button>
              </div>

              <div className="rules-list" id="customBrowsersList">
                {!appConfig.customBrowsers || appConfig.customBrowsers.length === 0 ? (
                  <div style={{ color: 'var(--muted-foreground)', fontSize: '13px', padding: '12px 0' }}>
                    No custom browsers added yet.
                  </div>
                ) : (
                  appConfig.customBrowsers.map((cb, idx) => (
                    <div key={cb.id || idx} className="rule-item">
                      <div>
                        <div className="rule-pattern">
                          {cb.name}{' '}
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 'normal',
                              color: 'var(--muted-foreground)',
                            }}
                          >
                            ({cb.browserType})
                          </span>
                        </div>
                        <div className="rule-target">{cb.exePath}</div>
                      </div>
                      <button
                        type="button"
                        className="delete-btn"
                        title="Delete Browser"
                        onClick={() => handleDeleteCustomBrowser(idx)}
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* 3. Auto-Routing Rules Tab */}
          <div id="rulesTab" className={`tab-pane ${activeTab === 'rulesTab' ? 'active' : ''}`}>
            <div className="pane-header">
              <h2 className="pane-title">Auto-Routing Rules</h2>
              <p className="pane-desc">
                Automatically route specific websites directly into a target browser profile without
                showing the picker.
              </p>
            </div>

            <div className="add-rule-card">
              <div className="add-rule-inputs">
                <input
                  type="text"
                  id="newRulePattern"
                  className="shadcn-input"
                  placeholder="URL Pattern (e.g. github.com, ppsu.ac.in, .pdf)"
                  value={newRulePattern}
                  onChange={(e) => setNewRulePattern(e.target.value)}
                />
                <div
                  className={`custom-select rule-select-custom ${ruleProfileOpen ? 'open' : ''}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {(() => {
                    const selectedProf =
                      allProfiles.find((p) => p.id === newRuleProfile) || allProfiles[0];
                    return (
                      <>
                        <button
                          type="button"
                          id="newRuleProfile"
                          className="custom-select-trigger"
                          onClick={() => {
                            setCbTypeOpen(false);
                            setRuleProfileOpen((prev) => !prev);
                          }}
                        >
                          <div className="custom-select-value">
                            {selectedProf ? (
                              <>
                                <img
                                  src={selectedProf.badgePng}
                                  className="select-item-icon"
                                  alt={selectedProf.browserName}
                                />
                                {selectedProf.avatarBase64 ? (
                                  <img
                                    src={selectedProf.avatarBase64}
                                    className="select-profile-avatar"
                                    alt={selectedProf.nickname}
                                  />
                                ) : (
                                  <span
                                    className="select-profile-initials"
                                    style={{ backgroundColor: selectedProf.initialColor }}
                                  >
                                    {selectedProf.initials}
                                  </span>
                                )}
                                <span>
                                  {selectedProf.browserName} — {selectedProf.nickname}
                                </span>
                              </>
                            ) : (
                              <span>Select Profile</span>
                            )}
                          </div>
                          <svg className="select-chevron" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="m6 9 6 6 6-6" />
                          </svg>
                        </button>
                        <div className="custom-select-menu">
                          {allProfiles.map((p) => (
                            <div
                              key={p.id}
                              className={`custom-select-option ${
                                p.id === (selectedProf?.id ?? newRuleProfile) ? 'selected' : ''
                              }`}
                              onClick={() => {
                                setNewRuleProfile(p.id);
                                setRuleProfileOpen(false);
                              }}
                            >
                              <div className="select-option-content">
                                <img
                                  src={p.badgePng}
                                  className="select-item-icon"
                                  alt={p.browserName}
                                />
                                {p.avatarBase64 ? (
                                  <img
                                    src={p.avatarBase64}
                                    className="select-profile-avatar"
                                    alt={p.nickname}
                                  />
                                ) : (
                                  <span
                                    className="select-profile-initials"
                                    style={{ backgroundColor: p.initialColor }}
                                  >
                                    {p.initials}
                                  </span>
                                )}
                                <span>
                                  {p.browserName} — {p.nickname}
                                </span>
                              </div>
                              <svg className="check-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
              <button
                type="button"
                id="addRuleBtn"
                className="shadcn-btn shadcn-btn-primary"
                onClick={handleAddRule}
              >
                Add Rule
              </button>
            </div>

            <div className="rules-list" id="rulesList">
              {!appConfig.rules || appConfig.rules.length === 0 ? (
                <div style={{ color: 'var(--muted-foreground)', fontSize: '13px', padding: '12px 0' }}>
                  No auto-routing rules configured yet.
                </div>
              ) : (
                appConfig.rules.map((rule, idx) => {
                  const targetProfile = allProfiles.find((p) => p.id === rule.profileId);
                  const targetName = targetProfile
                    ? `${targetProfile.browserName} (${targetProfile.nickname})`
                    : rule.profileId;
                  return (
                    <div key={rule.id || idx} className="rule-item">
                      <div>
                        <div className="rule-pattern">{rule.pattern}</div>
                        <div className="rule-target">Routes to: {targetName}</div>
                      </div>
                      <button
                        type="button"
                        className="delete-btn"
                        title="Delete Rule"
                        onClick={() => handleDeleteRule(idx)}
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 4. System & Defaults Tab */}
          <div id="systemTab" className={`tab-pane ${activeTab === 'systemTab' ? 'active' : ''}`}>
            <div className="pane-header">
              <h2 className="pane-title">Windows Default Browser Registration</h2>
              <p className="pane-desc">
                Configure Browser Picker as your system&apos;s default link handler so all clicked
                links route here automatically.
              </p>
            </div>

            <div className="system-card">
              <div className="system-status-row" style={{ justifyContent: 'space-between', width: '100%' }}>
                <div>
                  <div className="status-title">Show Tab Labels</div>
                  <div className="status-sub">
                    Show text labels next to Picker, Settings, and browser filter icons (off by default for a cleaner look).
                  </div>
                </div>
                <label className="switch">
                  <input
                    id="showLabelsToggle"
                    type="checkbox"
                    checked={Boolean(appConfig.showLabels)}
                    onChange={(e) => {
                      onSaveConfig({
                        ...appConfig,
                        showLabels: e.target.checked,
                      });
                      showToast(e.target.checked ? 'Tab labels shown' : 'Tab labels hidden');
                    }}
                  />
                  <span className="slider"></span>
                </label>
              </div>
            </div>

            <div className="system-card">
              <div className="system-status-row">
                {regStatus === 'checking' ? (
                  <div className="status-spinner" title="Checking Windows Registry..."></div>
                ) : (
                  <div
                    className={`status-indicator ${
                      regStatus === 'registered' ? 'active' : 'error'
                    }`}
                  ></div>
                )}
                <div>
                  <div className="status-title">
                    {regStatus === 'checking'
                      ? 'Checking Windows Registry...'
                      : regStatus === 'registered'
                      ? 'Registered in Windows Registry'
                      : 'Not Registered in Windows Registry'}
                  </div>
                  <div className="status-sub">
                    {regStatus === 'unregistered'
                      ? 'Click "Register as Windows Browser" below so Browser Picker appears in Default Apps.'
                      : 'BrowserPicker is registered as an official StartMenuInternet Web Browser.'}
                  </div>
                </div>
              </div>

              <div className="system-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {regStatus === 'registered' ? (
                  <button
                    type="button"
                    id="unregisterBrowserBtn"
                    className="shadcn-btn shadcn-btn-secondary"
                    onClick={async () => {
                      setRegStatus('checking');
                      const res = await window.api.unregisterBrowser();
                      if (res?.success) {
                        setRegStatus('unregistered');
                        showToast('Unregistered from Windows Registry');
                      } else {
                        setRegStatus('registered');
                        showToast('Unregister failed — check app logs');
                      }
                    }}
                  >
                    Unregister from Windows
                  </button>
                ) : (
                  <button
                    type="button"
                    id="registerBrowserBtn"
                    className="shadcn-btn shadcn-btn-secondary"
                    onClick={async () => {
                      setRegStatus('checking');
                      const res = await window.api.registerBrowser();
                      if (res?.success) {
                        setRegStatus('registered');
                        showToast('Registered in Windows! Now pick Browser Picker in Default Apps.');
                      } else {
                        setRegStatus('unregistered');
                        showToast('Registration failed — check app logs');
                      }
                    }}
                  >
                    Register as Windows Browser
                  </button>
                )}
                <button
                  type="button"
                  id="openDefaultAppsBtn"
                  className="shadcn-btn shadcn-btn-primary"
                  onClick={() => window.api.openWindowsDefaultApps()}
                >
                  Open Windows Default Apps Settings
                </button>
              </div>
            </div>

            <div className="system-card">
              <div className="system-status-row">
                {checkingUpdate || installingUpdate ? (
                  <div className="status-spinner" title="Checking for updates..."></div>
                ) : (
                  <div
                    className={`status-indicator ${
                      updateInfo?.hasUpdate
                        ? 'warning'
                        : updateInfo?.error
                        ? 'error'
                        : 'active'
                    }`}
                  ></div>
                )}
                <div>
                  <div className="status-title">
                    Browser Picker v{appVersion} ({isInstalledMode ? 'Installed' : 'Portable'})
                  </div>
                  <div className="status-sub">
                    {updateInfo?.error
                      ? `Last check error: ${updateInfo.error}`
                      : updateInfo?.hasUpdate
                      ? `New version v${updateInfo.latestVersion} is available on GitHub Releases.`
                      : 'Automatic updates check GitHub Releases and verify SHA-256 checksums before applying.'}
                  </div>
                </div>
              </div>

              <div className="system-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  id="checkUpdatesBtn"
                  className="shadcn-btn shadcn-btn-secondary"
                  disabled={checkingUpdate || installingUpdate}
                  onClick={onCheckForUpdates}
                >
                  {checkingUpdate ? 'Checking...' : 'Check for Updates'}
                </button>
                {updateInfo?.hasUpdate && (
                  <button
                    type="button"
                    id="installUpdateBtn"
                    className="shadcn-btn shadcn-btn-primary"
                    disabled={installingUpdate}
                    onClick={onInstallUpdate}
                  >
                    {installingUpdate
                      ? 'Downloading & Verifying...'
                      : `Download & Install v${updateInfo.latestVersion}`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
