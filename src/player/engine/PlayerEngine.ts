// STREAMBOX - Player Engine
// Wrapper around HLS.js with native HLS fallback

import type { 
  PlayerCapabilities, 
  PlayerConfig, 
  PlayerState, 
  StreamSource, 
  QualityOption,
  AudioTrack,
  SubtitleTrack,
  PlayerEvent,
  PlayerEventType,
  PlayerEventHandler,
  PlayerEngine as IPlayerEngine,
  PlayerError,
  UIContentItem,
  XtreamAudioTrack,
  XtreamSubtitleTrack
} from '../../models';
import { fetchWithTimeout, proxyMediaUrl, proxyMediaUrlFallback } from '../../services/xtream/proxy';

type HlsJsInstance = any;

// ---------- MKV/EBML track header reader (module-level functions) ----------
// Reads MKV track info from the file header via HTTP Range requests.
// IPTV Smarters reads these from the MKV container locally via VLC;
// we read the MKV header from the server via HTTP Range requests.

function vintLength(first: number): number {
  // 1xxxxxxx = 1 byte ... 00000001 = 8 bytes
  for (let i = 7; i > 0; i--) {
    if ((first & (1 << i)) !== 0) return 8 - i;
  }
  return 8;
}

function readVint(buf: Uint8Array, offset: number): [number, number] {
  const first = buf[offset];
  const length = vintLength(first);
  let id = 0;
  for (let i = 0; i < length; i++) id = id * 256 + buf[offset + i];
  return [id, length];
}

function readSize(buf: Uint8Array, offset: number): [number | null, number] {
  const first = buf[offset];
  const length = vintLength(first);
  // Unknown size = every value bit set (e.g. 0xFF or 0x01FFFFFFFFFFFFFF).
  const marker = 0x80 >> (length - 1);
  let allOnes = (first & (marker - 1)) === marker - 1;
  for (let i = 1; i < length && allOnes; i++) {
    if (buf[offset + i] !== 0xff) allOnes = false;
  }
  if (allOnes) return [null, length];

  let size = first & (marker - 1);
  for (let i = 1; i < length; i++) size = size * 256 + buf[offset + i];
  return [size, length];
}

function readString(buf: Uint8Array, offset: number, len: number): string {
  const decoder = new TextDecoder('utf-8');
  return decoder.decode(buf.subarray(offset, offset + len));
}

function parseMkvTrackEntry(buf: Uint8Array, start: number, end: number): any {
  const track: any = {};
  let offset = start;
  while (offset < end) {
    const [id, idLen] = readVint(buf, offset);
    const [size, sizeLen] = readSize(buf, offset + idLen);
    const dataStart = offset + idLen + sizeLen;
    const dataEnd = size === null ? end : dataStart + size;

    if (id === 0x83) track.type = buf[dataStart];
    else if (id === 0x86) track.codec = readString(buf, dataStart, dataEnd - dataStart);
    else if (id === 0x536e) track.name = readString(buf, dataStart, dataEnd - dataStart);
    else if (id === 0x22b59c) track.language = readString(buf, dataStart, dataEnd - dataStart);
    else if (id === 0xd7) track.number = buf[dataStart];

    offset = dataEnd;
  }
  return track;
}

function parseMkvElements(buf: Uint8Array, start: number, end: number): any[] {
  const results: any[] = [];
  let offset = start;
  while (offset < end) {
    const [id, idLen] = readVint(buf, offset);
    const [size, sizeLen] = readSize(buf, offset + idLen);
    const dataStart = offset + idLen + sizeLen;
    const dataEnd = size === null ? end : dataStart + size;

    if (id === 0xae) { // TrackEntry
      const track = parseMkvTrackEntry(buf, dataStart, dataEnd);
      if (track) results.push(track);
    } else if (id === 0x1654ae6b || id === 0x18538067 || id === 0x1a45dfa3) {
      // Tracks / Segment / EBML - recurse
      const sub = parseMkvElements(buf, dataStart, dataEnd);
      results.push(...sub);
    }

    offset = dataEnd;
  }
  return results;
}

