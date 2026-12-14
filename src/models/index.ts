// Core Type Definitions for STREAMBOX - Simplified

export type ContentType = 'live' | 'movie' | 'series' | 'episode' | 'channel';

export interface BaseContent {
  id: string;
  providerId: string;
  type: ContentType;
  name: string;
  description?: string;
  poster?: string;
  logo?: string;
  backdrop?: string;
  genres: string[];
  categories: string[];
  year?: number;
  duration?: number;
  metadata: Record<string, any>;
  availability: 'available' | 'unavailable' | 'unknown';
  createdAt: number;
  updatedAt: number;
}

export interface LiveChannel extends BaseContent {
  type: 'live' | 'channel';
  streamUrl: string;
  epgId?: string;
  group?: string;
  tvgId?: string;
  tvgName?: string;
  tvgLogo?: string;
  tvgShift?: number;
  tvgRec?: boolean;
  catchup?: boolean;
  timeshift?: boolean;
  isLive: true;
  streamFormat?: 'hls' | 'dash' | 'mp4' | 'unknown';
  drm?: boolean;
}

export interface Movie extends BaseContent {
  type: 'movie';
  streamUrl: string;
  streamFormat?: 'hls' | 'dash' | 'mp4' | 'unknown';
  drm?: boolean;
}

export interface Series extends BaseContent {
  type: 'series';
  seasons: Season[];
  totalEpisodes: number;
  status: 'continuing' | 'ended' | 'cancelled' | 'unknown';
  firstAirDate?: number;
  lastAirDate?: number;
  network?: string;
  imdbId?: string;
  tmdbId?: number;
}

export interface Season {
  id: string;
  seriesId: string;
  seasonNumber: number;
  name?: string;
  poster?: string;
  overview?: string;
  episodes: Episode[];
  episodeCount: number;
  airDate?: number;
}

export interface Episode extends BaseContent {
  type: 'episode';
  seriesId: string;
  seasonId: string;
  seasonNumber: number;
  episodeNumber: number;
  streamUrl: string;
  overview?: string;
  airDate?: number;
  runtime?: number;
  stillPath?: string;
  streamFormat?: 'hls' | 'dash' | 'mp4' | 'unknown';
  drm?: boolean;
}

export type AnyContent = LiveChannel | Movie | Series | Episode;
export type ContentItem = AnyContent;

// Xtream API track metadata (from get_vod_info / get_series_info)
export interface XtreamAudioTrack {
  index: number;
  codecName: string;
  codecType: string;
  sampleRate?: string;
  channels: number;
  channelLayout?: string;
  bitRate?: string;
  language?: string;
  handlerName?: string;
  disposition?: {
    default?: number;
    dub?: number;
    original?: number;
    hearing_impaired?: number;
    visual_impaired?: number;
    clean_effects?: number;
  };
  tags?: {
    creation_time?: string;
    language?: string;
    handler_name?: string;
  };
}

export interface XtreamSubtitleTrack {
  index: number;
  codecName: string;
  codecType: string;
  codecTagString?: string;
  width?: number;
  height?: number;
  timeBase?: string;
  startPts?: number;
  startTime?: string;
  durationTs?: number;
  duration?: string;
  bitRate?: string;
  nbFrames?: number;
  language?: string;
  handlerName?: string;
  disposition?: {
    default?: number;
    dub?: number;
    original?: number;
    hearing_impaired?: number;
    visual_impaired?: number;
    clean_effects?: number;
    forced?: number;
  };
  tags?: {
    creation_time?: string;
    language?: string;
    handler_name?: string;
    title?: string;
  };
}

export interface ContentMetadata {
  // Xtream-specific metadata
  xtreamId?: number;
  xtreamSeriesId?: string | number;
  containerExtension?: string;
  directSource?: string;
  rating5based?: number;
  epgChannelId?: string;
  tvArchive?: number;
  tvArchiveDuration?: number;
  
  // Track metadata from Xtream API
  audioTracks?: XtreamAudioTrack[];
  subtitleTracks?: XtreamSubtitleTrack[];
  
  // HLS headers
  headers?: Record<string, string>;
  
  // DRM
  drm?: {
    type: 'widevine' | 'playready' | 'fairplay';
    licenseUrl: string;
    certificateUrl?: string;
  };
  
  // Custom
  [key: string]: any;
}

// Simplified base type for UI components (all common properties optional)
export interface UIContentItem {
  id: string;
  providerId: string;
  type: ContentType;
  name: string;
  description?: string;
  poster?: string;
  logo?: string;
  backdrop?: string;
  genres?: string[];
  categories?: string[];
  year?: number;
  duration?: number;
  rating?: number;
  streamUrl?: string;
  group?: string;
  seasonCount?: number;
  episodeCount?: number;
  episodeNumber?: number;
  seasonNumber?: number;
  seriesId?: string;
  airDate?: number;
  metadata?: ContentMetadata;
  availability?: 'available' | 'unavailable' | 'unknown';
  createdAt?: number;
  updatedAt?: number;
}

