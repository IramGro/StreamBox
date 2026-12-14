# STREAMBOX - Documento de Arquitectura

## 1. Visión General

STREAMBOX es una plataforma multimedia PWA premium que permite a los usuarios administrar sus propias fuentes de contenido (M3U, Xtream Codes, URLs remotas) y consumirlas desde una interfaz unificada inspirada en plataformas comerciales como Netflix, Disney+ y Prime Video.

## 2. Principios Arquitectónicos

### Separación de Responsabilidades
- **Frontend**: React + TypeScript + Vite - Interfaz de usuario, navegación, estado local
- **Provider Manager**: Módulo independiente para gestión de fuentes de contenido
- **Catalog Engine**: Modelo de datos unificado independiente de proveedores
- **Player Engine**: Interfaz común con adaptadores para HTML5, HLS.js, Samsung AVPlay
- **Platform Adapters**: Abstracción para Web Desktop, Mobile, Safari iOS, Samsung Tizen
- **Storage Layer**: IndexedDB para catálogo/historial, LocalStorage para preferencias
- **Backend (Opcional)**: Node.js/TypeScript para proxy, normalización, CORS

### Modularidad
Cada feature es un módulo autocontenido con:
- Implementación
- Validación
- Pruebas
- Documentación
- Manejo de errores

### Extensibilidad
- Interfaces (TypeScript interfaces) definen contratos entre módulos
- Patrones Strategy para motores de reproducción
- Patrones Adapter para plataformas
- Event-driven para comunicación entre módulos

## 3. Modelo de Datos

### Entidades Principales

```typescript
// Tipos de contenido
type ContentType = 'live' | 'movie' | 'series' | 'episode' | 'channel';

interface BaseContent {
  id: string;                    // ID interno estable (UUID)
  providerId: string;            // Referencia al proveedor
  type: ContentType;
  name: string;
  description?: string;
  poster?: string;               // URL de portada/poster
  logo?: string;                 // URL de logo (para canales)
  genres: string[];
  categories: string[];
  year?: number;
  duration?: number;             // En segundos
  metadata: Record<string, any>; // Metadatos extendidos
  availability: 'available' | 'unavailable' | 'unknown';
  createdAt: number;
  updatedAt: number;
}

interface LiveChannel extends BaseContent {
  type: 'live';
  streamUrl: string;
  epgId?: string;
  group?: string;
  tvgId?: string;
  catchup?: boolean;
  timeshift?: boolean;
}

interface Movie extends BaseContent {
  type: 'movie';
  streamUrl: string;
}

interface Series extends BaseContent {
  type: 'series';
  seasons: Season[];
  totalEpisodes: number;
  status: 'continuing' | 'ended' | 'cancelled';
}

interface Season {
  id: string;
  seriesId: string;
  seasonNumber: number;
  name?: string;
  poster?: string;
  episodes: Episode[];
  episodeCount: number;
}

interface Episode extends BaseContent {
  type: 'episode';
  seriesId: string;
  seasonId: string;
  seasonNumber: number;
  episodeNumber: number;
  streamUrl: string;
  airDate?: number;
}

interface Category {
  id: string;
  name: string;
  providerId?: string;
  contentType?: ContentType;
  itemCount: number;
}

interface Provider {
  id: string;
  name: string;
  type: 'm3u' | 'm3u8' | 'xtream' | 'url';
  config: ProviderConfig;
  status: 'active' | 'inactive' | 'error' | 'updating';
  lastSync?: number;
  error?: string;
  catalogStats: CatalogStats;
  preferences: ProviderPreferences;
}

interface ProviderConfig {
  // M3U/M3U8
  url?: string;
  file?: File;
  // Xtream Codes
  baseUrl?: string;
  username?: string;
  password?: string;
  // Común
  name: string;
  epgUrl?: string;
  logoBaseUrl?: string;
  updateInterval?: number; // En horas
}

interface CatalogStats {
  liveChannels: number;
  movies: number;
  series: number;
  episodes: number;
  categories: number;
}

interface ProviderPreferences {
  hideAdultContent: boolean;
  preferredLanguage?: string;
  preferredQuality?: string;
  autoUpdate: boolean;
}
```

### Progreso y Historial

