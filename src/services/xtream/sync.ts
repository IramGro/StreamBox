// STREAMBOX - Xtream Codes API Synchronization Service
//
// Diseño de sincronización pensado para proveedores con rate-limit (HTTP 429):
//  - Muy pocas peticiones por sync (2 por sección + EPG opcional).
//  - Series: se guardan solo los metadatos del listado get_series.
//  - Episodios: se descargan bajo demanda con syncSeriesEpisodes() al abrir una serie.
//  - Reintentos automáticos con espera cuando el servidor responde 429.

import { storage } from '../storage';
import type { Provider } from '../../models';
import { parseXMLTV, generateEPGData } from '../parsers/epg';

const XTREAM_ENDPOINTS = {
  liveCategories: 'player_api.php?action=get_live_categories',
  vodCategories: 'player_api.php?action=get_vod_categories',
  seriesCategories: 'player_api.php?action=get_series_categories',
  liveStreams: 'player_api.php?action=get_live_streams',
  vodStreams: 'player_api.php?action=get_vod_streams',
  seriesList: 'player_api.php?action=get_series',
  seriesInfo: 'player_api.php?action=get_series_info',
};

const MIN_REQUEST_INTERVAL_MS = 500;
const MAX_EPG_BYTES = 30 * 1024 * 1024;

interface XtreamCategory {
  category_id: string;
  category_name: string;
  parent_id?: number;
}

interface XtreamLiveStream {
  num: number;
  name: string;
  stream_type: string;
  stream_id: number;
  stream_icon: string;
  epg_channel_id: string;
  added: string;
  category_id: string;
  custom_sid: string;
  tv_archive: number;
  tv_archive_duration: number;
  direct_source: string;
  container_extension?: string;
}

interface XtreamVodStream {
  num: number;
  name: string;
  stream_type: string;
  stream_id: number;
  stream_icon: string;
  rating: string;
  rating_5based: number;
  added: number;
  category_id: string;
  container_extension: string;
  custom_sid: string;
  direct_source: string;
}

interface XtreamAudioTrack {
  index: number;
  codec_name: string;
  codec_long_name?: string;
  codec_type: string;
  codec_time_base?: string;
  codec_tag_string?: string;
  codec_tag?: string;
  sample_fmt?: string;
  sample_rate: string;
  channels: number;
  channel_layout: string;
  bits_per_sample?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  time_base?: string;
  start_pts?: number;
  start_time?: string;
  duration_ts?: number;
  duration?: string;
  bit_rate?: string;
  max_bit_rate?: string;
  nb_frames?: string;
  disposition?: {
    default?: number;
    dub?: number;
    original?: number;
    comment?: number;
    lyrics?: number;
    karaoke?: number;
    forced?: number;
    hearing_impaired?: number;
    visual_impaired?: number;
    clean_effects?: number;
    attached_pic?: number;
    timed_thumbnails?: number;
  };
  tags?: {
    creation_time?: string;
    language?: string;
    handler_name?: string;
  };
}

interface XtreamSubtitleTrack {
  index: number;
  codec_name: string;
  codec_long_name?: string;
  codec_type: string;
  codec_time_base?: string;
  codec_tag_string?: string;
  codec_tag?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  time_base?: string;
  start_pts?: number;
  start_time?: string;
  duration_ts?: number;
  duration?: string;
  bit_rate?: string;
  nb_frames?: number;
  disposition?: {
    default?: number;
    dub?: number;
    original?: number;
    comment?: number;
    lyrics?: number;
    karaoke?: number;
    forced?: number;
    hearing_impaired?: number;
    visual_impaired?: number;
    clean_effects?: number;
    attached_pic?: number;
    timed_thumbnails?: number;
  };
  tags?: {
    creation_time?: string;
    language?: string;
    handler_name?: string;
    title?: string;
  };
}