async function fetchMkvTracksFromHeader(url: string): Promise<{ audio: XtreamAudioTrack[]; subtitles: XtreamSubtitleTrack[] }> {
  // On Samsung Tizen TV, native HTML5 <video> doesn't expose JS track switching for MKV; skip extra RAM/bandwidth
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv')) {
    return { audio: [], subtitles: [] };
  }
  const MAX_HEADER = 512 * 1024; // 512 KB is sufficient for the EBML Tracks header
  let buf: Uint8Array;

  // On HTTPS the MKV URL must go through the Cloudflare Worker.
  const proxyUrl = proxyMediaUrl(url);
  const rangeHeaders = { Range: `bytes=0-${MAX_HEADER - 1}` };

  async function readHeader(target: string): Promise<Uint8Array> {
    const res = await fetchWithTimeout(target, { headers: rangeHeaders }, 20000);
    if (!res.ok && res.status !== 206) throw new Error('HTTP ' + res.status);
    return new Uint8Array(await res.arrayBuffer());
  }

  try {
    try {
      buf = await readHeader(proxyUrl);
    } catch (directErr) {
      // Direct request blocked (CORS, redirect, bare-IP): retry via the worker.
      const fallback = proxyMediaUrlFallback(url);
      if (!fallback) throw directErr;
      console.warn('MKV header direct fetch failed, retrying via proxy:', directErr);
      buf = await readHeader(fallback);
    }
  } catch (err) {
    console.warn('MKV header fetch failed:', err);
    return { audio: [], subtitles: [] };
  }

  const rawTracks = parseMkvElements(buf, 0, buf.length);

  const audio: XtreamAudioTrack[] = [];
  const subtitles: XtreamSubtitleTrack[] = [];

  for (const t of rawTracks) {
    const type = t.type;
    if (type === 2) {
      audio.push({
        index: t.number ?? audio.length + 1,
        codecName: t.codec || 'unknown',
        codecType: 'audio',
        language: t.language || 'und',
        channels: 2,
        disposition: { default: audio.length === 0 ? 1 : 0 },
        tags: { language: t.language || 'und', handler_name: t.name || '' },
      });
    } else if (type === 17 || type === 3) {
      // Matroska subtitle tracks use TrackType 17 (0x11); 3 is legacy/complex.
      subtitles.push({
        index: t.number ?? subtitles.length + 1,
        codecName: t.codec || 'unknown',
        codecType: 'subtitle',
        language: t.language || 'und',
        disposition: { default: subtitles.length === 0 ? 1 : 0, forced: t.name?.includes('Forced') ? 1 : 0 },
        tags: { language: t.language || 'und', handler_name: t.name || '' },
      });
    }
  }

  return { audio, subtitles };
}

export class HlsJsEngine implements IPlayerEngine {
  readonly engineId = 'hls.js';
  readonly capabilities: PlayerCapabilities;
  
  private video: HTMLVideoElement | null = null;
  private hls: HlsJsInstance | null = null;
  private config: PlayerConfig;
  private state: PlayerState;
  private eventHandlers: Map<PlayerEventType, PlayerEventHandler[]> = new Map();
  private qualityLevels: QualityOption[] = [];
  private currentQuality: QualityOption | null = null;
  private audioTracks: AudioTrack[] = [];
  private subtitleTracks: SubtitleTrack[] = [];
  private currentAudioTrack: AudioTrack | null = null;
  private currentSubtitleTrack: SubtitleTrack | null = null;
  private statsInterval: number | null = null;
  private HlsStatic: { isSupported: () => boolean; Events: any; Hls: any } | null = null;
  private recoveryAttempts = 0;
  // API-provided track metadata (from Xtream get_vod_info)
  private apiAudioTracks: XtreamAudioTrack[] = [];
  private apiSubtitleTracks: XtreamSubtitleTrack[] = [];

  constructor(capabilities: PlayerCapabilities, config: PlayerConfig) {
    this.capabilities = capabilities;
    this.config = config;
    this.state = this.getInitialState();
  }

  private getInitialState(): PlayerState {
    return {
      currentSource: null,
      currentContent: null,
      isPlaying: false,
      isBuffering: true,
      isMuted: this.config.muted,
      volume: this.config.volume,
      currentTime: 0,
      duration: 0,
      playbackRate: this.config.playbackRate,
      isFullscreen: false,
      isPIP: false,
      currentQuality: null,
      availableQualities: [],
      currentAudioTrack: null,
      availableAudioTracks: [],
      currentSubtitleTrack: null,
      availableSubtitleTracks: [],
      error: null,
      buffered: null,
      seekable: null
    };
  }

  private mapApiAudioTracks(tracks: XtreamAudioTrack[]): AudioTrack[] {
    return tracks.map((track, index) => ({
      id: `api_audio_${track.index ?? index}`,
      label: track.tags?.handler_name || track.language?.toUpperCase() || `Audio ${track.index ?? index + 1}`,
      language: track.tags?.language || track.language || 'und',
      kind: track.disposition?.hearing_impaired ? 'description' : (track.disposition?.dub ? 'translation' : 'main'),
      enabled: track.disposition?.default === 1 || index === 0,
      isDefault: track.disposition?.default === 1 || index === 0,
    }));
  }

  private mapApiSubtitleTracks(tracks: XtreamSubtitleTrack[]): SubtitleTrack[] {
    return tracks.map((track, index) => ({
      id: `api_sub_${track.index ?? index}`,
      label: track.tags?.title || track.tags?.handler_name || track.language?.toUpperCase() || `Subtitle ${track.index ?? index + 1}`,
      language: track.tags?.language || track.language || 'und',
      kind: track.disposition?.forced ? 'captions' : 'subtitles',
      mode: track.disposition?.default === 1 ? 'showing' : 'hidden',
      isDefault: track.disposition?.default === 1 || index === 0,
      isForced: track.disposition?.forced === 1,
    }));
  }