```typescript
interface PlaybackProgress {
  id: string;
  contentId: string;
  providerId: string;
  contentType: ContentType;
  streamUrl: string;
  position: number;           // En segundos
  duration: number;           // En segundos
  percentage: number;         // 0-100
  startedAt: number;
  lastPlayedAt: number;
  completed: boolean;
  seasonNumber?: number;
  episodeNumber?: number;
  // Historial de sesiones
  sessions: PlaybackSession[];
}

interface PlaybackSession {
  startedAt: number;
  endedAt: number;
  startPosition: number;
  endPosition: number;
  completed: boolean;
}

interface Favorite {
  id: string;
  contentId: string;
  providerId: string;
  addedAt: number;
}

interface SearchHistoryItem {
  id: string;
  query: string;
  timestamp: number;
  resultCount: number;
}
```

## 4. Arquitectura del Frontend

### Estructura de Carpetas

```
src/
├── app/                    # Configuración de la app, providers, router
├── routes/                 # Definición de rutas
├── layouts/                # Layouts principales (MainLayout, TVLayout, PlayerLayout)
├── components/
│   ├── common/             # Componentes base (Button, Input, Modal, Loader, etc.)
│   ├── navigation/         # Sidebar, Header, BottomNav, FocusManager
│   ├── cards/              # ContentCard, HeroCard, ChannelCard, EpisodeCard
│   ├── carousels/          # HorizontalCarousel, VerticalList, Grid
│   ├── player/             # PlayerControls, QualitySelector, AudioSelector, SubtitleSelector
│   ├── dialogs/            # ConfirmDialog, ProgressDialog, SettingsDialog
│   └── forms/              # ProviderForm, SearchForm, SettingsForm
├── features/
│   ├── home/               # HeroBanner, ContinueWatching, MyList, Rows
│   ├── providers/          # ProviderList, ProviderForm, ProviderSync
│   ├── catalog/            # CatalogView, CategoryView, ContentDetail
│   ├── movies/             # MovieGrid, MovieDetail
│   ├── series/             # SeriesGrid, SeriesDetail, SeasonView, EpisodeList
│   ├── live-tv/            # ChannelGrid, ChannelGuide, MiniPlayer
│   ├── epg/                # EPGGrid, EPGChannelRow, EPGProgram
│   ├── search/             # SearchPage, SearchResults, SearchSuggestions
│   ├── favorites/          # FavoritesView
│   ├── history/            # HistoryView, ContinueWatchingRow
│   └── settings/           # SettingsPage, StorageSettings, PlayerSettings
├── services/
│   ├── providers/          # ProviderManager, M3UParser, XtreamClient, ProviderFactory
│   ├── metadata/           # MetadataEnricher, TMDBClient (opcional)
│   ├── storage/            # IndexedDBService, LocalStorageService, StorageManager
│   └── api/                # APIClient (para backend opcional)
├── player/
│   ├── core/               # PlayerEngine, PlayerState, PlayerEvents
│   ├── engines/            # HTML5Engine, HLSEngine, EngineFactory
│   ├── adapters/           # SamsungAVPlayAdapter (preparado para futuro)
│   ├── controls/           # ControlBar, TouchControls, RemoteControls
│   ├── tracks/             # AudioTrackManager, SubtitleTrackManager
│   ├── subtitles/          # SubtitleParser, SubtitleRenderer, WebVTTParser
│   └── playback/           # PlaybackController, SpeedController, QualityController
├── platform/
│   ├── web/                # WebPlatformAdapter
│   ├── mobile/             # MobilePlatformAdapter
│   ├── safari/             # SafariPlatformAdapter
│   └── samsung/            # TizenPlatformAdapter (stub para futuro)
├── hooks/                  # Custom hooks (useCatalog, usePlayer, useProviders, etc.)
├── store/                  # Estado global (Zustand/Redux Toolkit)
├── models/                 # Tipos TypeScript, validadores, transformers
├── utils/                  # Helpers, formatters, constants
├── styles/                 # CSS variables, global styles, theme
├── config/                 # Configuración de la app, feature flags
└── pwa/                    # Service Worker, manifest, update logic
```

### Gestión de Estado

**Zustand** para estado global ligero:
- `useProviderStore` - Proveedores, catálogo, sincronización
- `usePlayerStore` - Estado del reproductor, controles, pistas
- `useUISettingsStore` - Tema, modo TV, preferencias de UI
- `useSearchStore` - Historial de búsqueda, sugerencias

**React Context** para:
- `PlatformContext` - Capacidades del dispositivo actual
- `PlayerContext` - Instancia del reproductor activo

### Ruteo

