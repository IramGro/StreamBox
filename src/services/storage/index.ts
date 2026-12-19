// Simple Storage Service - MVP

import {
  loadContentFromDB,
  saveContentToDB,
  saveManyContentToDB,
  deleteContentByProviderFromDB,
  loadCategoriesFromDB,
  saveCategoriesToDB,
  loadEPGFromDB,
  saveEPGToDB,
  deleteEPGFromDB,
} from './db';

const memoryStorage = {
  providers: new Map(),
  content: new Map(),
  categories: new Map(),
  progress: new Map(),
  favorites: new Map(),
  watchlist: new Map(),
  prefs: new Map(),
};

const storage = {
  initialize: async () => {
    try {
      const saved = localStorage.getItem('streambox_providers');
      if (saved) {
        const providers = JSON.parse(saved);
        providers.forEach(p => memoryStorage.providers.set(p.id, p));
      }
      const savedPrefs = localStorage.getItem('streambox_prefs');
      if (savedPrefs) {
        const prefs = JSON.parse(savedPrefs);
        Object.entries(prefs).forEach(([k, v]) => memoryStorage.prefs.set(k, v));
      }
      const savedProgress = localStorage.getItem('streambox_progress_v1');
      if (savedProgress) {
        const list = JSON.parse(savedProgress);
        if (Array.isArray(list)) list.forEach((p: any) => p?.id && memoryStorage.progress.set(p.id, p));
      }
      const savedFavorites = localStorage.getItem('streambox_favorites_v1');
      if (savedFavorites) {
        const list = JSON.parse(savedFavorites);
        if (Array.isArray(list)) list.forEach((f: any) => f?.id && memoryStorage.favorites.set(f.id, f));
      }
      const savedWatchlist = localStorage.getItem('streambox_watchlist_v1');
      if (savedWatchlist) {
        const list = JSON.parse(savedWatchlist);
        if (Array.isArray(list)) list.forEach((w: any) => w?.id && memoryStorage.watchlist.set(w.id, w));
      }

      // Restore catalog from IndexedDB
      const [savedContent, savedCategories] = await Promise.all([
        loadContentFromDB(),
        loadCategoriesFromDB(),
      ]);
      savedContent.forEach(item => memoryStorage.content.set(item.id, item));
      savedCategories.forEach(category => memoryStorage.categories.set(category.id, category));
    } catch {}
  },

  prefs: {
    get: (key: string, defaultValue: any) => {
      const val = memoryStorage.prefs.get(key);
      if (val === undefined) {
        const stored = localStorage.getItem('streambox_' + key);
        if (stored !== null) {
          try {
            return JSON.parse(stored);
          } catch {
            return defaultValue;
          }
        }
        return defaultValue;
      }
      return val;
    },
    set: (key: string, value: any) => {
      memoryStorage.prefs.set(key, value);
      try {
        localStorage.setItem('streambox_' + key, JSON.stringify(value));
      } catch { /* ignore */ }
    },
    remove: (key: string) => {
      memoryStorage.prefs.delete(key);
      localStorage.removeItem('streambox_' + key);
    },
  },

  providers: {
    getAll: async () => Array.from(memoryStorage.providers.values()),
    getById: async (id: string) => memoryStorage.providers.get(id),
    getByIdSync: (id: string) => memoryStorage.providers.get(id),
    save: async (provider: any) => {
      memoryStorage.providers.set(provider.id, provider);
      try {
        const all = Array.from(memoryStorage.providers.values());
        localStorage.setItem('streambox_providers', JSON.stringify(all));
      } catch { /* ignore */ }
    },
    remove: async (id: string) => {
      memoryStorage.providers.delete(id);
      try {
        const all = Array.from(memoryStorage.providers.values());
        localStorage.setItem('streambox_providers', JSON.stringify(all));
      } catch { /* ignore */ }
    },
  },

  content: {
    getAll: async (options: any = {}) => {
      let items = Array.from(memoryStorage.content.values());
      
      if (options.providers?.length) {
        items = items.filter(i => options.providers.includes(i.providerId));
      }
      if (options.type?.length) {
        items = items.filter(i => options.type.includes(i.type));
      }
      if (options.seriesId) {
        items = items.filter(i => i.seriesId === options.seriesId);
      }
      if (options.query) {
        const q = options.query.toLowerCase();
        items = items.filter(i => 
          i.name.toLowerCase().includes(q) || 
          i.description?.toLowerCase().includes(q)
        );
      }
      if (options.categories?.length) {
        items = items.filter(i => options.categories.some((c: string) => i.categories.includes(c)));
      }
      if (options.genres?.length) {
        items = items.filter(i => options.genres.some((g: string) => i.genres.includes(g)));
      }
      if (options.yearFrom) {
        items = items.filter(i => (i.year || 0) >= options.yearFrom);
      }
      if (options.yearTo) {
        items = items.filter(i => (i.year || 0) <= options.yearTo);
      }

      if (options.sortBy) {
        const order = options.sortOrder === 'asc' ? 1 : -1;
        items.sort((a, b) => {
          const aVal = a[options.sortBy];
          const bVal = b[options.sortBy];
          if (aVal === undefined) return -1 * order;
          if (bVal === undefined) return 1 * order;
          if (aVal < bVal) return -1 * order;
          if (aVal > bVal) return 1 * order;
          return 0;
        });
      } else if (!options.pageSize || options.pageSize < 5000) {
        items.sort((a, b) => a.name.localeCompare(b.name));
      }

      const page = options.page || 1;
      const pageSize = options.pageSize || 50;
      const start = (page - 1) * pageSize;
      const end = start + pageSize;

      return {
        items: items.slice(start, end),
        total: items.length,
        page,
        pageSize,
        hasMore: end < items.length
      };
    },
    getById: async (id: string) => memoryStorage.content.get(id),
    save: async (item: any) => {
      memoryStorage.content.set(item.id, item);
      await saveContentToDB(item);
    },
    saveMany: async (items: any[]) => {
      items.forEach(item => memoryStorage.content.set(item.id, item));
      await saveManyContentToDB(items);
    },
    deleteByProvider: async (providerId: string) => {
      let count = 0;
      for (const [id, item] of memoryStorage.content.entries()) {
        if (item.providerId === providerId) {
          memoryStorage.content.delete(id);
          count++;
        }
      }
      await deleteContentByProviderFromDB(providerId);
      return count;
    }
  },

  categories: {
    getAll: async (providerId?: string, contentType?: string) => {
      let items = Array.from(memoryStorage.categories.values());
      if (providerId) items = items.filter(c => c.providerId === providerId);
      if (contentType) items = items.filter(c => c.contentType === contentType);
      return items;
    },
    save: async (category: any) => {
      memoryStorage.categories.set(category.id, category);
      await saveCategoriesToDB([category]);
    },
    saveMany: async (categories: any[]) => {
      categories.forEach(c => memoryStorage.categories.set(c.id, c));
      await saveCategoriesToDB(categories);
    },
  },

  progress: {
    get: async (contentId: string) => memoryStorage.progress.get(contentId),
    save: async (progress: any) => {
      memoryStorage.progress.set(progress.id, progress);
      try {
        localStorage.setItem('streambox_progress_v1', JSON.stringify(Array.from(memoryStorage.progress.values())));
      } catch { /* ignore */ }
    },
    remove: async (id: string) => {
      memoryStorage.progress.delete(id);
      try {
        localStorage.setItem('streambox_progress_v1', JSON.stringify(Array.from(memoryStorage.progress.values())));
      } catch { /* ignore */ }
    },
    getAll: async () => Array.from(memoryStorage.progress.values()),
  },

  favorites: {
    getAll: async () => Array.from(memoryStorage.favorites.values()),
    add: async (favorite: any) => {
      memoryStorage.favorites.set(favorite.id, favorite);
      try {
        localStorage.setItem('streambox_favorites_v1', JSON.stringify(Array.from(memoryStorage.favorites.values())));
      } catch { /* ignore */ }
    },
    remove: async (contentId: string, profileId?: string) => {
      for (const [id, fav] of memoryStorage.favorites.entries()) {
        if (fav.contentId === contentId && (!profileId || (fav.profileId || 'default') === profileId)) {
          memoryStorage.favorites.delete(id);
        }
      }
      try {
        localStorage.setItem('streambox_favorites_v1', JSON.stringify(Array.from(memoryStorage.favorites.values())));
      } catch { /* ignore */ }
    },
  },

  watchlist: {
    getAll: async (limit?: number) => {
      let items = Array.from(memoryStorage.watchlist.values());
      items.sort((a, b) => b.addedAt - a.addedAt);
      return limit ? items.slice(0, limit) : items;
    },
    add: async (item: any) => {
      memoryStorage.watchlist.set(item.id, item);
      try {
        localStorage.setItem('streambox_watchlist_v1', JSON.stringify(Array.from(memoryStorage.watchlist.values())));
      } catch { /* ignore */ }
    },
    remove: async (contentId: string) => {
      for (const [id, item] of memoryStorage.watchlist.entries()) {
        if (item.contentId === contentId) memoryStorage.watchlist.delete(id);
      }
      try {
        localStorage.setItem('streambox_watchlist_v1', JSON.stringify(Array.from(memoryStorage.watchlist.values())));
      } catch { /* ignore */ }
    },
  },

  searchHistory: {
    getAll: async (limit = 10) => [],
    add: async () => {},
    clear: async () => {},
  },

  epg: {
    get: async () => {
      try {
        const dbData = await loadEPGFromDB();
        if (dbData) return dbData;

        // Migrate legacy localStorage EPG (may never fit the 5 MB quota)
        const saved = localStorage.getItem('streambox_epg');
        if (saved) {
          const parsed = JSON.parse(saved);
          await saveEPGToDB(parsed);
          localStorage.removeItem('streambox_epg');
          return parsed;
        }
      } catch {}
      return undefined;
    },
    save: async (epgData: any) => {
      await saveEPGToDB(epgData);
      try { localStorage.removeItem('streambox_epg'); } catch {}
    },
    delete: async () => {
      await deleteEPGFromDB();
      try { localStorage.removeItem('streambox_epg'); } catch {}
    },
  },

  settings: {
    get: async () => {
      try {
        const saved = localStorage.getItem('streambox_settings');
        if (saved) return JSON.parse(saved);
      } catch {}
      return undefined;
    },
    save: async (settings: any) => {
      try {
        localStorage.setItem('streambox_settings', JSON.stringify(settings));
      } catch {}
    },
  },

  sync: {
    providerContent: async (providerId: string, content: any[], categories: any[]) => {
      return { content: { added: 0, updated: 0, deleted: 0, errors: [] }, categories: { added: 0, updated: 0, deleted: 0, errors: [] } };
    }
  },

  maintenance: {
    cleanupOldProgress: async () => 0,
    cleanupOldSearchHistory: async () => 0,
    getStorageUsage: async () => ({ used: 0, quota: 0, details: {} }),
    exportData: async () => ({
      providers: Array.from(memoryStorage.providers.values()),
      content: Array.from(memoryStorage.content.values()),
      categories: Array.from(memoryStorage.categories.values()),
      progress: Array.from(memoryStorage.progress.values()),
      favorites: Array.from(memoryStorage.favorites.values()),
      watchlist: Array.from(memoryStorage.watchlist.values()),
    }),
    importData: async (data: any) => {
      if (data.providers) data.providers.forEach((p: any) => memoryStorage.providers.set(p.id, p));
      if (data.content) data.content.forEach((c: any) => memoryStorage.content.set(c.id, c));
      if (data.categories) data.categories.forEach((c: any) => memoryStorage.categories.set(c.id, c));
      if (data.progress) data.progress.forEach((p: any) => memoryStorage.progress.set(p.id, p));
      if (data.favorites) data.favorites.forEach((f: any) => memoryStorage.favorites.set(f.id, f));
      if (data.watchlist) data.watchlist.forEach((w: any) => memoryStorage.watchlist.set(w.id, w));
    },
    clearAllData: async () => {
      memoryStorage.providers.clear();
      memoryStorage.content.clear();
      memoryStorage.categories.clear();
      memoryStorage.progress.clear();
      memoryStorage.favorites.clear();
      memoryStorage.watchlist.clear();
    },
  },
};

export { storage };