export interface Category {
  id: string;
  name: string;
  providerId?: string;
  contentType?: ContentType;
  itemCount: number;
  icon?: string;
  order?: number;
}

export type ProviderType = 'm3u' | 'm3u8' | 'xtream' | 'url';

export interface ProviderConfig {
  name: string;
  url?: string;
  file?: File;
  baseUrl?: string;
  username?: string;
  password?: string;
  epgUrl?: string;
  logoBaseUrl?: string;
  updateInterval?: number;
  headers?: Record<string, string>;
  // Server info from Xtream API (populated after auth)
  serverInfo?: {
    url: string;
    port: string;
    https_port: string;
    server_protocol: 'http' | 'https';
    rtmp_port?: string;
    timezone?: string;
    timestamp_now?: number;
    time_now?: string;
  };
}

export interface ProviderPreferences {
  hideAdultContent: boolean;
  preferredLanguage?: string;
  preferredQuality?: string;
  autoUpdate: boolean;
  groupOrder?: string[];
  categoryOrder?: string[];
}

export interface CatalogStats {
  liveChannels: number;
  movies: number;
  series: number;
  episodes: number;
  categories: number;
}

export type ProviderStatus = 'active' | 'inactive' | 'error' | 'updating' | 'pending';

export interface Provider {
  id: string;
  name: string;
  type: ProviderType;
  config: ProviderConfig;
  status: ProviderStatus;
  addedAt: number;
  lastSync?: number;
  lastError?: string;
  catalogStats: CatalogStats;
  preferences: ProviderPreferences;
  isEnabled: boolean;
}

export interface PlaybackProgress {
  id: string;
  contentId: string;
  providerId: string;
  contentType: ContentType;
  streamUrl: string;
  position: number;
  duration: number;
  percentage: number;
  startedAt: number;
  lastPlayedAt: number;
  completed: boolean;
  seasonNumber?: number;
  episodeNumber?: number;
  seriesId?: string;
  sessions: PlaybackSession[];
}

export interface PlaybackSession {
  id: string;
  startedAt: number;
  endedAt: number;
  startPosition: number;
  endPosition: number;
  completed: boolean;
  device?: string;
}

export interface Favorite {
  id: string;
  contentId: string;
  providerId: string;
  contentType: ContentType;
  addedAt: number;
  customName?: string;
}

export interface WatchlistItem {
  id: string;
  contentId: string;
  providerId: string;
  contentType: ContentType;
  addedAt: number;
  priority?: number;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  timestamp: number;
  resultCount: number;
  selectedResultId?: string;
}

export interface SearchResult {
  content: AnyContent;
  score: number;
  matchedFields: string[];
}

export interface EPGEvent {
  id: string;
  channelId: string;
  title: string;
  description?: string;
  startTime: number;
  endTime: number;
  category?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  rating?: string;
  icon?: string;
  isLive: boolean;
  isNew: boolean;
}

export interface EPGProgram {
  id: string;
  channelId: string;
  title: string;
  description?: string;
  start: number;
  end: number;
  category?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  rating?: string;
  icon?: string;
  isLive: boolean;
  isNew: boolean;
}

export interface EPGChannel {
  id: string;
  name: string;
  logo?: string;
  number?: string;
  events: EPGEvent[];
}

export interface EPGData {
  programs: EPGProgram[];
  generatedAt: number;
  source: string;
  url?: string;
}

export interface StreamSource {
  url: string;
  type: 'hls' | 'dash' | 'mp4' | 'unknown';
  drm?: {
    type: 'widevine' | 'playready' | 'fairplay';
    licenseUrl: string;
    certificateUrl?: string;
  };
  headers?: Record<string, string>;
  startTime?: number;
}

export interface PlayerCapabilities {
  hls: boolean;
  dash: boolean;
  playbackRate: number[];
  audioTracks: boolean;
  subtitleTracks: boolean;
  qualitySelection: boolean;
  fullscreen: boolean;
  pictureInPicture: boolean;
  drm: boolean;
  nativeHLS: boolean;
  supportsHLSjs: boolean;
  supportsWebCodecs: boolean;
  supportsMediaSession: boolean;
  supportsWakeLock: boolean;
}

export interface PlayerConfig {
  autoPlay: boolean;
  muted: boolean;
  volume: number;
  playbackRate: number;
  preferredLanguage: string;
  preferredQuality: 'auto' | string;
  subtitleSettings: SubtitleSettings;
  controlsTimeout: number;
  enablePIP: boolean;
  enableKeyboard: boolean;
  enableTouch: boolean;
  enableRemote: boolean;
  forceHLSjs?: boolean;
  hlsjsConfig?: Record<string, any>;
  doubleTapSeek?: number;
  autoPlayNext?: boolean;
  swipeSeek?: boolean;
}

