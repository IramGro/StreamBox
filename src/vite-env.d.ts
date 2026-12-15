/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_TMDB_API_KEY: string;
  readonly VITE_OMDB_API_KEY: string;
  readonly VITE_API_URL: string;
  readonly VITE_ENABLE_ANALYTICS: string;
  readonly VITE_ENABLE_CRASH_REPORTING: string;
  readonly VITE_DEV_MOCK_DATA: string;
  readonly VITE_XTREAM_PROXY_URL?: string;
  readonly VITE_MKV_PROXY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// Extend Window for PWA
interface Window {
  deferredPrompt: any;
}

// Extend Navigator for Wake Lock
interface Navigator {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinel>;
  };
}

interface WakeLockSentinel {
  released: boolean;
  type: 'screen';
  addEventListener(type: 'release', listener: () => void): void;
  removeEventListener(type: 'release', listener: () => void): void;
  release(): Promise<void>;
}

// Extend Screen Orientation
interface ScreenOrientation {
  lock(orientation: OrientationLockType): Promise<void>;
  unlock(): void;
  type: string;
  angle: number;
  onchange: ((this: ScreenOrientation, ev: Event) => any) | null;
}