interface XtreamVodInfo {
  info?: {
    audio?: XtreamAudioTrack | XtreamAudioTrack[];
    subtitle?: XtreamSubtitleTrack | XtreamSubtitleTrack[];
    video?: any;
    bitrate?: number;
    rating?: string;
    releasedate?: string;
    [key: string]: any;
  };
  movie_data?: {
    stream_id: number;
    name: string;
    title: string;
    year?: string;
    added?: string;
    category_id?: string;
    category_ids?: number[];
    container_extension?: string;
    custom_sid?: string;
    direct_source?: string;
    tmdb_id?: string;
    cover_big?: string;
    movie_image?: string;
    release_date?: string;
    episode_run_time?: string;
    youtube_trailer?: string;
    director?: string;
    actors?: string;
    cast?: string;
    description?: string;
    plot?: string;
    age?: string;
    mpaa_rating?: string;
    rating_count_kinopoisk?: number;
    country?: string;
    genre?: string;
    backdrop_path?: string[];
    duration_secs?: number;
    duration?: string;
    [key: string]: any;
  };
}

interface XtreamSeriesInfo {
  info?: {
    name: string;
    cover?: string;
    plot?: string;
    cast?: string;
    director?: string;
    genre?: string;
    releaseDate?: string;
    last_modified?: string;
    rating?: string;
    rating_5based?: number;
    backdrop_path?: string[];
    youtube_trailer?: string;
    country?: string;
    audio?: XtreamAudioTrack | XtreamAudioTrack[];
    subtitle?: XtreamSubtitleTrack | XtreamSubtitleTrack[];
    [key: string]: any;
  };
  episodes?: { [season: string]: XtreamEpisode[] };
}

// Series list item (from get_series endpoint)
interface XtreamSeriesItem {
  num?: number;
  name: string;
  series_id: number | string;
  cover?: string;
  plot?: string;
  cast?: string;
  director?: string;
  genre?: string;
  releaseDate?: string;
  last_modified?: string;
  rating?: string;
  rating_5based?: number;
  backdrop_path?: string[];
  youtube_trailer?: string;
  episode_run_time?: string;
  category_id?: string;
}

interface XtreamEpisode {
  id: number;
  season?: number;
  episode_num: number;
  title: string;
  container_extension?: string;
  info?: {
    plot?: string;
    duration?: string;
    rating?: string;
    releasedate?: string;
    episode_name?: string;
    container_extension?: string;
    stream_type?: string;
    stream_id?: number;
  };
}

interface SyncCounters {
  added: number;
  updated: number;
  categories: { added: number; updated: number };
  errors: string[];
}

interface SyncAllResult {
  content: { added: number; updated: number; deleted: number; errors: string[] };
  categories: { added: number; updated: number; deleted: number; errors: string[] };
  epg: { programs: number; errors: string[] };
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

class XtreamSyncService {
  private baseUrl: string;
  private username: string;
  private password: string;
  private providerId: string;
  private abortController: AbortController | null = null;
  private lastRequestAt = 0;

  constructor(provider: Provider) {
    this.providerId = provider.id;
    this.baseUrl = provider.config.baseUrl || provider.config.url || '';
    this.username = provider.config.username || '';
    this.password = provider.config.password || '';
  }

  // ---------- Helpers ----------

  private getBaseUrl(): string {
    const provider = storage.providers.getByIdSync(this.providerId);
    const serverInfo = provider?.config?.serverInfo;
    if (serverInfo) {
      const protocol = serverInfo.server_protocol === 'https' ? 'https' : 'http';
      const port = serverInfo.server_protocol === 'https' ? serverInfo.https_port : serverInfo.port;
      return `${protocol}://${serverInfo.url}:${port}`;
    }
    const base = this.baseUrl.replace(/\/$/, '');
    if (!base) return 'http://localhost';
    if (/:\d+$/.test(base)) return base;
    return `${base}:8080`;
  }

  private getAuthParams(): string {
    return `username=${encodeURIComponent(this.username)}&password=${encodeURIComponent(this.password)}`;
  }

