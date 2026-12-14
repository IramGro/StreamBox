// LocalStorage Service for simple preferences and settings

const PREFIX = 'streambox_';

export function setItem<T>(key: string, value: T): void {
  try {
    const serialized = JSON.stringify(value);
    localStorage.setItem(`${PREFIX}${key}`, serialized);
  } catch (error) {
    console.error(`Failed to save ${key} to localStorage:`, error);
  }
}

export function getItem<T>(key: string, defaultValue: T): T {
  try {
    const item = localStorage.getItem(`${PREFIX}${key}`);
    if (item === null) return defaultValue;
    return JSON.parse(item) as T;
  } catch (error) {
    console.error(`Failed to read ${key} from localStorage:`, error);
    return defaultValue;
  }
}

export function removeItem(key: string): void {
  try {
    localStorage.removeItem(`${PREFIX}${key}`);
  } catch (error) {
    console.error(`Failed to remove ${key} from localStorage:`, error);
  }
}

export function clear(): void {
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith(PREFIX));
    keys.forEach(key => localStorage.removeItem(key));
  } catch (error) {
    console.error('Failed to clear localStorage:', error);
  }
}

export function getAllKeys(): string[] {
  try {
    return Object.keys(localStorage)
      .filter(k => k.startsWith(PREFIX))
      .map(k => k.slice(PREFIX.length));
  } catch {
    return [];
  }
}

// Specific preference keys
export const PreferencesKeys = {
  TV_MODE: 'tvMode',
  THEME: 'theme',
  LANGUAGE: 'language',
  AUTO_PLAY: 'autoPlay',
  AUTO_PLAY_NEXT: 'autoPlayNext',
  VOLUME: 'volume',
  PLAYBACK_RATE: 'playbackRate',
  SUBTITLE_SETTINGS: 'subtitleSettings',
  LAST_PROVIDER: 'lastProvider',
  LAST_VIEW: 'lastView',
  ONBOARDING_COMPLETE: 'onboardingComplete',
  DISMISSED_NOTIFICATIONS: 'dismissedNotifications',
  PWA_INSTALL_PROMPTED: 'pwaInstallPrompted',
  REDUCE_MOTION: 'reduceMotion',
  HIGH_CONTRAST: 'highContrast'
} as const;

export type PreferenceKey = typeof PreferencesKeys[keyof typeof PreferencesKeys];

export function setPreference<T>(key: PreferenceKey, value: T): void {
  setItem(key, value);
}

export function getPreference<T>(key: PreferenceKey, defaultValue: T): T {
  return getItem(key, defaultValue);
}

// Migration from old keys (if any)
export function migratePreferences(): void {
  // Add migration logic here if needed
  const oldKeys = ['streambox_theme', 'streambox_tv_mode'];
  for (const oldKey of oldKeys) {
    const value = localStorage.getItem(oldKey);
    if (value !== null) {
      const newKey = oldKey.replace('streambox_', '');
      localStorage.setItem(`${PREFIX}${newKey}`, value);
      localStorage.removeItem(oldKey);
    }
  }
}