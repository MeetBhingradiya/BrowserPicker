import React, { useEffect, useRef, useState } from 'react';
import { cleanUrlString, getBrowserMeta } from '../types';
import type { AppConfig, InstalledBrowser, ProfileItem, SortMode } from '../types';

interface PickerViewProps {
  visible: boolean;
  targetUrl: string;
  onTargetUrlChange: (url: string) => void;
  allProfiles: ProfileItem[];
  filteredProfiles: ProfileItem[];
  installedBrowsers: InstalledBrowser[];
  appConfig: AppConfig;
  currentFilter: string;
  onFilterChange: (filter: string) => void;
  currentSort: SortMode;
  onSortChange: (sort: SortMode) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onLaunchProfile: (profileId: string) => void;
  onRenameProfile: (profileId: string, newName: string) => Promise<void>;
  onChangeAvatar: (profile: ProfileItem) => void;
  onHideProfile: (profile: ProfileItem) => void;
  onDeleteProfile: (profile: ProfileItem) => void;
  onOpenCreateModal: () => void;
  onCopyUrl: () => void;
  showToast: (msg: string) => void;
  gridRef: React.RefObject<HTMLDivElement | null>;
}

const SORT_LABELS: Record<SortMode, string> = {
  default: 'Default Order',
  'name-asc': 'Name (A – Z)',
  'name-desc': 'Name (Z – A)',
  browser: 'Browser Type',
};