  private fixImageUrl(url?: string): string | undefined {
    if (!url) return undefined;
    const trimmed = url.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    return `${this.getBaseUrl()}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  }

  private parseDate(value?: string | number): number | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'number') return Number.isFinite(value) ? value * 1000 : undefined;
    const asNumber = parseInt(value, 10);
    if (!isNaN(asNumber) && /^\d+$/.test(value)) return asNumber * 1000;
    const parsed = Date.parse(value);
    return isNaN(parsed) ? undefined : parsed;
  }

  private parseDuration(value?: string): number | undefined {
    if (!value) return undefined;
    if (value.includes(':')) {
      const parts = value.split(':').map(part => parseInt(part, 10) || 0);
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
    }
    const minutes = parseInt(value, 10);
    return isNaN(minutes) ? undefined : minutes * 60;
  }

  private async pace(): Promise<void> {
    const wait = this.lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastRequestAt = Date.now();
  }

  private isAborted(): boolean {
    return this.abortController?.signal.aborted === true;
  }

  private async fetchWithRetry(url: string, accept: string): Promise<Response> {
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (this.isAborted()) throw new Error('Sincronización cancelada');
      await this.pace();
      const response = await fetch(url, {
        signal: this.abortController?.signal,
        headers: { Accept: accept, 'User-Agent': 'STREAMBOX/1.0' },
      });

      if (response.status === 429 && attempt < maxAttempts) {
        const retryAfter = parseInt(response.headers.get('retry-after') || '', 10);
        const waitMs = !isNaN(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : Math.min(3000 * attempt, 20000);
        await sleep(waitMs);
        continue;
      }

      if (response.status === 429) {
        throw new Error('HTTP 429: el servidor limitó las peticiones. Espera un minuto y reintenta.');
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`);
      }