export interface SubtitleSettings {
  enabled: boolean;
  language: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  edgeStyle: 'none' | 'raised' | 'depressed' | 'uniform' | 'drop-shadow';
  edgeColor: string;
  windowColor: string;
  windowOpacity: number;
}

export interface AudioTrack {
  id: string;
  label: string;
  language: string;
  kind: 'main' | 'alternative' | 'description' | 'translation' | 'commentary';
  enabled: boolean;
  isDefault: boolean;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  kind: 'subtitles' | 'captions' | 'descriptions' | 'chapters' | 'metadata';
  mode: 'disabled' | 'hidden' | 'showing';
  isDefault: boolean;
  isForced: boolean;
  src?: string;
}

export interface QualityOption {
  id: string;
  label: string;
  width: number;
  height: number;
  bitrate: number;
  isAuto: boolean;
  selected: boolean;
}

export interface PlayerState {
  currentSource: StreamSource | null;
  currentContent: AnyContent | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isMuted: boolean;
  volume: number;
  currentTime: number;
  duration: number;
  playbackRate: number;
  isFullscreen: boolean;
  isPIP: boolean;
  currentQuality: QualityOption | null;
  availableQualities: QualityOption[];
  currentAudioTrack: AudioTrack | null;
  availableAudioTracks: AudioTrack[];
  currentSubtitleTrack: SubtitleTrack | null;
  availableSubtitleTracks: SubtitleTrack[];
  error: PlayerError | null;
  buffered: TimeRanges | null;
  seekable: TimeRanges | null;
}

export interface PlayerError {
  code: number | string;
  message: string;
  recoverable: boolean;
  timestamp: number;
}

export type PlayerEventType =
  | 'play'
  | 'pause'
  | 'ended'
  | 'timeupdate'
  | 'progress'
  | 'waiting'
  | 'playing'
  | 'canplay'
  | 'canplaythrough'
  | 'error'
  | 'ratechange'
  | 'volumechange'
  | 'seeking'
  | 'seeked'
  | 'fullscreenchange'
  | 'qualitychange'
  | 'audiotrackchange'
  | 'subtitletrackchange'
  | 'loadedmetadata'
  | 'loadstart'
  | 'loadeddata'
  | 'sourcechange'
  | 'enginechange'
  | 'statechange';

export interface PlayerEvent {
  type: PlayerEventType;
  timestamp: number;
  data?: any;
}

export type PlayerEventHandler = (event: PlayerEvent) => void;

export interface PlayerEngine {
  readonly engineId: string;
  readonly capabilities: PlayerCapabilities;

  init(config: PlayerConfig): Promise<void>;
  attachVideoElement(video: HTMLVideoElement): void;
  load(source: StreamSource, content?: UIContentItem): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(time: number): Promise<void>;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setPlaybackRate(rate: number): Promise<boolean>;
  setAudioTrack(trackId: string): Promise<void>;
  setSubtitleTrack(trackId: string): void;
  setQuality(qualityId: string): Promise<void>;
  enterFullscreen(): Promise<void>;
  exitFullscreen(): Promise<void>;
  requestPIP(): Promise<void>;
  exitPIP(): Promise<void>;

  getState(): PlayerState;
  on(event: PlayerEventType, handler: PlayerEventHandler): void;
  off(event: PlayerEventType, handler: PlayerEventHandler): void;
  destroy(): void;
}

export interface EngineFactory {
  createEngine(capabilities: PlayerCapabilities, config: PlayerConfig): PlayerEngine;
  getSupportedEngines(): string[];
}

export interface DeviceCapabilities {
  platform: 'web' | 'mobile' | 'safari' | 'tizen' | 'tv-web';
  userAgent: string;
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
  isTouch: boolean;
  isTV: boolean;
  hasKeyboard: boolean;
  hasMouse: boolean;
  hasGamepad: boolean;
  nativeHLS: boolean;
  nativeDASH: boolean;
  supportsHLSjs: boolean;
  supportsWebCodecs: boolean;
  supportsMediaSession: boolean;
  supportsPIP: boolean;
  supportsWakeLock: boolean;
  storage: StorageEstimate | null;
  maxTouchPoints: number;
}

export interface StorageEstimate {
  quota: number;
  usage: number;
  usageDetails?: Record<string, number>;
}

export interface InputManager {
  onKeyDown: (handler: (event: KeyboardEvent) => void) => void;
  onKeyUp: (handler: (event: KeyboardEvent) => void) => void;
  onRemoteKey: (handler: (key: RemoteKey) => void) => void;
  onGamepadButton: (handler: (button: GamepadButton) => void) => void;
}