React Router v6 con:
- Rutas públicas: `/`, `/search`, `/settings`, `/providers`
- Rutas de contenido: `/movie/:id`, `/series/:id`, `/series/:id/season/:seasonNum`, `/live/:id`, `/episode/:id`
- Rutas de reproductor: `/player/:contentId` (modal o pantalla completa)
- Lazy loading por feature

### Virtualización

- **react-window** para listas grandes (catálogo, EPG, canales)
- **react-virtualized-auto-sizer** para contenedores responsivos
- Lazy loading de imágenes con **IntersectionObserver**

## 5. Provider Manager

### Arquitectura

```
ProviderManager (Singleton)
├── ProviderFactory
│   ├── M3UProvider
│   ├── M3U8Provider
│   ├── XtreamProvider
│   └── URLProvider
├── ProviderRegistry
├── CatalogNormalizer
├── SyncScheduler
└── EventEmitter
```

### Parser M3U/M3U8

Procesamiento incremental con **Web Workers** para listas > 1000 items:
- Chunk parsing (1000 líneas por chunk)
- Progress reporting via postMessage
- Cancelación soportada
- Detección de duplicados por `tvg-id` + `stream-url`
- Extracción de: `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `tvg-shift`, `tvg-rec`, `catchup`, `timeshift`

### Cliente Xtream Codes

- Autenticación con `username`/`password` + `base_url`
- Endpoints: `/player_api.php?action=get_live_categories`, `get_vod_categories`, `get_series_categories`, `get_live_streams`, `get_vod_streams`, `get_series`, `get_series_info`, `get_epg`
- Manejo de tokens de sesión
- Reintentos con backoff exponencial
- Validación de credenciales antes de guardar

### Normalización

Todos los proveedores convierten a modelo común:
```typescript
interface NormalizedContent {
  providerId: string;
  providerType: string;
  externalId: string;        // ID original del proveedor
  type: ContentType;
  name: string;
  // ... resto de campos BaseContent
}
```

## 6. Catálogo Multimedia

### Indexado

- Índice por `providerId` + `externalId` → `internalId`
- Índice por tipo de contenido
- Índice por categorías/géneros
- Índice de búsqueda (Fuse.js para fuzzy search)

### Enriquecimiento de Metadatos (Opcional)

- Cliente TMDB/OMDB configurable
- Matching por nombre + año + tipo
- Confianza de match (alta/media/baja)
- Corrección manual por usuario
- Cache local de metadatos enriquecidos

## 7. Reproductor Premium

### Player Engine Interface

```typescript
interface PlayerEngine {
  readonly engineId: string;
  readonly capabilities: PlayerCapabilities;
  
  init(config: PlayerConfig): Promise<void>;
  load(source: StreamSource): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  seek(time: number): Promise<void>;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setPlaybackRate(rate: number): Promise<boolean>;
  setAudioTrack(trackId: string): Promise<void>;
  setSubtitleTrack(trackId: string): void;
  setQuality(qualityId: string): Promise<void>;
  enterFullscreen(): Promise<void>;
  exitFullscreen(): Promise<void>;
  destroy(): void;
  
  on(event: PlayerEvent, handler: EventHandler): void;
  off(event: PlayerEvent, handler: EventHandler): void;
}