      return response;
    }

    throw new Error('No se pudo completar la petición');
  }

  private async fetchJson<T>(endpoint: string): Promise<T> {
    let url = `${this.getBaseUrl()}/${endpoint}&${this.getAuthParams()}`;

    // Si estamos en HTTPS (Vercel), usar el proxy de Cloudflare para evitar Mixed Content
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      const proxyBase = (import.meta as any).env?.VITE_XTREAM_PROXY_URL || '';
      if (proxyBase) {
        url = `${proxyBase}?url=${encodeURIComponent(url)}`;
      }
    }

    const response = await this.fetchWithRetry(url, 'application/json');
    return response.json();
  }

  async cancel(): Promise<void> {
    this.abortController?.abort();
  }

  // ---------- Público ----------

  async syncAll(onProgress?: (
    stage: string,
    current: number,
    total: number,
    stats?: { added: number; updated: number; errors: string[] }
  ) => void): Promise<SyncAllResult> {
    this.abortController = new AbortController();
    this.lastRequestAt = 0;

    const errors: string[] = [];
    let contentAdded = 0;
    let contentUpdated = 0;
    let categoriesAdded = 0;
    let categoriesUpdated = 0;
    let epgPrograms = 0;

    try {
      onProgress?.('Canales en vivo', 0, 4, { added: contentAdded, updated: contentUpdated, errors });
      const live = await this.syncLiveTV();
      contentAdded += live.added;
      contentUpdated += live.updated;
      categoriesAdded += live.categories.added;
      categoriesUpdated += live.categories.updated;
      errors.push(...live.errors);

      onProgress?.('Películas', 1, 4, { added: contentAdded, updated: contentUpdated, errors });
      const vod = await this.syncVOD();
      contentAdded += vod.added;
      contentUpdated += vod.updated;
      categoriesAdded += vod.categories.added;
      categoriesUpdated += vod.categories.updated;
      errors.push(...vod.errors);

      onProgress?.('Series', 2, 4, { added: contentAdded, updated: contentUpdated, errors });
      const series = await this.syncSeries();
      contentAdded += series.added;
      contentUpdated += series.updated;
      categoriesAdded += series.categories.added;
      categoriesUpdated += series.categories.updated;
      errors.push(...series.errors);

      onProgress?.('Guía EPG', 3, 4, { added: contentAdded, updated: contentUpdated, errors });
      const epg = await this.syncEPG();
      epgPrograms = epg.programs;
      errors.push(...epg.errors);

      onProgress?.('Completado', 4, 4, { added: contentAdded, updated: contentUpdated, errors });

      return {
        content: { added: contentAdded, updated: contentUpdated, deleted: 0, errors },
        categories: { added: categoriesAdded, updated: categoriesUpdated, deleted: 0, errors: [] },
        epg: { programs: epgPrograms, errors: epg.errors },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      errors.push(message);
      throw new Error(message);
    }
  }

  /**
   * Descarga los episodios de una serie concreta (1 sola petición get_series_info).
   * Se usa de forma perezosa cuando el usuario abre la serie.
   */
  async syncSeriesEpisodes(seriesContentId: string): Promise<number> {
    this.abortController = this.abortController || new AbortController();
    const series = await storage.content.getById(seriesContentId);
    if (!series) return 0;

    const xtreamSeriesId = series.metadata?.xtreamSeriesId;
    if (xtreamSeriesId === undefined || xtreamSeriesId === null || xtreamSeriesId === '') return 0;

    const info = await this.getSeriesDetails(String(xtreamSeriesId));
    if (!info || !info.episodes) return 0;

    return this.saveSeriesEpisodes(series, info);
  }

  async getSeriesDetails(seriesId: string): Promise<XtreamSeriesInfo | null> {
    try {
      return await this.fetchJson<XtreamSeriesInfo>(
        `${XTREAM_ENDPOINTS.seriesInfo}&series_id=${encodeURIComponent(seriesId)}`
      );
    } catch {
      return null;
    }
  }

  // ---------- Live TV ----------

  private async syncLiveTV(): Promise<SyncCounters> {
    const errors: string[] = [];
    let added = 0;
    let updated = 0;
    let catAdded = 0;
    let catUpdated = 0;

    try {
      const categories = await this.fetchJson<XtreamCategory[]>(XTREAM_ENDPOINTS.liveCategories);
      const categoryNames = new Map<string, string>();
      const categoryList = Array.isArray(categories) ? categories : [];
      const existingCategories = await storage.categories.getAll(this.providerId, 'live');
      const newCategories: any[] = [];

      for (const cat of categoryList) {
        categoryNames.set(String(cat.category_id), cat.category_name);
        const catId = `live_cat_${this.providerId}_${cat.category_id}`;
        if (!existingCategories.some(c => c.id === catId)) {
          newCategories.push({
            id: catId,
            providerId: this.providerId,
            contentType: 'live',
            name: cat.category_name,
            externalId: String(cat.category_id),
            order: catAdded,
          });
          catAdded++;
        } else {
          catUpdated++;
        }
      }
      if (newCategories.length) await storage.categories.saveMany(newCategories);

      const streams = await this.fetchJson<XtreamLiveStream[]>(XTREAM_ENDPOINTS.liveStreams);
      if (!Array.isArray(streams)) throw new Error('get_live_streams no devolvió una lista');

      const items: any[] = [];
      for (const stream of streams) {
        const contentId = `live_${this.providerId}_${stream.stream_id}`;
        const existing = await storage.content.getById(contentId);
        const addedAt = this.parseDate(stream.added) || Date.now();
        const ext = stream.container_extension || 'm3u8';
        const categoryName = categoryNames.get(String(stream.category_id));

        items.push({
          id: contentId,
          providerId: this.providerId,
          type: 'live',
          name: stream.name,
          description: '',
          poster: this.fixImageUrl(stream.stream_icon),
          logo: this.fixImageUrl(stream.stream_icon),
          genres: categoryName ? [categoryName] : ['General'],
          categories: stream.category_id ? [`live_cat_${this.providerId}_${stream.category_id}`] : [],
          year: new Date(addedAt).getFullYear(),
          streamUrl: `${this.getBaseUrl()}/live/${this.username}/${this.password}/${stream.stream_id}.${ext}`,
          group: categoryName,
          metadata: {
            xtreamId: stream.stream_id,
            epgChannelId: stream.epg_channel_id,
            tvArchive: stream.tv_archive,
            tvArchiveDuration: stream.tv_archive_duration,
            directSource: stream.direct_source,
            headers: { 'User-Agent': 'STREAMBOX/1.0 (compatible; HLS.js)', 'Referer': this.getBaseUrl() },
          },
          availability: 'available',
          createdAt: existing?.createdAt || addedAt,
          updatedAt: Date.now(),
        });

        if (existing) updated++;
        else added++;
      }

      await storage.content.saveMany(items);
    } catch (err) {
      errors.push(`Live TV: ${err instanceof Error ? err.message : 'Error'}`);
    }

    return { added, updated, categories: { added: catAdded, updated: catUpdated }, errors };
  }

  // ---------- VOD / Películas ----------

  private async syncVOD(): Promise<SyncCounters> {
    const errors: string[] = [];
    let added = 0;
    let updated = 0;
    let catAdded = 0;
    let catUpdated = 0;

    try {
      const categories = await this.fetchJson<XtreamCategory[]>(XTREAM_ENDPOINTS.vodCategories);
      const categoryNames = new Map<string, string>();
      const categoryList = Array.isArray(categories) ? categories : [];
      const existingCategories = await storage.categories.getAll(this.providerId, 'movie');
      const newCategories: any[] = [];

      for (const cat of categoryList) {
        categoryNames.set(String(cat.category_id), cat.category_name);
        const catId = `vod_cat_${this.providerId}_${cat.category_id}`;
        if (!existingCategories.some(c => c.id === catId)) {
          newCategories.push({
            id: catId,
            providerId: this.providerId,
            contentType: 'movie',
            name: cat.category_name,
            externalId: String(cat.category_id),
            order: catAdded,
          });
          catAdded++;
        } else {
          catUpdated++;
        }
      }
      if (newCategories.length) await storage.categories.saveMany(newCategories);

      const streams = await this.fetchJson<XtreamVodStream[]>(XTREAM_ENDPOINTS.vodStreams);
      if (!Array.isArray(streams)) throw new Error('get_vod_streams no devolvió una lista');

      const items: any[] = [];
      for (const stream of streams) {
        const contentId = `vod_${this.providerId}_${stream.stream_id}`;
        const existing = await storage.content.getById(contentId);
        const ext = stream.container_extension || 'mp4';
        const addedNum = Number(stream.added);
        const addedAt = Number.isFinite(addedNum) && addedNum > 0 ? addedNum * 1000 : Date.now();
        const categoryName = categoryNames.get(String(stream.category_id));
        const rating = stream.rating_5based
          ? stream.rating_5based * 2
          : (stream.rating ? parseFloat(stream.rating) : undefined);

        // Preserve existing track metadata if available
        const existingMetadata = existing?.metadata || {};
        const existingTracks = existingMetadata.audioTracks || existingMetadata.subtitleTracks ? {
          audioTracks: existingMetadata.audioTracks,
          subtitleTracks: existingMetadata.subtitleTracks
        } : null;

        items.push({
          id: contentId,
          providerId: this.providerId,
          type: 'movie',
          name: stream.name,
          description: '',
          poster: this.fixImageUrl(stream.stream_icon),
          backdrop: this.fixImageUrl(stream.stream_icon),
          genres: categoryName ? [categoryName] : ['General'],
          categories: stream.category_id ? [`vod_cat_${this.providerId}_${stream.category_id}`] : [],
          year: Number.isFinite(addedNum) && addedNum > 0 ? new Date(addedNum * 1000).getFullYear() : undefined,
          rating,
          streamUrl: `${this.getBaseUrl()}/movie/${this.username}/${this.password}/${stream.stream_id}.${ext}`,
          metadata: {
            xtreamId: stream.stream_id,
            containerExtension: ext,
            directSource: stream.direct_source,
            rating5based: stream.rating_5based,
            headers: { 'User-Agent': 'STREAMBOX/1.0 (compatible; HLS.js)', 'Referer': this.getBaseUrl() },
            ...existingTracks
          },
          availability: 'available',
          createdAt: Number.isFinite(addedNum) && addedNum > 0 ? addedAt : (existing?.createdAt || addedAt),
          updatedAt: Date.now(),
        });

        if (existing) updated++;
        else added++;
      }

      await storage.content.saveMany(items);
    } catch (err) {
      errors.push(`Películas: ${err instanceof Error ? err.message : 'Error'}`);
    }

    return { added, updated, categories: { added: catAdded, updated: catUpdated }, errors };
  }

  // Fetch detailed VOD info including audio/subtitle tracks from Xtream API
  async fetchVodDetails(vodId: number): Promise<XtreamVodInfo | null> {
    try {
      return await this.fetchJson<XtreamVodInfo>(
        `${XTREAM_ENDPOINTS.vodStreams.replace('get_vod_streams', 'get_vod_info')}&vod_id=${encodeURIComponent(String(vodId))}`
      );
    } catch (err) {
      console.warn('fetchVodDetails failed:', err);
      return null;
    }
  }

  // Update a single VOD item with detailed track metadata
  async updateVodTrackMetadata(contentId: string): Promise<boolean> {
    const content = await storage.content.getById(contentId);
    if (!content || !content.metadata?.xtreamId) return false;

    const details = await this.fetchVodDetails(content.metadata.xtreamId as number);
    if (!details?.info) return false;

    const audioTracks = Array.isArray(details.info.audio) ? details.info.audio : details.info.audio ? [details.info.audio] : [];
    const subtitleTracks = Array.isArray(details.info.subtitle) ? details.info.subtitle : details.info.subtitle ? [details.info.subtitle] : [];

    if (!audioTracks.length && !subtitleTracks.length) return false;

    const updated = await storage.content.save({
      ...content,
      metadata: {
        ...content.metadata,
        audioTracks,
        subtitleTracks,
      },
    });

    return true;
  }

  // ---------- Series (solo metadatos) ----------

  private async syncSeries(): Promise<SyncCounters> {
    const errors: string[] = [];
    let added = 0;
    let updated = 0;
    let catAdded = 0;
    let catUpdated = 0;

    try {
      const categories = await this.fetchJson<XtreamCategory[]>(XTREAM_ENDPOINTS.seriesCategories);
      const categoryNames = new Map<string, string>();
      const categoryList = Array.isArray(categories) ? categories : [];
      const existingCategories = await storage.categories.getAll(this.providerId, 'series');
      const newCategories: any[] = [];

      for (const cat of categoryList) {
        categoryNames.set(String(cat.category_id), cat.category_name);
        const catId = `series_cat_${this.providerId}_${cat.category_id}`;
        if (!existingCategories.some(c => c.id === catId)) {
          newCategories.push({
            id: catId,
            providerId: this.providerId,
            contentType: 'series',
            name: cat.category_name,
            externalId: String(cat.category_id),
            order: catAdded,
          });
          catAdded++;
        } else {
          catUpdated++;
        }
      }
      if (newCategories.length) await storage.categories.saveMany(newCategories);

      const seriesList = await this.fetchJson<XtreamSeriesItem[]>(XTREAM_ENDPOINTS.seriesList);
      if (!Array.isArray(seriesList)) throw new Error('get_series no devolvió una lista');

      const items: any[] = [];
      for (const serie of seriesList) {
        const xtreamId = serie.series_id !== undefined ? serie.series_id : (serie as any).id;
        if (xtreamId === undefined || xtreamId === null) continue;

        const contentId = `series_${this.providerId}_${xtreamId}`;
        const existing = await storage.content.getById(contentId);
        const releaseTime = this.parseDate(serie.releaseDate);
        const lastModNum = Number(serie.last_modified);
        const lastModAt = Number.isFinite(lastModNum) && lastModNum > 0 ? lastModNum * 1000 : Date.now();
        const categoryName = serie.category_id ? categoryNames.get(String(serie.category_id)) : undefined;
        const rating = serie.rating_5based
          ? serie.rating_5based * 2
          : (serie.rating ? parseFloat(serie.rating) : undefined);

        items.push({
          id: contentId,
          providerId: this.providerId,
          type: 'series',
          name: serie.name,
          description: serie.plot || '',
          poster: this.fixImageUrl(serie.cover),
          backdrop: this.fixImageUrl(serie.backdrop_path?.[0] || serie.cover),
          genres: serie.genre ? serie.genre.split(',').map(g => g.trim()).filter(Boolean) : (categoryName ? [categoryName] : []),
          categories: serie.category_id ? [`series_cat_${this.providerId}_${serie.category_id}`] : [],
          year: releaseTime ? new Date(releaseTime).getFullYear() : undefined,
          rating,
          seasonCount: existing?.seasonCount,
          episodeCount: existing?.episodeCount,
          metadata: {
            ...(existing?.metadata || {}),
            xtreamSeriesId: String(xtreamId),
            cast: serie.cast,
            director: serie.director,
            youtubeTrailer: serie.youtube_trailer,
            episodeRunTime: serie.episode_run_time,
            lastModified: serie.last_modified,
            headers: { 'User-Agent': 'STREAMBOX/1.0 (compatible; HLS.js)', 'Referer': this.getBaseUrl() },
          },
          availability: 'available',
          createdAt: Number.isFinite(lastModNum) && lastModNum > 0 ? lastModAt : (existing?.createdAt || lastModAt),
          updatedAt: Date.now(),
        });

        if (existing) updated++;
        else added++;
      }

      await storage.content.saveMany(items);
    } catch (err) {
      errors.push(`Series: ${err instanceof Error ? err.message : 'Error'}`);
    }

    return { added, updated, categories: { added: catAdded, updated: catUpdated }, errors };
  }

  private async saveSeriesEpisodes(series: any, info: XtreamSeriesInfo): Promise<number> {
    const infoData = info.info || ({} as any);
    const episodes = info.episodes || {};
    const seasonEntries = Object.entries(episodes);
    const items: any[] = [];

    // Extract series-level audio/subtitle tracks
    const seriesAudioTracks = Array.isArray(infoData.audio) ? infoData.audio : infoData.audio ? [infoData.audio] : [];
    const seriesSubtitleTracks = Array.isArray(infoData.subtitle) ? infoData.subtitle : infoData.subtitle ? [infoData.subtitle] : [];

    for (const [seasonKey, seasonEpisodes] of seasonEntries) {
      const seasonNumber = parseInt(seasonKey, 10) || 1;
      for (const ep of seasonEpisodes || []) {
        if (!ep || ep.id === undefined) continue;
        const episodeId = `episode_${this.providerId}_${ep.id}`;
        const existing = await storage.content.getById(episodeId);
        const existingMetadata = existing?.metadata || {};
        const existingTracks = existingMetadata.audioTracks || existingMetadata.subtitleTracks ? {
          audioTracks: existingMetadata.audioTracks,
          subtitleTracks: existingMetadata.subtitleTracks
        } : {
          audioTracks: seriesAudioTracks.length ? seriesAudioTracks : undefined,
          subtitleTracks: seriesSubtitleTracks.length ? seriesSubtitleTracks : undefined
        };

        items.push({
          id: episodeId,
          providerId: this.providerId,
          type: 'episode',
          name: ep.title || ep.info?.episode_name || `Episodio ${ep.episode_num}`,
          description: ep.info?.plot || '',
          poster: series.poster,
          backdrop: series.backdrop,
          genres: series.genres || [],
          categories: series.categories || [],
          seasonNumber,
          episodeNumber: ep.episode_num,
          seriesId: series.id,
          duration: this.parseDuration(ep.info?.duration),
          airDate: this.parseDate(ep.info?.releasedate),
          rating: ep.info?.rating ? parseFloat(ep.info.rating) || undefined : undefined,
          streamUrl: `${this.getBaseUrl()}/series/${this.username}/${this.password}/${ep.id}.${ep.container_extension || 'mp4'}`,
          metadata: {
            xtreamEpisodeId: ep.id,
            xtreamSeriesId: series.metadata?.xtreamSeriesId,
            seasonNumber,
            episodeNumber: ep.episode_num,
            containerExtension: ep.container_extension,
            headers: { 'User-Agent': 'STREAMBOX/1.0 (compatible; HLS.js)', 'Referer': this.getBaseUrl() },
            ...existingTracks
          },
          availability: 'available',
          createdAt: existing?.createdAt || Date.now(),
          updatedAt: Date.now(),
        });
      }
    }

    if (items.length) await storage.content.saveMany(items);

    await storage.content.save({
      ...series,
      description: series.description || infoData.plot || '',
      poster: series.poster || this.fixImageUrl(infoData.cover),
      backdrop: series.backdrop || this.fixImageUrl(infoData.backdrop_path?.[0]),
      genres: (series.genres && series.genres.length)
        ? series.genres
        : (infoData.genre ? infoData.genre.split(',').map((g: string) => g.trim()).filter(Boolean) : []),
      seasonCount: seasonEntries.length,
      episodeCount: items.length,
      metadata: {
        ...(series.metadata || {}),
        audioTracks: seriesAudioTracks.length ? seriesAudioTracks : undefined,
        subtitleTracks: seriesSubtitleTracks.length ? seriesSubtitleTracks : undefined,
        episodesSynced: true,
        episodesSyncedAt: Date.now(),
      },
      updatedAt: Date.now(),
    });

    return items.length;
  }

  private async readTextWithLimit(response: Response, maxBytes: number): Promise<string | null> {
    if (!response.body) {
      const text = await response.text();
      return text.length > maxBytes ? null : text;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let received = 0;
    let text = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }

    return text + decoder.decode();
  }

  // ---------- EPG (protegido contra archivos gigantes y 429) ----------

  private async syncEPG(): Promise<{ programs: number; errors: string[] }> {
    let epgUrl = `${this.getBaseUrl()}/xmltv.php?${this.getAuthParams()}`;

    // Si estamos en HTTPS (Vercel), usar el proxy de Cloudflare para evitar Mixed Content
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      const proxyBase = (import.meta as any).env?.VITE_XTREAM_PROXY_URL || '';
      if (proxyBase) {
        epgUrl = `${proxyBase}?url=${encodeURIComponent(epgUrl)}`;
      }
    }

    const maxAttempts = 3;
    let lastError = 'error desconocido';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await this.pace();

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90000);

      try {
        const response = await fetch(epgUrl, {
          signal: controller.signal,
          headers: { Accept: 'application/xml, text/xml, */*', 'User-Agent': 'STREAMBOX/1.0' },
        });

        if (response.status === 429) {
          lastError = 'el servidor limitó las peticiones (429)';
          if (attempt < maxAttempts) {
            const retryAfter = parseInt(response.headers.get('retry-after') || '', 10);
            const waitMs = !isNaN(retryAfter) && retryAfter > 0
              ? retryAfter * 1000
              : attempt * 10000;
            await sleep(waitMs);
            continue;
          }
          return { programs: 0, errors: [`EPG: ${lastError}`] };
        }

        if (!response.ok) {
          return { programs: 0, errors: [`EPG: HTTP ${response.status}`] };
        }

        const contentLength = parseInt(response.headers.get('content-length') || '0', 10);
        if (contentLength > MAX_EPG_BYTES) {
          const mb = (contentLength / 1024 / 1024).toFixed(1);
          return { programs: 0, errors: [`EPG omitido: pesa ${mb} MB (límite 30 MB)`] };
        }

        const xml = await this.readTextWithLimit(response, MAX_EPG_BYTES);
        if (xml === null) {
          return { programs: 0, errors: ['EPG omitido: supera los 30 MB'] };
        }

        const parsed = parseXMLTV(xml);
        if (!parsed.programs.length) {
          const detail = parsed.errors.length ? parsed.errors[0] : 'sin programas';
          return { programs: 0, errors: [`EPG: ${detail}`] };
        }

        await storage.epg.save(generateEPGData(parsed, 'xtream', epgUrl));
        return { programs: parsed.programs.length, errors: [] };
      } catch (err) {
        const message = err instanceof Error
          ? (err.name === 'AbortError' ? 'tiempo de espera agotado (90s)' : err.message)
          : 'Error desconocido';
        return { programs: 0, errors: [`EPG: ${message}`] };
      } finally {
        clearTimeout(timeout);
      }
    }

    return { programs: 0, errors: [`EPG: ${lastError}`] };
  }
}

export function createXtreamSync(provider: Provider): XtreamSyncService {
  return new XtreamSyncService(provider);
}

export type {
  XtreamCategory,
  XtreamLiveStream,
  XtreamVodStream,
  XtreamSeriesItem,
  XtreamSeriesInfo,
  XtreamEpisode,
};
