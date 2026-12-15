export interface ProfileItem {
  id: string;
  browserType: string;
  browserName: string;
  profileDir: string;
  nickname: string;
  displayName: string;
  email: string;
  avatarBase64?: string | null;
  initials: string;
  initialColor: string;
  badgePng: string;
  exePath: string;
  launchArgs: string[];
}

export interface InstalledBrowser {
  browserType: string;
  browserName: string;
  shortName: string;
  exePath: string;
  userDataDir?: string | null;
  engine: string;
  badgePng: string;
  privateFlag?: string | null;
  extraArgs?: string[] | null;
  defaultColor: string;
  isCustom?: boolean | null;
}

export interface BrowserCatalogItem {
  browserType: string;
  browserName: string;
  shortName: string;
  engine: string;
  badgePng: string;
  defaultColor: string;
  installed: boolean;
  exePath?: string | null;
  profileCount: number;
  installUrl?: string | null;
  isCustom?: boolean | null;
}

export interface RoutingRule {
  id: string;
  pattern: string;
  profileId: string;
  enabled: boolean;
}

export interface CustomBrowserProfile {
  id: string;
  name: string;
  profileDir: string;
  launchArg: string;
}

export interface CustomBrowser {
  id: string;
  name: string;
  exePath: string;
  browserType: string;
  isChromium: boolean;
  profiles: CustomBrowserProfile[];
}

export interface AppConfig {
  hiddenProfileIds?: string[];
  rules?: RoutingRule[];
  customBrowsers?: CustomBrowser[];
  defaultProfileId?: string;
  showLabels?: boolean;
}

export interface InitData {
  url: string;
  profiles: ProfileItem[];
  installedBrowsers?: InstalledBrowser[];
  browserCatalog?: BrowserCatalogItem[];
  config: AppConfig;
  mode?: 'picker' | 'manage';
}

export interface ProfilesUpdatedData {
  profiles: ProfileItem[];
  installedBrowsers?: InstalledBrowser[];
  browserCatalog?: BrowserCatalogItem[];
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  isInstalled: boolean;
  assetName?: string | null;
  downloadUrl?: string | null;
  sha256?: string | null;
  releaseUrl: string;
  releaseNotes: string;
  error?: string | null;
}

export interface BrowserPickerApi {
  onInitData: (cb: (data: InitData) => void) => void;
  onProfilesUpdated: (cb: (data: ProfilesUpdatedData) => void) => void;
  onUpdateAvailable: (cb: (info: UpdateInfo) => void) => void;
  refreshData: () => Promise<{
    profiles: ProfileItem[];
    installedBrowsers: InstalledBrowser[];
    browserCatalog: BrowserCatalogItem[];
    config: AppConfig;
  }>;
  launchProfile: (profileId: string, url: string) => void;
  saveConfig: (config: AppConfig) => void;
  renameProfile: (profileId: string, newName: string) => Promise<{ success: boolean; diskUpdated: boolean }>;
  setProfileAvatar: (profileId: string, avatarBase64: string) => Promise<{ success: boolean }>;
  deleteProfile: (profileId: string) => Promise<{ success: boolean; diskUpdated: boolean }>;
  createProfile: (profileData: {
    browserType: string;
    nickname: string;
    profileDir: string;
    avatarColor?: string;
    avatarBase64?: string;
  }) => Promise<{ success: boolean; createdItem: ProfileItem | null; diskUpdated: boolean }>;
  browseExe: () => Promise<string | null>;
  openWindowsDefaultApps: () => void;
  registerBrowser: () => Promise<{ success: boolean; exePath: string; error?: string }>;
  unregisterBrowser: () => Promise<{ success: boolean; error?: string }>;
  checkRegistration: () => Promise<{ registered: boolean }>;
  openInstallUrl: (url: string) => void;
  close: () => void;
  copyToClipboard: (text: string) => void;
  getAppVersion: () => Promise<{ version: string; isInstalled: boolean }>;
  checkForUpdates: () => Promise<UpdateInfo>;
  installUpdate: (
    downloadUrl: string,
    assetName: string,
    sha256?: string | null
  ) => Promise<{ success: boolean; mode?: string; error?: string }>;
}

declare global {
  interface Window {
    api: BrowserPickerApi;
  }
}

export type AppMode = 'picker' | 'manage';
export type ManageTab = 'profilesTab' | 'customBrowsersTab' | 'rulesTab' | 'systemTab';
export type SortMode = 'default' | 'name-asc' | 'name-desc' | 'browser';
export type ThemeMode = 'auto' | 'light' | 'dark';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'ref_src',
  'ref_url',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
]);

export function cleanUrlString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    let changed = false;
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        parsed.searchParams.delete(key);
        changed = true;
      }
    }
    return changed ? parsed.toString() : trimmed;
  } catch {
    return trimmed;
  }
}

export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function getBrowserMeta(
  browserType: string,
  installedBrowsers: InstalledBrowser[],
  allProfiles: ProfileItem[]
): { browserType: string; browserName: string; shortName: string; badgePng: string } {
  const b = installedBrowsers.find((item) => item.browserType === browserType);
  if (b) return b;
  const prof = allProfiles.find((p) => p.browserType === browserType);
  if (prof) {
    return {
      browserType,
      browserName: prof.browserName,
      shortName:
        prof.browserName.replace(/^Google\s+|^Microsoft\s+|^Mozilla\s+|\s+Browser$/gi, '').trim() ||
        prof.browserName,
      badgePng: prof.badgePng || 'icons/chrome.png',
    };
  }
  return {
    browserType,
    browserName: browserType,
    shortName: browserType,
    badgePng: 'icons/chrome.png',
  };
}
