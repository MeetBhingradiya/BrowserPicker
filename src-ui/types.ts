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
  deleteProfile: (profileId: string) => Promise<{ success: boolean; diskUpdated: boolean }>;
  createProfile: (profileData: {
    browserType: string;
    nickname: string;
    profileDir: string;
    avatarColor?: string;
  }) => Promise<{ success: boolean; createdItem: ProfileItem | null; diskUpdated: boolean }>;
  browseExe: () => Promise<string | null>;
  openWindowsDefaultApps: () => void;
  registerBrowser: () => Promise<{ success: boolean; exePath: string; error?: string }>;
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
