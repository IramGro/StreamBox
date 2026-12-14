// PWA Initialization

export async function initPWA(): Promise<void> {
  // In dev the plugin serves a virtual worker, so don't register /sw.js manually.
  const isProduction = import.meta.env.PROD;
  let registration: ServiceWorkerRegistration | undefined;

  if ('serviceWorker' in navigator && isProduction) {
    try {
      registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/'
      });

      console.log('[PWA] Service Worker registered:', registration.scope);

      // Handle updates
      registration.addEventListener('updatefound', () => {
        const newWorker = registration?.installing;
        if (newWorker) {
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // New version available
              console.log('[PWA] New version available');
              dispatchPWAUpdateEvent('available');
            }
          });
        }
      });

      // Listen for controller change (new SW activated)
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });

    } catch (error) {
      console.error('[PWA] Service Worker registration failed:', error);
    }
  }

  // Check for existing update
  if (registration && 'serviceWorker' in navigator) {
    try {
      const readyRegistration = await navigator.serviceWorker.ready;
      if (readyRegistration.waiting) {
        dispatchPWAUpdateEvent('available');
      }
    } catch {
      // Ignore: service worker not available
    }
  }

  // Handle online/offline
  window.addEventListener('online', () => {
    dispatchPWAUpdateEvent('online');
  });

  window.addEventListener('offline', () => {
    dispatchPWAUpdateEvent('offline');
  });

  // Handle beforeinstallprompt
  let deferredPrompt: any = null;
  window.addEventListener('beforeinstallprompt', (e: any) => {
    e.preventDefault();
    deferredPrompt = e;
    dispatchPWAUpdateEvent('installable', { prompt: deferredPrompt });
  });

  window.addEventListener('appinstalled', () => {
    console.log('[PWA] App installed');
    deferredPrompt = null;
    dispatchPWAUpdateEvent('installed');
  });
}

function dispatchPWAUpdateEvent(type: string, detail?: any): void {
  window.dispatchEvent(new CustomEvent(`pwa:${type}`, { detail }));
}

// PWA Update Manager
export class PWAUpdateManager {
  private registration: ServiceWorkerRegistration | null = null;
  private updateAvailable = false;

  async initialize(): Promise<void> {
    if (!('serviceWorker' in navigator)) return;

    this.registration = await navigator.serviceWorker.ready;
    
    this.registration.addEventListener('updatefound', () => {
      const newWorker = this.registration!.installing;
      if (newWorker) {
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            this.updateAvailable = true;
            dispatchPWAUpdateEvent('available');
          }
        });
      }
    });
  }

  isUpdateAvailable(): boolean {
    return this.updateAvailable;
  }

  async applyUpdate(): Promise<void> {
    if (!this.registration?.waiting) return;

    this.registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    
    // Wait for controller change
    return new Promise(resolve => {
      const handleControllerChange = () => {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
        window.location.reload();
        resolve();
      };
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    });
  }

  async promptInstall(): Promise<boolean> {
    const promptEvent = (window as any).deferredPrompt;
    if (!promptEvent) return false;

    promptEvent.prompt();
    const result = await promptEvent.userChoice;
    return result.outcome === 'accepted';
  }
}

export const pwaUpdateManager = new PWAUpdateManager();

// Offline Support
export function setupOfflineSupport(): void {
  // Cache critical resources
  if ('caches' in window) {
    caches.open('streambox-critical-v1').then(cache => {
      cache.addAll([
        '/',
        '/index.html',
        '/manifest.webmanifest'
      ]).catch(console.error);
    });
  }

  // Handle offline fallback
  window.addEventListener('offline', () => {
    document.body.classList.add('offline');
  });

  window.addEventListener('online', () => {
    document.body.classList.remove('offline');
  });
}

// Network Status
export function getNetworkStatus(): { online: boolean; type?: string; downlink?: number } {
  const online = navigator.onLine;
  const connection = (navigator as any).connection;
  
  return {
    online,
    type: connection?.effectiveType,
    downlink: connection?.downlink
  };
}