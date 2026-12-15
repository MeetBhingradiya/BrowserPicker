import React, { useEffect, useRef, useState } from 'react';
import { readImageFileAsDataUrl } from '../types';
import type { InstalledBrowser, ProfileItem } from '../types';

interface CreateProfileModalProps {
  open: boolean;
  installedBrowsers: InstalledBrowser[];
  allProfiles: ProfileItem[];
  onClose: () => void;
  onCreate: (data: {
    browserType: string;
    nickname: string;
    profileDir: string;
    avatarColor: string;
    avatarBase64?: string;
  }) => Promise<void>;
  showToast: (msg: string) => void;
}

const SWATCH_COLORS = [
  '#1A73E8',
  '#D93025',
  '#188038',
  '#E37400',
  '#8430CE',
  '#12B5CB',
  '#E040FB',
  '#27272a',
];

export const CreateProfileModal: React.FC<CreateProfileModalProps> = ({
  open,
  installedBrowsers,
  allProfiles,
  onClose,
  onCreate,
  showToast,
}) => {
  const [nickname, setNickname] = useState('');
  const [profileDir, setProfileDir] = useState('');
  const [selectedBrowser, setSelectedBrowser] = useState('chrome');
  const [selectedColor, setSelectedColor] = useState('#1A73E8');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const options: { value: string; label: string; icon: string }[] = [];
  const seen = new Set<string>();
  for (const b of installedBrowsers) {
    if (seen.has(b.browserType)) continue;
    seen.add(b.browserType);
    options.push({
      value: b.browserType,
      label: b.browserName,
      icon: b.badgePng || 'icons/chrome.png',
    });
  }
  if (options.length === 0) {
    for (const p of allProfiles) {
      if (seen.has(p.browserType)) continue;
      seen.add(p.browserType);
      options.push({
        value: p.browserType,
        label: p.browserName,
        icon: p.badgePng || 'icons/chrome.png',
      });
    }
  }

  useEffect(() => {
    if (open) {
      setNickname('');
      setProfileDir('');
      setAvatarUrl('');
      setDropdownOpen(false);
      if (options.length > 0 && !options.some((o) => o.value === selectedBrowser)) {
        setSelectedBrowser(options[0]!.value);
      }
      const timer = setTimeout(() => nameInputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    const closeDropdown = () => setDropdownOpen(false);
    document.addEventListener('click', closeDropdown);
    return () => document.removeEventListener('click', closeDropdown);
  }, []);

  if (!open) return null;

  const currentOpt = options.find((o) => o.value === selectedBrowser) || options[0];
  const previewInitials =
    nickname
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'P';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch {
      showToast('Could not load selected image');
    }
    e.target.value = '';
  };

  const handleSubmit = async () => {
    const trimmedName = nickname.trim();
    if (!trimmedName) {
      showToast('Please enter a profile name');
      nameInputRef.current?.focus();
      return;
    }
    const dir = profileDir.trim() || `Profile ${Date.now().toString().slice(-4)}`;
    await onCreate({
      browserType: currentOpt?.value || 'chrome',
      nickname: trimmedName,
      profileDir: dir,
      avatarColor: selectedColor,
      avatarBase64: avatarUrl.trim() || undefined,
    });
  };

  return (
    <div
      id="createProfileModal"
      className="modal-backdrop"
      style={{ display: 'flex' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-dialog">
        <div className="modal-header">
          <div className="modal-title-row">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <line x1="19" y1="8" x2="19" y2="14" />
              <line x1="22" y1="11" x2="16" y2="11" />
            </svg>
            <div>
              <div className="modal-title">Create New Profile</div>
              <div className="modal-desc">Configure a new browser profile with custom avatar &amp; browser</div>
            </div>
          </div>
          <button
            type="button"
            id="closeCreateProfileModalBtn"
            className="modal-close-btn"
            title="Close (Esc)"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="modal-body">
          {/* Avatar Upload & Preview Row */}
          <div className="avatar-picker-row">
            <div className="avatar-preview-circle" style={{ backgroundColor: selectedColor }}>
              {avatarUrl.trim() ? (
                <img src={avatarUrl.trim()} alt="Preview" className="avatar-preview-img" />
              ) : (
                <span>{previewInitials}</span>
              )}
            </div>
            <div className="avatar-picker-controls">
              <label className="form-label">
                Profile Image <span className="optional">(Optional)</span>
              </label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
                <button
                  type="button"
                  className="shadcn-btn shadcn-btn-secondary"
                  style={{ flexShrink: 0 }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>Upload</span>
                </button>
                <input
                  type="text"
                  className="shadcn-input"
                  placeholder="Or paste image URL..."
                  value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                />
                {avatarUrl && (
                  <button
                    type="button"
                    className="shadcn-btn shadcn-btn-secondary"
                    title="Clear image"
                    onClick={() => setAvatarUrl('')}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Target Browser</label>
            <div
              className={`custom-select ${dropdownOpen ? 'open' : ''}`}
              id="browserCustomSelect"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="custom-select-trigger"
                id="browserSelectTrigger"
                onClick={() => setDropdownOpen((prev) => !prev)}
              >
                <div className="custom-select-value" id="browserSelectedValue">
                  {currentOpt ? (
                    <>
                      <img src={currentOpt.icon} className="select-item-icon" alt={currentOpt.label} />
                      <span>{currentOpt.label}</span>
                    </>
                  ) : (
                    <span>Select Browser</span>
                  )}
                </div>
                <svg className="select-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <div className="custom-select-menu" id="browserSelectMenu">
                {options.map((opt) => (
                  <div
                    key={opt.value}
                    className={`custom-select-option ${
                      opt.value === (currentOpt?.value ?? selectedBrowser) ? 'selected' : ''
                    }`}
                    onClick={() => {
                      setSelectedBrowser(opt.value);
                      setDropdownOpen(false);
                    }}
                  >
                    <div className="select-option-content">
                      <img src={opt.icon} className="select-item-icon" alt={opt.label} />
                      <span>{opt.label}</span>
                    </div>
                    <svg className="check-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Profile Nickname / Label</label>
            <input
              ref={nameInputRef}
              type="text"
              id="newProfName"
              className="shadcn-input"
              placeholder="e.g. Work - Meet, Trading, Research"
              autoComplete="off"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmit();
              }}
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Profile Directory <span className="optional">(Optional)</span>
            </label>
            <input
              type="text"
              id="newProfDir"
              className="shadcn-input"
              placeholder="Auto-generated if empty (e.g. Profile 15)"
              autoComplete="off"
              value={profileDir}
              onChange={(e) => setProfileDir(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmit();
              }}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Avatar Accent Color</label>
            <div className="color-palette-row" id="newProfColorPalette">
              {SWATCH_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`color-swatch ${selectedColor === color ? 'active' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setSelectedColor(color)}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            id="cancelCreateProfileBtn"
            className="shadcn-btn shadcn-btn-secondary"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            id="submitCreateProfileBtn"
            className="shadcn-btn shadcn-btn-primary"
            onClick={handleSubmit}
          >
            Create Profile
          </button>
        </div>
      </div>
    </div>
  );
};