export type RemoteKey =
  | 'up' | 'down' | 'left' | 'right'
  | 'enter' | 'back' | 'home' | 'menu'
  | 'play' | 'pause' | 'playpause'
  | 'fastforward' | 'rewind' | 'stop'
  | 'volumeup' | 'volumedown' | 'mute'
  | 'info' | 'guide' | 'exit'
  | 'red' | 'green' | 'yellow' | 'blue'
  | 'channelup' | 'channeldown'
  | 'number0' | 'number1' | 'number2' | 'number3' | 'number4'
  | 'number5' | 'number6' | 'number7' | 'number8' | 'number9';

export interface GamepadButton {
  index: number;
  pressed: boolean;
  value: number;
}

export interface DisplayManager {
  requestFullscreen: (element: HTMLElement) => Promise<void>;
  exitFullscreen: () => Promise<void>;
  keepScreenOn: (enabled: boolean) => void;
  getOrientation: () => ScreenOrientation;
  lockOrientation: (orientation: OrientationLockType) => Promise<void>;
}

export interface NetworkManager {
  isOnline: () => boolean;
  onOnline: (handler: () => void) => void;
  onOffline: (handler: () => void) => void;
  getConnectionType: () => string;
  getDownlink: () => number;
}

export interface StorageManager {
  getEstimate: () => Promise<StorageEstimate>;
  persist: () => Promise<boolean>;
  clear: () => Promise<void>;
}

export interface UISettings {
  theme: 'dark' | 'light' | 'system';
  accentColor: string;
  fontSize: 'small' | 'medium' | 'large';
  reduceMotion: boolean;
  highContrast: boolean;
  tvMode: boolean;
  compactMode: boolean;
  showAdultContent: boolean;
  language: string;
  region: string;
}

export interface PlayerSettings {
  autoPlay: boolean;
  autoPlayNext: boolean;
  skipIntro: boolean;
  skipCredits: boolean;
  defaultVolume: number;
  defaultPlaybackRate: number;
  preferredQuality: 'auto' | string;
  preferredAudioLanguage: string;
  preferredSubtitleLanguage: string;
  subtitleSettings: SubtitleSettings;
  controlsTimeout: number;
  showBuffering: boolean;
  doubleTapSeek: number;
  swipeSeek: boolean;
}

export interface ProviderSettings {
  autoUpdate: boolean;
  updateInterval: number;
  concurrentConnections: number;
  timeout: number;
  retryAttempts: number;
  userAgent: string;
  proxyUrl?: string;
}

export interface PrivacySettings {
  analytics: boolean;
  crashReporting: boolean;
  historyRetentionDays: number;
  progressRetentionDays: number;
  allowExternalMetadata: boolean;
}

export interface AppSettings {
  ui: UISettings;
  player: PlayerSettings;
  providers: ProviderSettings;
  privacy: PrivacySettings;
  version: string;
  lastMigration: number;
}

export interface AppEvent {
  type: string;
  payload: any;
  timestamp: number;
}

export type AppEventType =
  | 'provider:added'
  | 'provider:removed'
  | 'provider:updated'
  | 'provider:sync:started'
  | 'provider:sync:completed'
  | 'provider:sync:failed'
  | 'catalog:updated'
  | 'content:play'
  | 'content:pause'
  | 'content:ended'
  | 'content:progress'
  | 'favorite:added'
  | 'favorite:removed'
  | 'watchlist:added'
  | 'watchlist:removed'
  | 'search:performed'
  | 'settings:changed'
  | 'theme:changed'
  | 'tvMode:toggled'
  | 'error:occurred'
  | 'network:online'
  | 'network:offline'
  | 'pwa:update:available'
  | 'pwa:update:ready';

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export type RequireAtLeastOne<T, Keys extends keyof T = keyof T> =
  Pick<T, Exclude<keyof T, Keys>> &
  {
    [K in Keys]-?: Required<Pick<T, K>> & Partial<Pick<T, Exclude<Keys, K>>>;
  }[Keys];

export type AsyncState<T> = {
  data: T | null;
  loading: boolean;
  error: Error | null;
};

export type PaginatedResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

export interface FilterOptions {
  query?: string;
  type?: ContentType[];
  genres?: string[];
  categories?: string[];
  providers?: string[];
  yearFrom?: number;
  yearTo?: number;
  durationFrom?: number;
  durationTo?: number;
  hasProgress?: boolean;
  isFavorite?: boolean;
  isInWatchlist?: boolean;
  sortBy?: 'name' | 'year' | 'duration' | 'addedAt' | 'lastPlayedAt' | 'progress';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export type OrientationLockType = 'portrait-primary' | 'portrait-secondary' | 'landscape-primary' | 'landscape-secondary' | 'portrait' | 'landscape';