// STREAMBOX - IndexedDB persistence for catalog data (content + categories)

import { openDB } from 'idb';

const DB_NAME = 'streambox-catalog';
const DB_VERSION = 2;

const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('content')) {
      db.createObjectStore('content', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('categories')) {
      db.createObjectStore('categories', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('epg')) {
      db.createObjectStore('epg');
    }
  },
});

export async function loadContentFromDB(): Promise<any[]> {
  try {
    const db = await dbPromise;
    return await db.getAll('content');
  } catch {
    return [];
  }
}

export async function saveContentToDB(item: any): Promise<void> {
  try {
    const db = await dbPromise;
    await db.put('content', item);
  } catch {
    // Ignore quota / private mode errors, memory cache still works
  }
}

export async function saveManyContentToDB(items: any[]): Promise<void> {
  if (!items.length) return;
  try {
    const db = await dbPromise;
    const CHUNK_SIZE = 500;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const tx = db.transaction('content', 'readwrite');
      await Promise.all(chunk.map(item => tx.store.put(item)));
      await tx.done;
    }
  } catch {
    // Ignore quota / private mode errors
  }
}

export async function deleteContentByProviderFromDB(providerId: string): Promise<void> {
  try {
    const db = await dbPromise;
    const all = await db.getAll('content');
    const ids = all.filter(item => item.providerId === providerId).map(item => item.id);
    if (!ids.length) return;
    const tx = db.transaction('content', 'readwrite');
    await Promise.all(ids.map(id => tx.store.delete(id)));
    await tx.done;
  } catch {
    // Ignore
  }
}

export async function loadCategoriesFromDB(): Promise<any[]> {
  try {
    const db = await dbPromise;
    return await db.getAll('categories');
  } catch {
    return [];
  }
}

export async function saveCategoriesToDB(categories: any[]): Promise<void> {
  if (!categories.length) return;
  try {
    const db = await dbPromise;
    const tx = db.transaction('categories', 'readwrite');
    await Promise.all(categories.map(category => tx.store.put(category)));
    await tx.done;
  } catch {
    // Ignore
  }
}

export async function loadEPGFromDB(): Promise<any | undefined> {
  try {
    const db = await dbPromise;
    return await db.get('epg', 'current');
  } catch {
    return undefined;
  }
}

export async function saveEPGToDB(epgData: any): Promise<void> {
  try {
    const db = await dbPromise;
    await db.put('epg', epgData, 'current');
  } catch {
    // Ignore quota / private mode errors
  }
}

export async function deleteEPGFromDB(): Promise<void> {
  try {
    const db = await dbPromise;
    await db.delete('epg', 'current');
  } catch {
    // Ignore
  }
}
