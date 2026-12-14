# STREAMBOX

Plataforma multimedia premium PWA con experiencia tipo Netflix, IPTV, VOD y compatibilidad multiplataforma.

## Características

- 🎬 **Catálogo inteligente** - Organización automática de películas, series, TV en vivo
- 📺 **TV en vivo** - Canales con EPG, guía de programación, favoritos
- ▶️ **Reproductor premium** - Velocidades, audio, subtítulos, calidad, PIP
- 📱 **PWA instalable** - Funciona offline, instalable en móviles, TV, desktop
- 🎮 **Control remoto** - Navegación espacial para TV, gamepad, teclado
- 🔍 **Búsqueda global** - Fuzzy search, historial, sugerencias
- ❤️ **Favoritos y Mi lista** - Persistencia local
- 📊 **Continuar viendo** - Progreso automático, reanudación inteligente
- 🔒 **Privacidad first** - Sin tracking, datos locales, encriptación opcional

## Arquitectura

```
src/
├── app/                 # Configuración principal
├── components/          # Componentes UI reutilizables
├── features/            # Features por dominio (home, movies, series, live-tv, etc.)
├── hooks/               # Custom hooks
├── layouts/             # Layouts (Desktop, TV, Player)
├── models/              # Tipos TypeScript
├── platform/            # Adapters por plataforma (Web, Mobile, Safari, Samsung Tizen)
├── player/              # Motor de reproducción (HTML5, HLS.js, AVPlay stub)
├── services/            # Servicios (storage, providers, metadata)
├── styles/              # CSS variables, global, components
└── pwa/                 # Service Worker, manifest, updates
```

## Tecnologías

- **Frontend**: React 18 + TypeScript + Vite
- **Estado**: Zustand
- **Routing**: React Router v6
- **Storage**: IndexedDB (idb) + LocalStorage
- **Styling**: CSS Variables + CSS Modules
- **Testing**: Vitest + Playwright
- **PWA**: Workbox + Vite PWA Plugin

## Instalación

```bash
# Instalar dependencias
npm install

# Desarrollo
npm run dev

# Build producción
npm run build

# Preview build
npm run preview

# Tests
npm run test
npm run test:ui

# E2E tests
npm run e2e

# Linting
npm run lint
npm run format

# Type checking
npm run typecheck
```

## Configuración de Proveedores

### M3U/M3U8
- Archivo local o URL remota
- Soporte para M3U extendida (#EXTINF, #EXTGRP)
- Detección automática de series (S01E01, 1x01, etc.)
- Parser incremental para listas grandes (>50k items)

### Xtream Codes
- URL base, usuario, contraseña
- Live TV, VOD, Series, EPG
- Categorías, logos, metadatos

## Reproductor

### Motores soportados
- **HTML5 nativo** - MP4, WebM, HLS nativo (Safari)
- **HLS.js** - HLS en Chrome/Firefox/Edge
- **Samsung AVPlay** - Preparado para Tizen nativo

### Controles
- Velocidades: 0.5x - 2x
- Pistas de audio múltiples
- Subtítulos (WebVTT, SRT) con styling
- Selección de calidad adaptativa
- Picture-in-Picture
- Seek preciso (+/- 10s, swipe, barra)

## Compatibilidad

| Plataforma | Estado | Notas |
|------------|--------|-------|
| Chrome/Edge/Firefox (Desktop) | ✅ Completo | HLS.js fallback |
| Safari (iOS/macOS) | ✅ Completo | HLS nativo |
| Chrome Android | ✅ Completo | Touch gestures |
| Samsung Tizen (Navegador) | 🟡 Parcial | HLS nativo, sin PWA install |
| Samsung Tizen (Nativo) | 🔮 Preparado | AVPlay adapter stub |
| Smart TV Web (Genérico) | 🟡 Parcial | Remote navigation |

## Almacenamiento

- **IndexedDB**: Catálogo, historial, progreso, favoritos, EPG
- **LocalStorage**: Preferencias UI, tema, configuración player
- **Encriptación**: Credenciales sensibles (Web Crypto API)
- **Límites**: Limpieza automática, export/import JSON

## Scripts disponibles

```json
{
  "dev": "vite",
  "build": "tsc && vite build",
  "preview": "vite preview",
  "lint": "eslint . --ext ts,tsx",
  "format": "prettier --write \"src/**/*.{ts,tsx,css,md}\"",
  "test": "vitest",
  "test:ui": "vitest --ui",
  "test:run": "vitest run",
  "test:coverage": "vitest run --coverage",
  "e2e": "playwright test",
  "e2e:ui": "playwright test --ui",
  "typecheck": "tsc --noEmit"
}
```

## Estructura de datos principal

```typescript
// Contenido unificado
interface AnyContent {
  id: string;
  providerId: string;
  type: 'live' | 'movie' | 'series' | 'episode';
  name: string;
  poster?: string;
  streamUrl: string;
  genres: string[];
  categories: string[];
  // ... metadatos extendidos
}

// Progreso de reproducción
interface PlaybackProgress {
  contentId: string;
  position: number;
  duration: number;
  percentage: number;
  lastPlayedAt: number;
  completed: boolean;
}
```

## Próximos pasos (Roadmap)

- [ ] Fase 1: MVP funcional (importación, catálogo, player básico)
- [ ] Fase 2: Experiencia premium (Home Netflix, carruseles, detalles)
- [ ] Fase 3: Reproductor avanzado (velocidades, audio, subs, calidad)
- [ ] Fase 4: TV y EPG (guía programación, remote navigation)
- [ ] Fase 5: Compatibilidad (Safari, Samsung TV, PWA)
- [ ] Fase 6: Optimización (rendimiento, seguridad, tests, docs)

## Licencia

MIT License - Ver LICENSE para detalles.