  // Merge API tracks with HLS.js tracks, preferring API metadata for labels
  private mergeAudioTracks(hlsTracks: any[], apiTracks: XtreamAudioTrack[]): AudioTrack[] {
    const mappedApi = this.mapApiAudioTracks(apiTracks);
    if (!hlsTracks.length) return mappedApi;
    
    return hlsTracks.map((t, i) => {
      const api = mappedApi.find(a => a.language === (t.lang || 'und')) || mappedApi[i];
      return {
        id: t.id?.toString() || `hls_audio_${i}`,
        label: api?.label || t.name || t.lang || `Audio ${i + 1}`,
        language: t.lang || api?.language || 'und',
        kind: 'main',
        enabled: i === 0,
        isDefault: i === 0,
      };
    });
  }

  private mergeSubtitleTracks(hlsTracks: any[], apiTracks: XtreamSubtitleTrack[]): SubtitleTrack[] {
    const mappedApi = this.mapApiSubtitleTracks(apiTracks);
    if (!hlsTracks.length) return mappedApi;
    
    return hlsTracks.map((t, i) => {
      const api = mappedApi.find(a => a.language === (t.lang || 'und')) || mappedApi[i];
      return {
        id: t.id?.toString() || `hls_sub_${i}`,
        label: api?.label || t.name || t.lang || `Subtitle ${i + 1}`,
        language: t.lang || api?.language || 'und',
        kind: 'subtitles',
        mode: t.default ? 'showing' : 'hidden',
        isDefault: !!t.default || (api?.isDefault ?? false),
        isForced: api?.isForced ?? false,
      };
    });
  }

  // ---------- MKV/EBML track header reader ----------
  // Reads MKV track info from the file header via HTTP Range requests.
  // This lets us expose audio/subtitle tracks for MKV files that the Xtream API
  // does not report in get_vod_info / get_series_info (IPTV Smarters reads them
  // from the MKV container locally via VLC; we do it from the header).
  async fetchMkvTracks(url: string): Promise<{ audio: XtreamAudioTrack[]; subtitles: XtreamSubtitleTrack[] }> {
    return fetchMkvTracksFromHeader(url);
  }

