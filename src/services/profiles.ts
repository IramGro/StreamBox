// STREAMBOX - User Profiles with optional 4-digit PIN & Kids mode

export interface UserProfile {
  id: string;
  name: string;
  avatar: string;
  color: string;
  pin?: string; // 4-digit PIN
  isKids?: boolean;
}

const PROFILES_KEY = 'streambox_profiles_v1';
const ACTIVE_PROFILE_KEY = 'streambox_active_profile_v1';

const DEFAULT_PROFILES: UserProfile[] = [
  { id: 'default', name: 'Principal', avatar: 'S', color: '#e50914' },
];

export function getProfiles(): UserProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return DEFAULT_PROFILES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return DEFAULT_PROFILES;
}

import { scheduleCloudPush } from './syncCloud';

export function saveProfiles(profiles: UserProfile[], syncToCloud = true): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
    window.dispatchEvent(new CustomEvent('streambox:profiles-change'));
    if (syncToCloud) scheduleCloudPush();
  } catch {
    // ignore
  }
}

export function getActiveProfile(): UserProfile {
  const profiles = getProfiles();
  try {
    const activeId = localStorage.getItem(ACTIVE_PROFILE_KEY);
    const found = profiles.find((p) => p.id === activeId);
    if (found) return found;
  } catch {
    // ignore
  }
  return profiles[0];
}

export function getActiveProfileId(): string {
  return getActiveProfile().id;
}

export function setActiveProfile(profileId: string): void {
  try {
    localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
    window.dispatchEvent(new CustomEvent('streambox:profiles-change'));
  } catch {
    // ignore
  }
}
