// STREAMBOX - Search Service with Fuse.js

import Fuse from 'fuse.js';
import { storage } from '../storage';
import { UIContentItem, ContentType } from '../../models';

interface SearchIndex {
  items: SearchableItem[];
  lastUpdated: number;
}

interface SearchableItem {
  id: string;
  providerId: string;
  type: ContentType;
  name: string;
  description?: string;
  genres?: string[];
  categories?: string[];
  year?: number;
  streamUrl?: string;
}

interface SearchOptions {
  query: string;
  type?: ContentType[];
  providers?: string[];
  genres?: string[];
  categories?: string[];
  yearFrom?: number;
  yearTo?: number;
  limit?: number;
  threshold?: number;
}

interface SearchResult {
  item: SearchableItem;
  score: number;
  matches: string[];
}

class SearchService {
  private fuse: Fuse<SearchableItem> | null = null;
  private index: SearchIndex | null = null;
  private readonly INDEX_KEY = 'streambox_search_index';
  private readonly MAX_AGE = 24 * 60 * 60 * 1000; // 24 hours

  async initialize(): Promise<void> {
    await this.loadIndex();
    if (!this.index || this.isIndexStale()) {
      await this.rebuildIndex();
    }
  }

  private async loadIndex(): Promise<void> {
    try {
      const stored = localStorage.getItem(this.INDEX_KEY);
      if (stored) {
        this.index = JSON.parse(stored);
        this.buildFuse();
      }
    } catch {
      // Ignore corrupted index
    }
  }

  private isIndexStale(): boolean {
    if (!this.index) return true;
    return Date.now() - this.index.lastUpdated > this.MAX_AGE;
  }

  async rebuildIndex(): Promise<void> {
    try {
      const contentData = await storage.content.getAll({ pageSize: 10000 });
      
      const items: SearchableItem[] = contentData.items.map(item => ({
        id: item.id,
        providerId: item.providerId,
        type: item.type,
        name: item.name,
        description: item.description,
        genres: item.genres,
        categories: item.categories,
        year: item.year,
        streamUrl: item.streamUrl
      }));

      this.index = {
        items,
        lastUpdated: Date.now()
      };

      this.buildFuse();
      await this.saveIndex();
    } catch (err) {
      console.error('Failed to rebuild search index:', err);
    }
  }

  private buildFuse(): void {
    if (!this.index) return;

    this.fuse = new Fuse(this.index.items, {
      keys: [
        { name: 'name', weight: 3 },
        { name: 'description', weight: 1 },
        { name: 'genres', weight: 1 },
        { name: 'categories', weight: 1 }
      ],
      threshold: 0.4,
      includeScore: true,
      includeMatches: true,
      minMatchCharLength: 2,
      ignoreLocation: true,
      findAllMatches: false
    });
  }

  private async saveIndex(): Promise<void> {
    try {
      localStorage.setItem(this.INDEX_KEY, JSON.stringify(this.index));
    } catch {
      // Ignore quota errors
    }
  }

  async search(options: SearchOptions): Promise<SearchResult[]> {
    if (!this.fuse || !this.index) {
      await this.initialize();
    }

    if (!this.fuse) return [];

    const { query, type, providers, genres, categories, yearFrom, yearTo, limit = 50, threshold } = options;

    if (!query.trim()) {
      // Return recent/popular items when no query
      return this.getRecentItems(limit, { type, providers, genres, categories, yearFrom, yearTo });
    }

    // Use custom threshold if provided
    if (threshold !== undefined) {
      this.fuse.setCollection(this.index!.items);
      (this.fuse as any).options.threshold = threshold;
    }

    const fuseResults = this.fuse.search(query, { limit: limit * 2 });

    // Filter and map results
    const results: SearchResult[] = [];
    
    for (const result of fuseResults) {
      const item = result.item;
      
      // Apply filters
      if (type && type.length && !type.includes(item.type)) continue;
      if (providers && providers.length && !providers.includes(item.providerId)) continue;
      if (genres && genres.length && (!item.genres || !genres.some(g => item.genres!.includes(g)))) continue;
      if (categories && categories.length && (!item.categories || !categories.some(c => item.categories!.includes(c)))) continue;
      if (yearFrom && (!item.year || item.year < yearFrom)) continue;
      if (yearTo && (!item.year || item.year > yearTo)) continue;

      results.push({
        item,
        score: result.score || 0,
        matches: result.matches?.map(m => m.key || '').filter(Boolean) || []
      });

      if (results.length >= limit) break;
    }

    return results;
  }

  private getRecentItems(
    limit: number,
    filters: { type?: ContentType[]; providers?: string[]; genres?: string[]; categories?: string[]; yearFrom?: number; yearTo?: number }
  ): SearchResult[] {
    if (!this.index) return [];

    let items = [...this.index.items];

    // Apply filters
    if (filters.type?.length) {
      items = items.filter(i => filters.type!.includes(i.type));
    }
    if (filters.providers?.length) {
      items = items.filter(i => filters.providers!.includes(i.providerId));
    }
    if (filters.genres?.length) {
      items = items.filter(i => i.genres && filters.genres!.some(g => i.genres!.includes(g)));
    }
    if (filters.categories?.length) {
      items = items.filter(i => i.categories && filters.categories!.some(c => i.categories!.includes(c)));
    }
    if (filters.yearFrom) {
      items = items.filter(i => (i.year || 0) >= filters.yearFrom!);
    }
    if (filters.yearTo) {
      items = items.filter(i => (i.year || 0) <= filters.yearTo!);
    }

    // Sort by name for consistent results
    items.sort((a, b) => a.name.localeCompare(b.name));

    return items.slice(0, limit).map(item => ({
      item,
      score: 0,
      matches: []
    }));
  }

  async addToIndex(item: UIContentItem): Promise<void> {
    if (!this.index) await this.initialize();
    
    const searchableItem: SearchableItem = {
      id: item.id,
      providerId: item.providerId,
      type: item.type,
      name: item.name,
      description: item.description,
      genres: item.genres,
      categories: item.categories,
      year: item.year,
      streamUrl: item.streamUrl
    };

    this.index!.items.push(searchableItem);
    this.buildFuse();
    await this.saveIndex();
  }

  async removeFromIndex(contentId: string): Promise<void> {
    if (!this.index) return;
    
    this.index.items = this.index.items.filter(i => i.id !== contentId);
    this.buildFuse();
    await this.saveIndex();
  }

  async clearIndex(): Promise<void> {
    this.index = null;
    this.fuse = null;
    localStorage.removeItem(this.INDEX_KEY);
  }

  getIndexStats(): { itemCount: number; lastUpdated: number | null; isStale: boolean } {
    return {
      itemCount: this.index?.items.length || 0,
      lastUpdated: this.index?.lastUpdated || null,
      isStale: this.isIndexStale()
    };
  }
}

// Singleton instance
let searchServiceInstance: SearchService | null = null;

export function getSearchService(): SearchService {
  if (!searchServiceInstance) {
    searchServiceInstance = new SearchService();
  }
  return searchServiceInstance;
}

export function resetSearchService(): void {
  searchServiceInstance = null;
}