  async init(config: PlayerConfig): Promise<void> {
    this.config = { ...this.config, ...config };
    
    // Load HLS.js dynamically
    if (typeof window !== 'undefined' && !this.hls) {
      try {
        const HlsModule = await import('hls.js');
        const Hls = HlsModule.default;
        
        this.HlsStatic = {
          isSupported: () => Hls.isSupported(),
          Events: Hls.Events,
          Hls
        };
        
        if (Hls.isSupported()) {
          this.hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            ...this.config.hlsjsConfig
          });
          
          this.setupHlsEvents();
        }
      } catch (err) {
        console.warn('HLS.js failed to load:', err);
      }
    }
  }

  private setupHlsEvents(): void {
    if (!this.hls || !this.HlsStatic) return;
    const Events = this.HlsStatic.Events;

    this.hls.on(Events.MANIFEST_PARSED, (event: any, data: any) => {
      this.emit('loadedmetadata', { levels: data.levels });
      this.updateQualityLevels(data.levels);
    });

    this.hls.on(Events.LEVEL_LOADED, (event: any, data: any) => {
      this.emit('progress', data);
    });

    this.hls.on(Events.LEVEL_SWITCHED, (event: any, data: any) => {
      this.currentQuality = this.qualityLevels[data.level] || null;
      this.updateState({ currentQuality: this.currentQuality });
      this.emit('qualitychange', { quality: this.currentQuality });
    });

    this.hls.on(Events.AUDIO_TRACKS_UPDATED, (event: any, data: any) => {
      this.updateAudioTracks(data.audioTracks);
    });

    this.hls.on(Events.AUDIO_TRACK_SWITCHED, (event: any, data: any) => {
      this.currentAudioTrack = this.audioTracks[data.id] || null;
      this.updateState({ currentAudioTrack: this.currentAudioTrack });
      this.emit('audiotrackchange', { track: this.currentAudioTrack });
    });

    this.hls.on(Events.SUBTITLE_TRACKS_UPDATED, (event: any, data: any) => {
      this.updateSubtitleTracks(data.subtitleTracks);
    });

    this.hls.on(Events.SUBTITLE_TRACK_SWITCH, (event: any, data: any) => {
      this.currentSubtitleTrack = this.subtitleTracks[data.id] || null;
      this.updateState({ currentSubtitleTrack: this.currentSubtitleTrack });
      this.emit('subtitletrackchange', { track: this.currentSubtitleTrack });
    });

    this.hls.on(Events.ERROR, (event: any, data: any) => {
      this.handleHlsError(data);
    });

    this.hls.on(Events.BUFFER_STALLED_ERROR, () => {
      this.updateState({ isBuffering: true });
      this.emit('waiting', {});
    });

    this.hls.on(Events.BUFFER_APPENDED, () => {
      this.updateState({ isBuffering: false });
    });

    this.hls.on(Events.FRAG_LOADED, () => {
      this.updateState({ isBuffering: false });
    });
  }

  private handleHlsError(data: any): void {
    const error: PlayerError = {
      code: data.type,
      message: data.details,
      recoverable: data.fatal,
      timestamp: Date.now()
    };

    // Non-fatal errors are recovered internally by hls.js
    if (!data.fatal) {
      return;
    }

    if (data.type === 'networkError' && this.recoveryAttempts < 2) {
      this.recoveryAttempts++;
      this.hls?.startLoad();
      return;
    }

    if (data.type === 'mediaError' && this.recoveryAttempts < 2) {
      this.recoveryAttempts++;
      // AC-3/E-AC-3 audio is a common cause of bufferAppendError
      if (data.details === 'bufferAppendError' || data.details === 'bufferAppendNoProgress') {
        try { this.hls?.swapAudioCodec(); } catch { /* no alternative codec */ }
      }
      this.hls?.recoverMediaError();
      return;
    }

    this.updateState({ error });
    this.emit('error', { error });
  }

  async load(source: StreamSource, content?: UIContentItem): Promise<void> {
    if (!this.video) {
      throw new Error('Video element not attached');
    }

    // Store API track metadata if available
    if (content?.metadata) {
      this.apiAudioTracks = Array.isArray(content.metadata.audioTracks) ? content.metadata.audioTracks : [];
      this.apiSubtitleTracks = Array.isArray(content.metadata.subtitleTracks) ? content.metadata.subtitleTracks : [];
      // Initialize with API tracks immediately for MP4/native playback
      if (this.apiAudioTracks.length) {
        this.audioTracks = this.mapApiAudioTracks(this.apiAudioTracks);
        this.currentAudioTrack = this.audioTracks[0] || null;
        this.updateState({ availableAudioTracks: this.audioTracks, currentAudioTrack: this.currentAudioTrack });
      }
      if (this.apiSubtitleTracks.length) {
        this.subtitleTracks = this.mapApiSubtitleTracks(this.apiSubtitleTracks);
        this.currentSubtitleTrack = this.subtitleTracks.find(t => t.isDefault) || this.subtitleTracks[0] || null;
        this.updateState({ availableSubtitleTracks: this.subtitleTracks, currentSubtitleTrack: this.currentSubtitleTrack });
      }
    } else {
      this.apiAudioTracks = [];
      this.apiSubtitleTracks = [];
    }

    this.updateState({ 
      currentSource: source, 
      error: null,
      isBuffering: true 
    });

    try {
      // Cleanup previous source
      if (this.hls) {
        this.hls.destroy();
        this.hls = null;
      }
      this.recoveryAttempts = 0;

      const url = source.url;
      const isHLS = url.includes('.m3u8') || source.type === 'hls';

      if (isHLS && this.HlsStatic?.isSupported()) {
        // Use HLS.js with IPTV-friendly timeouts/retries (sports/NFL restreams often wake up slowly)
        const hlsConfig: any = {
          enableWorker: true,
          lowLatencyMode: false,
          manifestLoadingTimeOut: 20000,
          manifestLoadingMaxRetry: 4,
          manifestLoadingRetryDelay: 1000,
          levelLoadingTimeOut: 20000,
          levelLoadingMaxRetry: 4,
          fragLoadingTimeOut: 20000,
          fragLoadingMaxRetry: 4,
          ...(this.config.hlsjsConfig || {}),
        };

        if (source.headers && Object.keys(source.headers).length > 0) {
          hlsConfig.xhrSetup = (xhr: XMLHttpRequest) => {
            Object.entries(source.headers!).forEach(([key, value]) => {
              try {
                xhr.setRequestHeader(key, value);
              } catch {
                // Forbidden headers (User-Agent/Referer) are ignored by the browser
              }
            });
          };
        }

        const loadWithHls = async (targetUrl: string): Promise<void> => {
          if (this.hls) {
            this.hls.destroy();
            this.hls = null;
          }
          this.hls = new this.HlsStatic!.Hls(hlsConfig);
          this.setupHlsEvents();
          this.hls.loadSource(targetUrl);
          this.hls.attachMedia(this.video!);

          await new Promise<void>((resolve, reject) => {
            if (!this.HlsStatic) { reject(new Error('HLS not loaded')); return; }
            const Events = this.HlsStatic.Events;
            const cleanup = () => {
              this.hls?.off(Events.MANIFEST_PARSED, onLoad);
              this.hls?.off(Events.ERROR, onError);
            };
            const onLoad = () => {
              cleanup();
              if (this.apiAudioTracks.length || this.apiSubtitleTracks.length) {
                this.applyApiTracks();
              }
              resolve();
            };
            const onError = (_e: any, err: any) => {
              if (err.fatal) {
                cleanup();
                reject(new Error(err.details));
              }
            };
            this.hls?.on(Events.MANIFEST_PARSED, onLoad);
            this.hls?.on(Events.ERROR, onError);
          });
        };

        const primaryUrl = proxyMediaUrl(url);
        try {
          await loadWithHls(primaryUrl);
        } catch (hlsErr) {
          // Retry 1: if direct URL failed (CORS / redirect / bare-IP), try via Cloudflare Worker proxy
          const fallbackProxy = proxyMediaUrlFallback(url);
          if (fallbackProxy && fallbackProxy !== primaryUrl) {
            try {
              console.warn('HLS primary failed, retrying via proxy:', hlsErr);
              await loadWithHls(fallbackProxy);
            } catch (proxyErr) {
              // Retry 2: fallback to native <video src> (Tizen/Safari handle HEVC/AC3/TS natively)
              if (this.hls) {
                this.hls.destroy();
                this.hls = null;
              }
              console.warn('HLS proxy failed, falling back to native video element:', proxyErr);
              this.video.src = fallbackProxy;
              await this.video.load();
            }
          } else if (this.video.canPlayType('application/vnd.apple.mpegurl')) {
            if (this.hls) {
              this.hls.destroy();
              this.hls = null;
            }
            this.video.src = primaryUrl;
            await this.video.load();
          } else {
            throw hlsErr;
          }
        }
      } else if (isHLS && this.video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS (Safari, iOS, some Android).
        // Only for actual HLS sources: Edge/Safari also report HLS support for
        // MKV/MP4 URLs, and that used to skip the MKV track parser below.
        this.video.src = proxyMediaUrl(url);
        await this.video.load();
        // Apply API tracks for native HLS
        if (this.apiAudioTracks.length || this.apiSubtitleTracks.length) {
          this.applyApiTracks();
        }
      } else {
        // Fallback for MP4/DASH/MKV. On HTTPS the URL must go through the
        // Cloudflare Worker; on localhost it stays direct.
        const sourceUrl = proxyMediaUrl(url);
        this.video.src = sourceUrl;
        await this.video.load();
        // Apply API tracks for MP4
        if (this.apiAudioTracks.length || this.apiSubtitleTracks.length) {
          this.applyApiTracks();
        }
        // For MKV files, read the container header to extract audio/subtitle tracks.
        // The Xtream API does not report these for MKV; IPTV Smarters reads them
        // locally via VLC. We read the MKV header via HTTP Range requests.
        if (url.includes('.mkv') && (!this.apiAudioTracks.length && !this.apiSubtitleTracks.length)) {
          try {
            const mkvTracks = await this.fetchMkvTracks(sourceUrl);
            if (mkvTracks.audio.length || mkvTracks.subtitles.length) {
              this.apiAudioTracks = mkvTracks.audio;
              this.apiSubtitleTracks = mkvTracks.subtitles;
              if (mkvTracks.audio.length) {
                this.audioTracks = this.mapApiAudioTracks(mkvTracks.audio);
                this.currentAudioTrack = this.audioTracks[0] || null;
                this.updateState({ availableAudioTracks: this.audioTracks, currentAudioTrack: this.currentAudioTrack });
              }
              if (mkvTracks.subtitles.length) {
                this.subtitleTracks = this.mapApiSubtitleTracks(mkvTracks.subtitles);
                this.currentSubtitleTrack = this.subtitleTracks.find(t => t.isDefault) || this.subtitleTracks[0] || null;
                this.updateState({ availableSubtitleTracks: this.subtitleTracks, currentSubtitleTrack: this.currentSubtitleTrack });
              }
            }
          } catch (err) {
            console.warn('MKV track extraction failed:', err);
          }
        }
      }

      this.emit('canplay', {});
    } catch (err) {
      const error: PlayerError = {
        code: 'LOAD_ERROR',
        message: err instanceof Error ? err.message : 'Failed to load source',
        recoverable: false,
        timestamp: Date.now()
      };
      this.updateState({ error, isBuffering: false });
      this.emit('error', { error });
      throw err;
    }
  }

  private applyApiTracks(): void {
    if (this.hls) {
      // For HLS.js, merge with HLS tracks when they become available
      // The HLS events will trigger updateAudioTracks/updateSubtitleTracks which now merge
    } else {
      // For native/MP4, use API tracks directly
      if (this.apiAudioTracks.length) {
        this.audioTracks = this.mapApiAudioTracks(this.apiAudioTracks);
        this.currentAudioTrack = this.audioTracks[0] || null;
        this.updateState({ availableAudioTracks: this.audioTracks, currentAudioTrack: this.currentAudioTrack });
      }
      if (this.apiSubtitleTracks.length) {
        this.subtitleTracks = this.mapApiSubtitleTracks(this.apiSubtitleTracks);
        this.currentSubtitleTrack = this.subtitleTracks.find(t => t.isDefault) || this.subtitleTracks[0] || null;
        this.updateState({ availableSubtitleTracks: this.subtitleTracks, currentSubtitleTrack: this.currentSubtitleTrack });
      }
    }
  }

  async play(): Promise<void> {
    if (!this.video) return;
    
    try {
      await this.video.play();
      this.updateState({ isPlaying: true, isBuffering: false });
      this.emit('play', {});
      this.startStatsInterval();
    } catch (err) {
      const error = err as Error;
      if (error.name === 'AbortError') return;

      // Browser autoplay policy blocked playback: stay paused cleanly without crashing
      if (error.name === 'NotAllowedError' || /interact with the document/i.test(error.message || '')) {
        this.updateState({ isPlaying: false, isBuffering: false });
        this.emit('pause', {});
        return;
      }

      this.emit('error', { error: { 
        code: 'PLAY_ERROR', 
        message: err instanceof Error ? err.message : 'Play failed', 
        recoverable: true, 
        timestamp: Date.now() 
      }});
    }
  }

  pause(): void {
    if (!this.video) return;
    this.video.pause();
    this.updateState({ isPlaying: false });
    this.emit('pause', {});
    this.stopStatsInterval();
  }

  stop(): void {
    if (!this.video) return;
    this.video.pause();
    this.video.currentTime = 0;
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    this.updateState({ 
      isPlaying: false, 
      currentTime: 0,
      currentSource: null,
      currentContent: null
    });
    this.emit('ended', {});
    this.stopStatsInterval();
  }

  async seek(time: number): Promise<void> {
    if (!this.video || !Number.isFinite(time)) return;
    const maxTime = Number.isFinite(this.video.duration) && this.video.duration > 0
      ? this.video.duration
      : Infinity;
    const clamped = Math.max(0, Math.min(maxTime, time));
    this.video.currentTime = clamped;
    this.updateState({ currentTime: clamped });
    this.emit('seeked', { time: clamped });
  }

  setVolume(volume: number): void {
    if (!this.video) return;
    const clamped = Math.max(0, Math.min(1, volume));
    this.video.volume = clamped;
    this.updateState({ volume: clamped, isMuted: clamped === 0 });
    this.emit('volumechange', { volume: clamped });
  }

  setMuted(muted: boolean): void {
    if (!this.video) return;
    this.video.muted = muted;
    this.updateState({ isMuted: muted });
    this.emit('volumechange', { muted });
  }

  async setPlaybackRate(rate: number): Promise<boolean> {
    if (!this.video) return false;
    const supportedRates = this.capabilities.playbackRate;
    const closest = supportedRates.reduce((prev, curr) => 
      Math.abs(curr - rate) < Math.abs(prev - rate) ? curr : prev
    );
    this.video.playbackRate = closest;
    this.updateState({ playbackRate: closest });
    this.emit('ratechange', { rate: closest });
    return true;
  }

  async setAudioTrack(trackId: string): Promise<void> {
    if (this.hls && this.hls.audioTracks) {
      const track = this.hls.audioTracks.find((t: any) => String(t.id) === trackId);
      if (track) {
        this.hls.audioTrack = track.id;
      }
      return;
    }
    // For non-HLS (native/MP4/MKV), update state and switch native video.audioTracks when supported (Safari / Tizen)
    const trackIndex = this.audioTracks.findIndex(t => t.id === trackId);
    const track = trackIndex >= 0 ? this.audioTracks[trackIndex] : undefined;
    if (track) {
      this.currentAudioTrack = track;
      this.updateState({ currentAudioTrack: track });
      const nativeTracks: any = (this.video as any)?.audioTracks;
      if (nativeTracks && nativeTracks.length > 0) {
        let matched = false;
        for (let i = 0; i < nativeTracks.length; i++) {
          const nt = nativeTracks[i];
          const isMatch =
            (track.language && nt.language && nt.language.toLowerCase() === track.language.toLowerCase()) ||
            (track.label && nt.label && nt.label === track.label);
          if (isMatch && !matched) {
            nt.enabled = true;
            matched = true;
          } else {
            nt.enabled = false;
          }
        }
        if (!matched && trackIndex < nativeTracks.length) {
          nativeTracks[trackIndex].enabled = true;
        }
      }
    }
  }

  setSubtitleTrack(trackId: string): void {
    if (this.hls) {
      this.hls.subtitleDisplay = true;
      if (!trackId) {
        this.hls.subtitleTrack = -1;
        this.currentSubtitleTrack = null;
        this.updateState({ currentSubtitleTrack: null });
        return;
      }
      const track = this.hls.subtitleTracks?.find((t: any) => String(t.id) === trackId);
      if (track) {
        this.hls.subtitleTrack = track.id;
      }
      return;
    }
    // For non-HLS (native/MP4)
    if (!trackId) {
      this.currentSubtitleTrack = null;
      this.updateState({ currentSubtitleTrack: null });
      // Try to disable native text tracks
      if (this.video && this.video.textTracks) {
        for (let i = 0; i < this.video.textTracks.length; i++) {
          this.video.textTracks[i].mode = 'disabled';
        }
      }
      return;
    }
    const track = this.subtitleTracks.find(t => t.id === trackId);
    if (track && this.video && this.video.textTracks) {
      this.currentSubtitleTrack = track;
      this.updateState({ currentSubtitleTrack: track });
      // Try to enable the matching native text track
      for (let i = 0; i < this.video.textTracks.length; i++) {
        const tt = this.video.textTracks[i];
        if (tt.language === track.language || tt.label === track.label) {
          tt.mode = 'showing';
        } else {
          tt.mode = 'hidden';
        }
      }
    }
  }

  async setQuality(qualityId: string): Promise<void> {
    if (this.hls) {
      const level = this.qualityLevels.findIndex(q => q.id === qualityId);
      if (level >= 0) {
        this.hls.currentLevel = level;
      }
    }
  }

  async enterFullscreen(): Promise<void> {
    if (!this.video) return;
    try {
      await this.video.requestFullscreen();
      this.updateState({ isFullscreen: true });
      this.emit('fullscreenchange', { fullscreen: true });
    } catch (err) {
      console.warn('Fullscreen failed:', err);
    }
  }

  async exitFullscreen(): Promise<void> {
    try {
      await document.exitFullscreen();
      this.updateState({ isFullscreen: false });
      this.emit('fullscreenchange', { fullscreen: false });
    } catch (err) {
      console.warn('Exit fullscreen failed:', err);
    }
  }

  async requestPIP(): Promise<void> {
    if (!this.video || !document.pictureInPictureEnabled) return;
    try {
      if (this.video !== document.pictureInPictureElement) {
        await this.video.requestPictureInPicture();
        this.updateState({ isPIP: true });
      } else {
        await document.exitPictureInPicture();
        this.updateState({ isPIP: false });
      }
    } catch (err) {
      console.warn('PIP failed:', err);
    }
  }

  async exitPIP(): Promise<void> {
    if (document.pictureInPictureElement === this.video) {
      await document.exitPictureInPicture();
      this.updateState({ isPIP: false });
    }
  }

  attachVideoElement(video: HTMLVideoElement): void {
    this.video = video;
    this.video.volume = this.config.volume;
    this.video.muted = this.config.muted;
    this.video.playbackRate = this.config.playbackRate;
    
    this.setupVideoEvents();
  }

  private setupVideoEvents(): void {
    if (!this.video) return;

    const events = [
      'play', 'pause', 'ended', 'timeupdate', 'progress',
      'waiting', 'playing', 'canplay', 'canplaythrough',
      'error', 'ratechange', 'volumechange', 'seeking', 'seeked',
      'loadedmetadata', 'loadstart', 'loadeddata', 'durationchange'
    ];

    events.forEach(event => {
      this.video!.addEventListener(event, (e) => this.handleVideoEvent(event, e));
    });
  }

  private handleVideoEvent(event: string, e: Event): void {
    if (!this.video) return;

    switch (event) {
      case 'play':
        this.updateState({ isPlaying: true, isBuffering: false });
        this.startStatsInterval();
        break;
      case 'pause':
        this.updateState({ isPlaying: false });
        this.stopStatsInterval();
        break;
      case 'ended':
        this.updateState({ isPlaying: false, currentTime: this.video.duration });
        this.stopStatsInterval();
        this.emit('ended', {});
        if (this.config.autoPlayNext) {
          // Could trigger next episode here
        }
        break;
      case 'timeupdate':
        this.updateState({ 
          currentTime: this.video.currentTime,
          buffered: this.video.buffered,
          seekable: this.video.seekable
        });
        this.emit('timeupdate', { 
          currentTime: this.video.currentTime,
          duration: this.video.duration
        });
        break;
      case 'progress':
        this.updateState({ 
          buffered: this.video.buffered,
          seekable: this.video.seekable
        });
        break;
      case 'waiting':
        this.updateState({ isBuffering: true });
        this.emit('waiting', {});
        break;
      case 'playing':
        this.recoveryAttempts = 0;
        this.updateState({ isBuffering: false });
        this.emit('playing', {});
        break;
      case 'canplay':
      case 'canplaythrough':
        this.recoveryAttempts = 0;
        this.updateState({ isBuffering: false, duration: this.video.duration });
        this.emit('canplay', {});
        break;
      case 'loadedmetadata':
        this.updateState({ duration: this.video.duration });
        break;
      case 'durationchange':
        this.updateState({ duration: this.video.duration });
        break;
      case 'error':
        const error: PlayerError = {
          code: this.video.error?.code ?? 'UNKNOWN',
          message: this.getErrorMessage(this.video.error?.code),
          recoverable: true,
          timestamp: Date.now()
        };
        this.updateState({ error, isBuffering: false });
        this.emit('error', { error });
        break;
      case 'ratechange':
        this.updateState({ playbackRate: this.video.playbackRate });
        this.emit('ratechange', { rate: this.video.playbackRate });
        break;
      case 'volumechange':
        this.updateState({ volume: this.video.volume, isMuted: this.video.muted });
        this.emit('volumechange', { volume: this.video.volume, muted: this.video.muted });
        break;
      case 'seeking':
        this.emit('seeking', { time: this.video.currentTime });
        break;
      case 'seeked':
        this.emit('seeked', { time: this.video.currentTime });
        break;
    }
  }

  private getErrorMessage(code: number | undefined): string {
    switch (code) {
      case 1: return 'MEDIA_ERR_ABORTED';
      case 2: return 'MEDIA_ERR_NETWORK';
      case 3: return 'MEDIA_ERR_DECODE';
      case 4: return 'MEDIA_ERR_SRC_NOT_SUPPORTED';
      default: return 'Unknown media error';
    }
  }

  private updateQualityLevels(levels: any[]): void {
    this.qualityLevels = levels.map((level, index) => ({
      id: `quality_${index}`,
      label: level.height ? `${level.height}p` : `Level ${index}`,
      width: level.width || 0,
      height: level.height || 0,
      bitrate: level.bitrate || 0,
      isAuto: false,
      selected: false
    }));

    // Add auto quality option
    this.qualityLevels.unshift({
      id: 'auto',
      label: 'Auto',
      width: 0,
      height: 0,
      bitrate: 0,
      isAuto: true,
      selected: true
    });

    this.currentQuality = this.qualityLevels[0];
    this.updateState({ 
      availableQualities: this.qualityLevels,
      currentQuality: this.currentQuality
    });
  }

  private updateAudioTracks(tracks: any[]): void {
    // Merge HLS tracks with API tracks
    this.audioTracks = this.mergeAudioTracks(tracks, this.apiAudioTracks);

    this.currentAudioTrack = this.audioTracks[0] || null;
    this.updateState({ 
      availableAudioTracks: this.audioTracks,
      currentAudioTrack: this.currentAudioTrack
    });
  }

  private updateSubtitleTracks(tracks: any[]): void {
    // Merge HLS tracks with API tracks
    this.subtitleTracks = this.mergeSubtitleTracks(tracks, this.apiSubtitleTracks);

    this.currentSubtitleTrack = this.subtitleTracks.find(t => t.isDefault) || null;
    this.updateState({ 
      availableSubtitleTracks: this.subtitleTracks,
      currentSubtitleTrack: this.currentSubtitleTrack
    });
  }

  private startStatsInterval(): void {
    if (this.statsInterval) return;
    this.statsInterval = window.setInterval(() => {
      this.emit('progress', { 
        buffered: this.video?.buffered,
        currentTime: this.video?.currentTime,
        duration: this.video?.duration
      });
    }, 1000);
  }

  private stopStatsInterval(): void {
    if (this.statsInterval) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
  }

  private updateState(partial: Partial<PlayerState>): void {
    this.state = { ...this.state, ...partial };
    this.emit('statechange', { state: this.state });
  }

  getState(): PlayerState {
    return { ...this.state };
  }

  on(event: PlayerEventType, handler: PlayerEventHandler): void {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    this.eventHandlers.get(event)!.push(handler);
  }

  off(event: PlayerEventType, handler: PlayerEventHandler): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index >= 0) handlers.splice(index, 1);
    }
  }

  private emit(event: PlayerEventType, data: any): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(h => {
        try {
          h({ type: event, timestamp: Date.now(), data });
        } catch (err) {
          console.error(`Error in ${event} handler:`, err);
        }
      });
    }
  }

  destroy(): void {
    this.stopStatsInterval();
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    if (this.video) {
      this.video.src = '';
      this.video.load();
    }
    this.eventHandlers.clear();
  }

  // Static capability detection
  static async detectCapabilities(): Promise<PlayerCapabilities> {
    const video = document.createElement('video');
    const ua = navigator.userAgent.toLowerCase();
    
    let hlsSupported = false;
    
    try {
      const HlsModule = await import('hls.js');
      hlsSupported = HlsModule.default.isSupported();
    } catch {
      hlsSupported = false;
    }

    // Native HLS
    const nativeHLS = video.canPlayType('application/vnd.apple.mpegurl') !== '';
    
    // DASH (via MSE)
    const mediaSource = window.MediaSource || (window as any).WebKitMediaSource;
    const dashSupported = !!mediaSource;

    return {
      hls: hlsSupported || nativeHLS,
      dash: dashSupported,
      playbackRate: [0.5, 0.75, 1, 1.25, 1.5, 2],
      audioTracks: true,
      subtitleTracks: true,
      qualitySelection: hlsSupported,
      fullscreen: true,
      pictureInPicture: document.pictureInPictureEnabled,
      drm: !!navigator.requestMediaKeySystemAccess,
      nativeHLS,
      supportsHLSjs: hlsSupported,
      supportsWebCodecs: 'VideoDecoder' in window,
      supportsMediaSession: 'mediaSession' in navigator,
      supportsWakeLock: 'wakeLock' in navigator
    };
  }
}

// Factory
export class HlsJsEngineFactory {
  static async createEngine(config: PlayerConfig): Promise<IPlayerEngine> {
    const capabilities = await HlsJsEngine.detectCapabilities();
    const engine = new HlsJsEngine(capabilities, config);
    await engine.init(config);
    return engine;
  }

  static getSupportedEngines(): string[] {
    return ['hls.js'];
  }
}