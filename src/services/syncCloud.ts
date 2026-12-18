// STREAMBOX - Cross-Device Cloud Sync & QR TV Pairing

import { storage } from './storage';
import { getProfiles, saveProfiles, UserProfile } from './profiles';
import { getParentalConfig, saveParentalConfig, ParentalConfig } from './parental';
import type { Provider, PlaybackProgress } from '../models';

const SYNC_CODE_KEY = 'streambox_sync_code_v1';
const DEFAULT_SYNC_BASE = 'https://red-union-de3c.mxqventas.workers.dev';
const SYNC_BASE = (import.meta.env.VITE_XTREAM_PROXY_URL || DEFAULT_SYNC_BASE).trim().replace(/\/+$/, '');

export interface SyncPayload {
  version: 1;
  updatedAt: number;
  providers: Provider[];
  favorites: Array<{ id: string; contentId: string; providerId: string; contentType: any; addedAt: number }>;
  watchlist: Array<{ id: string; contentId: string; providerId: string; contentType: any; addedAt: number }>;
  progress: PlaybackProgress[];
  profiles: UserProfile[];
  parental: ParentalConfig;
}

export function getSyncCode(): string {
  try {
    return (localStorage.getItem(SYNC_CODE_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function setSyncCode(code: string): string {
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  try {
    if (clean) localStorage.setItem(SYNC_CODE_KEY, clean);
    else localStorage.removeItem(SYNC_CODE_KEY);
  } catch {
    // ignore
  }
  return clean;
}

export function generateSyncCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 6; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  const code = `SBX-${part}`;
  return setSyncCode(code);
}

export function getQrPairingUrl(code: string): string {
  const pairTarget = `https://stream-box-chi.vercel.app/settings?pair=${encodeURIComponent(code)}`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&bgcolor=141418&color=ffffff&data=${encodeURIComponent(pairTarget)}`;
}

export async function exportSyncPayload(): Promise<SyncPayload> {
  const [providers, favorites, watchlist, progress] = await Promise.all([
    storage.providers.getAll(),
    storage.favorites.getAll(),
    storage.watchlist.getAll(),
    storage.progress.getAll(),
  ]);

  return {
    version: 1,
    updatedAt: Date.now(),
    providers,
    favorites,
    watchlist,
    progress,
    profiles: getProfiles(),
    parental: getParentalConfig(),
  };
}

export async function importSyncPayload(payload: SyncPayload): Promise<{ providers: number; favorites: number }> {
  if (!payload || payload.version !== 1) {
    throw new Error('Formato de sincronización inválido');
  }

  let providersCount = 0;
  for (const provider of payload.providers || []) {
    await storage.providers.save(provider);
    providersCount++;
  }

  let favoritesCount = 0;
  for (const fav of payload.favorites || []) {
    await storage.favorites.add(fav);
    favoritesCount++;
  }

  for (const watch of payload.watchlist || []) {
    await storage.watchlist.add(watch);
  }

  for (const prog of payload.progress || []) {
    await storage.progress.save(prog);
  }

  if (Array.isArray(payload.profiles) && payload.profiles.length > 0) {
    saveProfiles(payload.profiles, false);
  }

  if (payload.parental) {
    saveParentalConfig(payload.parental);
  }

  return { providers: providersCount, favorites: favoritesCount };
}

export async function pushSyncToCloud(code: string): Promise<void> {
  const clean = setSyncCode(code);
  if (!clean) throw new Error('Código de sincronización vacío');
  const payload = await exportSyncPayload();
  const res = await fetch(`${SYNC_BASE}/sync/${encodeURIComponent(clean)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Error del servidor de sincronización (${res.status})`);
  }
}

let pushTimer: number | null = null;

/** Debounced background push to cloud whenever user changes favorites, profiles, providers, or progress. */
export function scheduleCloudPush(delayMs = 1500): void {
  const code = getSyncCode();
  if (!code) return;
  if (pushTimer !== null) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    pushTimer = null;
    pushSyncToCloud(code).catch(() => {
      // non-fatal
    });
  }, delayMs);
}

export async function pullSyncFromCloud(code: string): Promise<{ providers: number; favorites: number }> {
  const clean = setSyncCode(code);
  if (!clean) throw new Error('Código de sincronización vacío');
  const res = await fetch(`${SYNC_BASE}/sync/${encodeURIComponent(clean)}`);
  if (res.status === 404) {
    throw new Error('No hay datos guardados todavía para este código');
  }
  if (!res.ok) {
    throw new Error(`Error del servidor de sincronización (${res.status})`);
  }
  const payload = (await res.json()) as SyncPayload;
  return importSyncPayload(payload);
}