interface PlayerCapabilities {
  hls: boolean;
  dash: boolean;
  playbackRate: number[];      // [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
  audioTracks: boolean;
  subtitleTracks: boolean;
  qualitySelection: boolean;
  fullscreen: boolean;
  pictureInPicture: boolean;
  drm: boolean;
}
```

### Adaptadores Implementados

1. **HTML5Engine** - Video nativo, MP4, WebM, HLS nativo (Safari)
2. **HLSEngine** - HLS.js para navegadores sin HLS nativo (Chrome, Firefox, Edge)
3. **SamsungAVPlayAdapter** - Stub preparado para Tizen nativo (futuro)

### Selección de Motor

```typescript
function selectEngine(capabilities: DeviceCapabilities, source: StreamSource): PlayerEngine {
  if (source.type === 'hls') {
    if (capabilities.nativeHLS) return new HTML5Engine();
    if (capabilities.supportsHLSjs) return new HLSEngine();
  }
  if (source.type === 'dash') {
    if (capabilities.nativeDASH) return new HTML5Engine();
    // TODO: Dash.js engine
  }
  return new HTML5Engine(); // Fallback
}
```

### Controles

- **Desktop**: Mouse/teclado, hover para tooltips
- **Mobile**: Touch, swipe seek, double-tap ±10s, tap controles
- **TV**: Spatial navigation, focus management, remote keys (Up/Down/Left/Right/Enter/Back/Play/Pause/Fwd/Rew)

### Persistencia de Progreso

- Guardado cada 10s durante reproducción
- Guardado inmediato en: pause, seek, ended, visibilitychange, beforeunload
- Umbral de "completado": 90% configurable
- Limpieza automática de progresos > 30 días sin actividad (configurable)

## 8. PWA Architecture

### Service Worker (Workbox)

```typescript
// Estrategias de cache
- Static assets: CacheFirst + precacheManifest
- API/Provider responses: NetworkFirst + cache fallback (5 min)
- Images: CacheFirst + expiration (30 días, 100MB)
- Streams: NO cache (solo manifest/segmentos si HLS.js lo maneja)
```

### Manifest

```json
{
  "name": "STREAMBOX",
  "short_name": "STREAMBOX",
  "description": "Plataforma multimedia premium",
  "start_url": "/",
  "display": "standalone",
  "orientation": "landscape-primary",
  "theme_color": "#0f0f0f",
  "background_color": "#000000",
  "icons": [...],
  "categories": ["entertainment", "video"],
  "shortcuts": [
    { "name": "Continuar viendo", "url": "/?continue=true" },
    { "name": "TV en vivo", "url": "/live" }
  ]
}
```

### Offline Support

- Página offline personalizada
- Indicador de conectividad en UI
- Sincronización diferida de progreso al reconectar
- Cache de catálogo para navegación offline

## 9. Platform Adapters

### Interfaz Común

```typescript
interface PlatformAdapter {
  readonly platformId: string;
  readonly capabilities: DeviceCapabilities;
  
  init(): Promise<void>;
  getInputManager(): InputManager;
  getDisplayManager(): DisplayManager;
  getStorageManager(): StorageManager;
  getNetworkManager(): NetworkManager;
  enterFullscreen(element: HTMLElement): Promise<void>;
  exitFullscreen(): Promise<void>;
  keepScreenOn(enabled: boolean): void;
}
```

### Implementaciones

| Plataforma | Adapter | Notas |
|------------|---------|-------|
| Web Desktop | WebPlatformAdapter | Keyboard, mouse, gamepad |
| Mobile Web | MobilePlatformAdapter | Touch, orientation, PWA install |
| Safari iOS | SafariPlatformAdapter | HLS nativo, no HLS.js, PWA limitado |
| Samsung Tizen | TizenPlatformAdapter | AVPlay, remote, TV APIs (futuro) |
| Smart TV Web | TVWebPlatformAdapter | Remote, spatial nav, limited storage |

## 10. Backend (Opcional)

### Cuándo se usa

- Proxy CORS para streams M3U8
- Normalización de proveedores Xtream
- Procesamiento de EPG (XMLTV parsing)
- Generación de tokens seguros
- Validación de streams

### Stack

- **Fastify** + TypeScript
- **Zod** para validación
- **Helmet** para seguridad
- **Rate limiting** por IP
- **Proxy** solo para dominios permitidos (allowlist)

### Endpoints

```
POST   /api/proxy/stream       # Proxy de stream (con validación)
POST   /api/proxy/playlist     # Proxy de playlist M3U/M3U8
POST   /api/xtream/validate    # Validar credenciales Xtream
GET    /api/xtream/:action     # Proxy a API Xtream
POST   /api/epg/parse          # Parsear XMLTV
GET    /api/metadata/search    # Búsqueda metadatos (TMDB proxy)
```

## 11. Seguridad

### Frontend

- **CSP**: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' https: blob:; connect-src 'self' https: wss:;`
- Sanitización de metadatos (DOMPurify)
- Validación de URLs (allowlist de protocolos: https:, blob:)
- No logging de credenciales
- Credenciales en IndexedDB con encriptación simple (Web Crypto API)

### Backend

- Rate limiting: 100 req/min/IP
- Proxy solo a dominios en allowlist configurable
- Validación estricta de entrada (Zod)
- Headers de seguridad (Helmet)
- No almacenar credenciales en logs

## 12. Testing Strategy

### Unit Tests (Vitest)

- Parsers M3U/Xtream
- Normalizadores
- Storage managers
- Player engines (mocked)
- Utilities

### Integration Tests

- Provider sync flow
- Catalog indexing
- Progress persistence
- Search functionality

### E2E Tests (Playwright)

