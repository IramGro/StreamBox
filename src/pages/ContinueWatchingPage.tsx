import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { getActiveProfileId } from '../services/profiles';
import { UIContentItem, ContentType, PlaybackProgress } from '../models';
import { useTVMode } from '../hooks/useTVMode';
import { PosterImage } from '../components/ui/Image';
import '../styles/catalog.css';

interface ProgressWithContent extends PlaybackProgress {
  content?: UIContentItem;
}

export function ContinueWatchingPage() {
  const { isTVMode } = useTVMode();
  const [items, setItems] = useState<ProgressWithContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterType, setFilterType] = useState<ContentType | 'all'>('all');

  useEffect(() => {
    loadContinueWatching();
    const onProfileChange = () => loadContinueWatching();
    window.addEventListener('streambox:profiles-change', onProfileChange);
    return () => window.removeEventListener('streambox:profiles-change', onProfileChange);
  }, []);

  const loadContinueWatching = async () => {
    try {
      const profileId = getActiveProfileId();
      const progressData = await storage.progress.getAll();
      const rawActive = progressData.filter(
        (p: any) => p.percentage > 0 && p.percentage < 95 && (p.profileId || 'default') === profileId
      );
      // Deduplicate by contentId, keeping the furthest progress (highest position)
      const bestByContent = new Map<string, any>();
      for (const p of rawActive) {
        const prev = bestByContent.get(p.contentId);
        if (!prev || (p.position || 0) > (prev.position || 0)) {
          bestByContent.set(p.contentId, p);
        }
      }
      const activeProgress = Array.from(bestByContent.values());
      const resolved = await Promise.all(
        activeProgress.map((p) => storage.content.getById(p.contentId))
      );
      const contentMap = new Map(
        resolved.filter((c): c is UIContentItem => Boolean(c)).map((c) => [c.id, c])
      );

      const uniqueSeriesIds = Array.from(
        new Set(activeProgress.map((p: any) => p.seriesId).filter(Boolean))
      );
      const resolvedSeries = await Promise.all(
        uniqueSeriesIds.map((sid) => storage.content.getById(sid as string))
      );
      const seriesPosterMap = new Map(
        resolvedSeries
          .filter((s): s is UIContentItem => Boolean(s && (s.poster || s.backdrop)))
          .map((s) => [s.id, s.poster || s.backdrop])
      );

      const filtered = activeProgress
        .map((p: any): ProgressWithContent => {
          const fallbackPoster = p.poster || (p.seriesId ? seriesPosterMap.get(p.seriesId) : undefined);
          const found = contentMap.get(p.contentId);
          if (found) {
            return {
              ...p,
              content: found.poster ? found : { ...found, poster: fallbackPoster },
            };
          }
          // Fallback for episodes/movies synced from another device before local catalog sync
          if (p.title || p.streamUrl) {
            return {
              ...p,
              content: {
                id: p.contentId,
                providerId: p.providerId || '',
                type: p.contentType || 'movie',
                name: p.title || 'Continuar viendo',
                poster: fallbackPoster,
                streamUrl: p.streamUrl,
                categories: [],
                genres: [],
                seasonNumber: p.seasonNumber,
                episodeNumber: p.episodeNumber,
                seriesId: p.seriesId,
              } as UIContentItem,
            };
          }
          return { ...p, content: undefined };
        })
        .filter((p) => p.content)
        .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);

      setItems(filtered);
    } catch (err) {
      console.error('Error loading continue watching:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (progressId: string) => {
    try {
      await storage.progress.remove(progressId);
      setItems(prev => prev.filter((p) => p.id !== progressId));
    } catch (err) {
      console.error('Error removing from continue watching:', err);
    }
  };

  const handleClearAll = async () => {
    if (!confirm('¿Limpiar todo el historial de "Continuar viendo"?')) return;
    try {
      for (const item of items) {
        if (item.percentage < 95) {
          await storage.progress.remove(item.id);
        }
      }
      setItems([]);
    } catch (err) {
      console.error('Error clearing continue watching:', err);
    }
  };

  const filteredItems = filterType === 'all'
    ? items
    : items.filter((i) => i.content?.type === filterType);

  if (loading) {
    return (
      <div className="catalog-skeleton">
        <div className="skeleton catalog-skeleton-hero" />
        <div className="skeleton catalog-skeleton-toolbar" />
        <div className="live-skeleton-grid">
          {Array.from({ length: 12 }).map((_, index) => (
            <div className="skeleton live-skeleton-card" key={index} />
          ))}
        </div>
      </div>
    );
  }

  if (filteredItems.length === 0) {
    return (
      <div className="catalog-page">
        <div className="catalog-empty catalog-empty--page">
          <div className="catalog-empty-icon">
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M4 7h16c1.1 0 2 .9 2 2v10c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V9c0-1.1.9-2 2-2z" />
              <polyline points="4 7 8 7 8 11" />
              <polyline points="4 4 8 4 8 8" />
            </svg>
          </div>
          <h2>Nada por continuar</h2>
          <p>
            {items.length === 0
              ? 'Empieza a ver contenido para que aparezca aquí'
              : `No hay ${filterType === 'all' ? 'contenido' : filterType} en progreso`}
          </p>
          <Link to="/" className="catalog-reset-btn">
            Explorar contenido
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-page providers-page">
      <div className="catalog-body">
        <header className="catalog-toolbar providers-toolbar" role="toolbar">
          <div className="catalog-toolbar-main">
            <h1 className="catalog-title providers-title">Continuar viendo</h1>
            <div className="catalog-view" role="group" aria-label="Modo de vista">
            <button
              type="button"
              className={`catalog-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="2" y="6" width="20" height="10" rx="2" />
                <polyline points="17 2 12 7 7 2" />
              </svg>
              <span>Cuadrícula</span>
            </button>
            <button
              type="button"
              className={`catalog-view-btn${viewMode === 'list' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
              </svg>
              <span>Lista</span>
            </button>
          </div>
        </div>

        <div className="catalog-toolbar-filters">
          <label className="catalog-select">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="catalog-select-icon"
            >
              <path d="M18 6L6 18m6-8v12a2 2 0 0 0 4 0V6a2 2 0 0 0-4 0z" />
              <line x1="6" y1="6" x2="6.01" y2="6" />
            </svg>
            <select
              value={filterType}
              onChange={(event) => setFilterType(event.target.value as any)}
              aria-label="Filtrar por tipo"
            >
              <option value="all">Todo</option>
              <option value="movie">Películas</option>
              <option value="series">Series</option>
              <option value="episode">Episodios</option>
              <option value="live">TV en vivo</option>
            </select>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="catalog-select-chevron"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </label>

          <span className="catalog-results" aria-live="polite">
            <strong>{filteredItems.length.toLocaleString('es-ES')}</strong> items
          </span>
        </div>
      </header>

      {filteredItems.length === 0 ? (
        <div className="catalog-empty catalog-empty--page">
          <div className="catalog-empty-icon">
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M4 7h16c1.1 0 2 .9 2 2v10c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V9c0-1.1.9-2 2-2z" />
              <polyline points="4 7 8 7 8 11" />
              <polyline points="4 4 8 4 8 8" />
            </svg>
          </div>
          <h2>Nada por continuar</h2>
          <p>
            {items.length === 0
              ? 'Empieza a ver contenido para que aparezca aquí'
              : `No hay ${filterType === 'all' ? 'contenido' : filterType} en progreso`}
          </p>
          <Link to="/" className="catalog-reset-btn">
            Explorar contenido
          </Link>
        </div>
      ) : (
        <>
          {viewMode === 'grid' ? (
            <div className="catalog-grid">
              {filteredItems.map((item) => (
                <ContinueWatchingCard
                  key={item.id}
                  item={item}
                  mode="grid"
                  onRemove={() => handleRemove(item.id)}
                />
              ))}
            </div>
          ) : (
            <div className="catalog-list">
              {filteredItems.map((item) => (
                <ContinueWatchingCard
                  key={item.id}
                  item={item}
                  mode="list"
                  onRemove={() => handleRemove(item.id)}
                />
              ))}
            </div>
          )}
        </>
      )}
      </div>
    </div>
  );
}

function ContinueWatchingCard({
  item,
  mode,
  onRemove,
}: {
  item: ProgressWithContent;
  mode: 'grid' | 'list';
  onRemove: () => void;
}) {
  const content = item.content!;
  const progressPercent = Math.round(item.percentage);
  const isLive = content.type === 'live';
  const isEpisode = content.type === 'episode';
  const playerPath = `/player/${content.type}/${content.id}`;

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const getResumeLabel = () => {
    if (isLive) return 'En vivo';
    if (isEpisode) return `Ep ${(content as any).episodeNumber || '?'}`;
    return formatTime(item.position);
  };

  if (mode === 'list') {
    return (
      <Link
        to={playerPath}
        className="catalog-list-row"
        aria-label={`Ver ${content.name}`}
      >
        <div className="catalog-list-poster">
          <PosterImage
            src={content.poster}
            alt={content.name}
            loading="lazy"
            placeholder="TV"
          />
        </div>

        <div className="catalog-list-body">
          <div className="catalog-list-top">
            <h3 className="catalog-list-title">{content.name}</h3>
            {content.rating && (
              <span className="catalog-list-rating">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path
                    d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.02L12 2 9.03 9.1 2 14.14l6.8-1.01z"
                  />
                </svg>
                {content.rating.toFixed(1)}
              </span>
            )}

            {content.description && (
              <p className="catalog-list-desc">{content.description}</p>
            )}

            {isLive && (
              <span className="catalog-list-play" aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <line x1="12" y1="5" x2="12" y2="19" />
                </svg>
              </span>
            )}
          </div>

          <span className="catalog-list-play" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
              <line x1="12" y1="5" x2="12" y2="19" />
            </svg>
          </span>
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={playerPath}
      className="catalog-card"
      aria-label={`Ver ${content.name}`}
    >
      <div className="catalog-card-poster">
        <PosterImage
          src={content.poster}
          alt={content.name}
          className="catalog-card-img"
          loading="lazy"
        />
      </div>

      {isLive && (
        <span className="catalog-card-play" aria-hidden="true">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <line x1="5" y1="12" x2="19" y2="12" />
            <line x1="12" y1="5" x2="12" y2="19" />
          </svg>
        </span>
      )}

      {content.rating && (
        <span className="catalog-rating">
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.02L12 2 9.03 9.1 2 14.14l6.8-1.01z"
            />
          </svg>
          {content.rating.toFixed(1)}
        </span>
      )}

      <div className="catalog-card-body">
        <h3 className="catalog-card-title">{content.name}</h3>
        {content.type === 'episode' && (content as any).seasonNumber && (
          <p className="catalog-card-meta">
            T{(content as any).seasonNumber} E{(content as any).episodeNumber} ·
            {formatTime(item.position)} / {formatTime(item.duration)}
          </p>
        )}
        {content.type !== 'episode' && (
          <p className="catalog-card-meta">
            {formatTime(item.position)} / {formatTime(item.duration)}
          </p>
        )}
      </div>
    </Link>
  );
}

function hasRating(item: any): boolean {
  return typeof item.rating === 'number' && item.rating > 0;
}