export const PickerView: React.FC<PickerViewProps> = ({
  visible,
  targetUrl,
  onTargetUrlChange,
  allProfiles,
  filteredProfiles,
  installedBrowsers,
  appConfig,
  currentFilter,
  onFilterChange,
  currentSort,
  onSortChange,
  searchQuery,
  onSearchChange,
  selectedIndex,
  onSelectIndex,
  onLaunchProfile,
  onRenameProfile,
  onChangeAvatar,
  onHideProfile,
  onDeleteProfile,
  onOpenCreateModal,
  onCopyUrl,
  showToast,
  gridRef,
}) => {
  const [sortOpen, setSortOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const editInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const closeDropdown = () => {
      setSortOpen(false);
      setOpenMenuId(null);
    };
    document.addEventListener('click', closeDropdown);
    return () => document.removeEventListener('click', closeDropdown);
  }, []);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const selectedEl = grid.querySelector(`.profile-card[data-index="${selectedIndex}"]`);
    if (selectedEl) {
      selectedEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedIndex, filteredProfiles.length, gridRef]);

  const cleanedUrl = cleanUrlString(targetUrl);
  const hasTrackers = Boolean(targetUrl.trim() && cleanedUrl !== targetUrl.trim());

  const hiddenSet = new Set(appConfig.hiddenProfileIds || []);
  const visibleProfiles = allProfiles.filter((p) => !hiddenSet.has(p.id));
  const grouped = new Map<
    string,
    { meta: { browserType: string; browserName: string; shortName: string; badgePng: string }; count: number }
  >();

  for (const b of installedBrowsers) {
    const count = visibleProfiles.filter((p) => p.browserType === b.browserType).length;
    if (count > 0) {
      grouped.set(b.browserType, { meta: b, count });
    }
  }
  for (const p of visibleProfiles) {
    if (!grouped.has(p.browserType)) {
      grouped.set(p.browserType, {
        meta: getBrowserMeta(p.browserType, installedBrowsers, allProfiles),
        count: 1,
      });
    } else if (!installedBrowsers.some((b) => b.browserType === p.browserType)) {
      const entry = grouped.get(p.browserType)!;
      entry.count += 1;
    }
  }

  const stackIcons = [...grouped.values()].slice(0, 4);

  const handleCleanTrackers = () => {
    if (!targetUrl.trim()) return;
    if (hasTrackers) {
      onTargetUrlChange(cleanedUrl);
      showToast('Tracking parameters removed');
    } else {
      showToast('URL is already clean');
    }
  };

  const startEditing = (p: ProfileItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(p.id);
    setEditValue(p.nickname);
  };

  const commitRename = async (p: ProfileItem) => {
    const trimmed = editValue.trim();
    setEditingId(null);
    if (trimmed && trimmed !== p.nickname) {
      await onRenameProfile(p.id, trimmed);
    }
  };

  const cancelRename = () => {
    setEditingId(null);
  };

  return (
    <div
      id="pickerContainer"
      className="main-container"
      style={{ display: visible ? 'flex' : 'none' }}
    >
      {/* Header: Editable URL Address Bar */}
      <div className="url-card">
        <div className="url-input-group">
          <svg
            className="input-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
          <input
            type="text"
            id="targetUrlInput"
            className="url-input"
            placeholder="Enter URL or leave blank for profile startup..."
            spellCheck={false}
            autoComplete="off"
            value={targetUrl}
            onChange={(e) => onTargetUrlChange(e.target.value)}
          />
        </div>

        <div className="url-actions">
          <button
            id="cleanTrackersBtn"
            type="button"
            className="shadcn-btn shadcn-btn-secondary"
            title="Remove tracking parameters (UTMs, fbclid, etc.)"
            onClick={handleCleanTrackers}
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
              <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
              <path d="M5 3v4" />
              <path d="M19 17v4" />
              <path d="M3 5h4" />
              <path d="M17 19h4" />
            </svg>
            <span id="cleanBadge">{hasTrackers ? 'Clean Trackers' : 'Trackers Clean'}</span>
          </button>

          <button
            id="copyUrlBtn"
            type="button"
            className="shadcn-btn shadcn-btn-secondary"
            title="Copy URL to clipboard"
            onClick={onCopyUrl}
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
              <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
            </svg>
            <span>Copy</span>
          </button>
        </div>
      </div>

      {/* Filter & Sort Bar */}
      <div className="filter-toolbar">
        <div className="search-box">
          <svg
            className="search-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            id="searchInput"
            className="search-input"
            placeholder="Search profiles or accounts..."
            autoComplete="off"
            spellCheck={false}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              id="clearSearchBtn"
              type="button"
              className="clear-search-btn"
              title="Clear search"
              style={{ display: 'flex' }}
              onClick={() => onSearchChange('')}
            >
              <svg
                viewBox="0 0 24 24"
                width="12"
                height="12"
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
          )}
        </div>

        <div className="filter-tabs" id="filterTabs">
          <button
            type="button"
            className={`filter-tab ${currentFilter === 'all' ? 'active' : ''}`}
            title={`All (${visibleProfiles.length})`}
            onClick={() => onFilterChange('all')}
          >
            {stackIcons.length > 0 && (
              <div className="tab-avatar-group">
                {stackIcons.map(({ meta }) => (
                  <img
                    key={meta.browserType}
                    src={meta.badgePng}
                    className="avatar-stack-item"
                    alt={meta.shortName || meta.browserName}
                  />
                ))}
              </div>
            )}
            {appConfig.showLabels && <span>All</span>}
            <span className="tab-count">{visibleProfiles.length}</span>
          </button>

          {[...grouped.entries()].map(([bType, { meta, count }]) => {
            const label = meta.shortName || meta.browserName || bType;
            return (
              <button
                key={bType}
                type="button"
                className={`filter-tab ${currentFilter === bType ? 'active' : ''}`}
                title={`${label} (${count})`}
                onClick={() => onFilterChange(bType)}
              >
                <img src={meta.badgePng} className="tab-browser-icon" alt={label} />
                {appConfig.showLabels && <span>{label}</span>}
                <span className="tab-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div
          className={`custom-select sort-select-custom ${sortOpen ? 'open' : ''}`}
          id="sortCustomSelect"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="custom-select-trigger"
            id="sortTriggerBtn"
            onClick={() => setSortOpen((prev) => !prev)}
          >
            <div className="custom-select-value">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m3 16 4 4 4-4" />
                <path d="M7 20V4" />
                <path d="m21 8-4-4-4 4" />
                <path d="M17 4v16" />
              </svg>
              <span id="sortSelectedText">{SORT_LABELS[currentSort]}</span>
            </div>
            <svg className="select-chevron" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <div className="custom-select-menu" id="sortMenu">
            {(Object.keys(SORT_LABELS) as SortMode[]).map((val) => (
              <div
                key={val}
                className={`custom-select-option ${currentSort === val ? 'selected' : ''}`}
                onClick={() => {
                  onSortChange(val);
                  setSortOpen(false);
                }}
              >
                <span>{SORT_LABELS[val]}</span>
                <svg className="check-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            ))}
          </div>
        </div>

        <button
          id="toolbarAddProfileBtn"
          type="button"
          className="shadcn-btn shadcn-btn-primary"
          title="Create New Browser Profile"
          onClick={onOpenCreateModal}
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
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Add Profile</span>
        </button>
      </div>

      {/* Profiles Grid */}
      <div className="profiles-grid" id="profilesGrid" ref={gridRef}>
        {filteredProfiles.length === 0 ? (
          <div
            style={{
              gridColumn: '1 / -1',
              textAlign: 'center',
              color: 'var(--muted-foreground)',
              padding: '48px',
              fontSize: '13px',
            }}
          >
            No matching profiles found
          </div>
        ) : (
          filteredProfiles.map((p, index) => {
            const isEditing = editingId === p.id;
            return (
              <div
                key={p.id}
                data-id={p.id}
                data-index={index}
                className={`profile-card ${index === selectedIndex ? 'selected' : ''} ${
                  isEditing ? 'editing' : ''
                } ${openMenuId === p.id ? 'menu-open' : ''}`}
                onClick={() => {
                  if (!isEditing) onLaunchProfile(p.id);
                }}
                onMouseEnter={() => onSelectIndex(index)}
              >
                <div
                  className="card-actions"
                  style={isEditing ? { display: 'none' } : openMenuId === p.id ? { opacity: 1 } : undefined}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="card-action-btn more-btn"
                    title="Profile Options"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId((prev) => (prev === p.id ? null : p.id));
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                      <circle cx="12" cy="5" r="1.7" />
                      <circle cx="12" cy="12" r="1.7" />
                      <circle cx="12" cy="19" r="1.7" />
                    </svg>
                  </button>

                  {openMenuId === p.id && (
                    <div className="card-context-menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="card-menu-item"
                        onClick={(e) => {
                          setOpenMenuId(null);
                          startEditing(p, e);
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                          <path d="m15 5 4 4" />
                        </svg>
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        className="card-menu-item"
                        onClick={() => {
                          setOpenMenuId(null);
                          onChangeAvatar(p);
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span>Change Image</span>
                      </button>
                      <button
                        type="button"
                        className="card-menu-item"
                        onClick={() => {
                          setOpenMenuId(null);
                          onHideProfile(p);
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                          <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                          <line x1="2" y1="2" x2="22" y2="22" />
                        </svg>
                        <span>Hide Profile</span>
                      </button>
                      <button
                        type="button"
                        className="card-menu-item danger"
                        onClick={() => {
                          setOpenMenuId(null);
                          onDeleteProfile(p);
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                        <span>Delete Profile</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="card-title">
                  {isEditing ? (
                    <div className="inline-edit-box">
                      <div className="inline-edit-row">
                        <input
                          ref={editInputRef}
                          className="inline-edit-input"
                          type="text"
                          value={editValue}
                          spellCheck={false}
                          autoComplete="off"
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') {
                              commitRename(p);
                            } else if (e.key === 'Escape') {
                              cancelRename();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="inline-edit-btn save-btn"
                          title="Save (Enter)"
                          onClick={(e) => {
                            e.stopPropagation();
                            commitRename(p);
                          }}
                        >
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="inline-edit-btn cancel-btn"
                          title="Cancel (Esc)"
                          onClick={(e) => {
                            e.stopPropagation();
                            cancelRename();
                          }}
                        >
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      </div>
                      <div className="inline-edit-hint">
                        <kbd>↵</kbd> save &nbsp; <kbd>esc</kbd> cancel
                      </div>
                    </div>
                  ) : (
                    p.nickname
                  )}
                </div>

                <div className="avatar-wrapper">
                  {p.avatarBase64 ? (
                    <img className="avatar-image" src={p.avatarBase64} alt={p.nickname} />
                  ) : (
                    <div className="avatar-initials" style={{ backgroundColor: p.initialColor }}>
                      {p.initials}
                    </div>
                  )}
                  <div className="browser-badge" title={p.browserName}>
                    <img src={p.badgePng} alt={p.browserType} />
                  </div>
                </div>

                <div className="card-footer">
                  <div className="card-name">{p.displayName || p.email || p.nickname}</div>
                </div>
              </div>
            );
          })
        )}

        {!searchQuery && (
          <div
            className="profile-card add-profile-card"
            title="Create New Browser Profile"
            onClick={onOpenCreateModal}
          >
            <div className="card-title add-card-title">Add Profile</div>
            <div className="avatar-wrapper">
              <div className="add-avatar-wrapper">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </div>
            </div>
            <div className="card-footer">
              <span className="add-new-badge">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>New Profile</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Footer Bar */}
      <div className="footer-bar">
        <div className="status-summary">
          Showing <span id="visibleCount" className="font-semibold">{filteredProfiles.length}</span> profiles
        </div>
        <div className="keyboard-hints">
          <span className="hint-item">
            <kbd>Enter</kbd> Open Selected
          </span>
          <span className="hint-item">
            <kbd>↑ ↓ ← →</kbd> Navigate
          </span>
          <span className="hint-item">
            <kbd>Esc</kbd> Dismiss
          </span>
        </div>
      </div>
    </div>
  );
};