- Chromium, Firefox, WebKit (Safari)
- Flujos críticos: agregar proveedor → navegar → reproducir → continuar viendo
- TV navigation (keyboard simulation)
- PWA install flow
- Offline behavior

### Device Testing

- Desktop: Chrome, Firefox, Edge, Safari
- Mobile: Chrome Android, Safari iOS
- TV: Samsung Tizen (cuando esté disponible), navegador TV web

## 13. Performance Budgets

| Métrica | Target |
|---------|--------|
| First Contentful Paint | < 1.5s |
| Largest Contentful Paint | < 2.5s |
| Time to Interactive | < 3.5s |
| Bundle Size (gzipped) | < 200KB |
| Runtime Memory | < 100MB |
| 60fps scrolling | Always |
| Large list (10k items) render | < 100ms (virtualized) |

## 14. Fases de Desarrollo

### Fase 0: Arquitectura ✓ (Este documento)
- Revisar requisitos
- Identificar riesgos
- Definir modelo de datos
- Definir motor de reproducción
- Documentar decisiones

### Fase 1: MVP Funcional
- Proyecto React + TypeScript + Vite
- PWA básica (manifest, SW)
- Navegación (React Router)
- Importación M3U (file + URL)
- Xtream Codes (conexión básica)
- Catálogo normalizado
- Reproductor HTML5 básico
- Persistencia IndexedDB
- Historial básico

### Fase 2: Experiencia Premium
- Home tipo Netflix
- Carruseles virtualizados
- Portadas + skeleton loading
- Detalles de contenido
- Favoritos / Mi lista
- Continuar viendo
- Progreso de reproducción
- Series: temporadas/episodios

### Fase 3: Reproductor Avanzado
- Velocidades (0.5x - 2x)
- Selector audio/subtítulos
- Selector calidad
- Controles personalizados
- Seek preciso
- Next episode / Auto-play
- Skip intro/credits
- Gestión errores + retry

### Fase 4: TV y EPG
- TV en vivo (canales, logos, grupos)
- Guía de programación (EPG)
- Navegación por control remoto
- Favoritos de canales
- Historial de canales
- Modo TV (spatial navigation)

### Fase 5: Compatibilidad
- Safari iPhone/iPad (HLS nativo)
- Desktop (Chrome/Firefox/Edge)
- Samsung Smart TV (navegador)
- PWA install/updates
- Validación codecs/formats
- Adaptación motores

### Fase 6: Optimización
- Rendimiento (lazy, virtualización, cache)
- Seguridad (CSP, sanitización, encriptación)
- UX (animaciones, transiciones, accesibilidad)
- Pruebas completas
- Documentación
- Despliegue

## 15. Riesgos Técnicos y Mitigación

| Riesgo | Probabilidad | Impacto | Mitigación |
|--------|-------------|---------|------------|
| HLS.js no funciona en Safari | Alta | Alto | Usar HLS nativo en Safari, detectar y adaptar |
| Samsung TV no soporta PWA install | Media | Medio | Funcionar en navegador, preparar Tizen nativo futuro |
| Listas M3U > 50k items bloquean UI | Alta | Alto | Web Workers + chunking + virtualización |
| CORS bloquea streams | Alta | Alto | Backend proxy opcional con allowlist |
| IndexedDB quota exceeded | Media | Alto | Limpieza automática, compresión, export/import |
| DRM/Protección de streams | Baja | Medio | Documentar limitación, no soportar DRM propietario |
| EPG XMLTV grande (>50MB) | Media | Medio | Parseo streaming, retención configurable |

## 16. Decisiones Técnicas Clave

1. **React + Vite** sobre Next.js: SPA pura, PWA nativa, control total sobre SW
2. **Zustand** sobre Redux: Menos boilerplate, TypeScript nativo, performance
3. **CSS Variables + CSS Modules** sobre Tailwind/Styled: Bundle menor, theming nativo, sin runtime
4. **IndexedDB (idb)** sobre Dexie: API nativa moderna, bundle menor, control total
5. **HLS.js** como fallback: Solo cuando no hay HLS nativo, carga dinámica
6. **Fuse.js** para búsqueda: Fuzzy search client-side, sin backend requerido
7. **Workbox** para SW: Probado, mantenido, estrategias declarativas
8. **TypeScript strict mode**: Catch errors en compile time
9. **ESLint + Prettier + Husky**: Consistencia de código
10. **Vitest + Playwright**: Testing moderno, rápido, confiable

---

*Documento vivo - Actualizar en cada fase*