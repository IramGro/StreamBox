import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { storage } from '../services/storage';
import { filterParentalItems } from '../services/parental';
import { getActiveProfileId } from '../services/profiles';
import { scheduleCloudPush } from '../services/syncCloud';
import { createXtreamSync } from '../services/xtream/sync';
import { PlaybackProgress, UIContentItem } from '../models';
import { MediaCard } from '../components/catalog/MediaCard';
import { PosterImage } from '../components/ui/Image';
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  ClockIcon,
  FilterIcon,
  GridIcon,
  ListIcon,
  PlayIcon,
  SearchIcon,
  SeriesIcon,
  StarIcon,
} from '../components/ui/Icons';
import '../styles/catalog.css';

type SortOption = 'added' | 'name' | 'year' | 'rating';

const NEW_BADGE_WINDOW = 1000 * 60 * 60 * 24 * 21;
const IS_TIZEN_TV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
const PAGE_SIZE = IS_TIZEN_TV ? 24 : 120;

function isNewItem(item: UIContentItem): boolean {
  if (!item.createdAt) return false;
  return Date.now() - item.createdAt < NEW_BADGE_WINDOW;
}

function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function episodeDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  return `${Math.round(seconds / 60)} min`;
}

function formatAirDate(timestamp?: number): string {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function getSeason(episode: UIContentItem): number {
  return (episode as any).seasonNumber ?? (episode as any).season ?? 1;
}

function seriesPath(series: UIContentItem): string {
  return `/series?open=${encodeURIComponent(series.id)}`;
}

function buildGridMeta(series: UIContentItem): string {
  const parts: string[] = [];
  if (series.year) parts.push(String(series.year));
  if (series.seasonCount) parts.push(`${series.seasonCount} temp.`);
  if (series.episodeCount) parts.push(`${series.episodeCount} eps`);
  if (parts.length < 2 && series.genres?.[0]) parts.push(series.genres[0]);
  return parts.join(' · ');
}

function buildListMeta(series: UIContentItem): string {
  const parts: string[] = [];
  if (series.year) parts.push(String(series.year));
  if (series.genres?.length) parts.push(series.genres.slice(0, 2).join(', '));
  if (series.seasonCount) parts.push(`${series.seasonCount} temporadas`);
  else if (series.episodeCount) parts.push(`${series.episodeCount} episodios`);
  return parts.join(' · ');
}

export function SeriesPage() {
  const [series, setSeries] = useState<UIContentItem[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [quickFilter, setQuickFilter] = useState<'none' | 'recent' | 'top'>('none');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('added');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedSeries, setSelectedSeries] = useState<UIContentItem | null>(null);
  const [episodes, setEpisodes] = useState<UIContentItem[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [searchParams, setSearchParams] = useSearchParams();
  const [openedSeriesId, setOpenedSeriesId] = useState<string | null>(null);
  const [progressByContent, setProgressByContent] = useState<Record<string, PlaybackProgress>>({});

  useEffect(() => {
    let cancelled = false;

    const loadSeries = async () => {
      try {
        const contentData = await storage.content.getAll({ type: ['series'], pageSize: 5000 });
        if (!cancelled) setSeries(filterParentalItems(contentData.items as UIContentItem[]));
      } catch (err) {
        console.error('Error loading series:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadSeries();

    return () => {
      cancelled = true;
    };
  }, []);

  const loadEpisodes = async (seriesId: string, providerId?: string) => {
    setEpisodesLoading(true);
    try {
      let contentData = await storage.content.getAll({
        type: ['episode'],
        seriesId,
        pageSize: 5000,
      });

      // Episodios no sincronizados todavía: descargarlos bajo demanda (1 petición)
      if (contentData.items.length === 0 && providerId) {
        const provider = await storage.providers.getById(providerId);
        if (provider && provider.type === 'xtream') {
          const syncService = createXtreamSync(provider);
          await syncService.syncSeriesEpisodes(seriesId);
          contentData = await storage.content.getAll({
            type: ['episode'],
            seriesId,
            pageSize: 5000,
          });
        }
      }

      const seriesEpisodes = contentData.items as UIContentItem[];
      setEpisodes(seriesEpisodes);

      const seasonNumbers = [...new Set(seriesEpisodes.map(getSeason))].sort((a, b) => a - b);
      setSelectedSeason(seasonNumbers[0] || 1);

      const progressEntries = (await storage.progress.getAll()) as PlaybackProgress[];
      const progressMap: Record<string, PlaybackProgress> = {};
      progressEntries.forEach((entry) => {
        progressMap[entry.contentId] = entry;
      });
      setProgressByContent(progressMap);
    } catch (err) {
      console.error('Error loading episodes:', err);
    } finally {
      setEpisodesLoading(false);
    }
  };

  // Deep link from Home or a series card: /series?open=<series id>
  useEffect(() => {
    const openId = searchParams.get('open');

    if (!openId) {
      if (selectedSeries) {
        setSelectedSeries(null);
        setEpisodes([]);
      }
      if (openedSeriesId) setOpenedSeriesId(null);
      return;
    }

    if (series.length === 0 || openedSeriesId === openId) return;

    const match = series.find((item) => item.id === openId);
    setOpenedSeriesId(openId);
    if (match) {
      setSelectedSeries(match);
      loadEpisodes(match.id, match.providerId);
    }
  }, [searchParams, series, openedSeriesId, selectedSeries]);

  const genres = useMemo(() => {
    const all = new Set<string>();
    series.forEach((item) => item.genres?.forEach((genre) => all.add(genre)));
    return Array.from(all).sort();
  }, [series]);

  const recentMinYear = new Date().getFullYear() - 1;

  const newCount = useMemo(() => series.filter(isNewItem).length, [series]);

  const latestSeries = useMemo(() => {
    return series.reduce<UIContentItem | null>((best, item) => {
      if (!(item.poster || item.backdrop)) return best;
      if (!best || (item.createdAt || 0) > (best.createdAt || 0)) return item;
      return best;
    }, null);
  }, [series]);

  const filteredSeries = useMemo(() => {
    let result = [...series];

    if (selectedGenre !== 'all') {
      result = result.filter((item) => item.genres?.includes(selectedGenre));
    }
    if (quickFilter === 'recent') {
      result = result.filter((item) => (item.year || 0) >= recentMinYear);
    } else if (quickFilter === 'top') {
      result = result.filter((item) => (item.rating || 0) >= 8);
    }
    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          item.description?.toLowerCase().includes(query)
      );
    }

    const cmpName = (a: UIContentItem, b: UIContentItem) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

    result.sort((a, b) => {
      if (sortBy === 'added') {
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      if (sortBy === 'name') return cmpName(a, b);
      if (sortBy === 'year') return (b.year || 0) - (a.year || 0) || cmpName(a, b);
      return (b.rating || 0) - (a.rating || 0) || cmpName(a, b);
    });

    return result;
  }, [series, selectedGenre, quickFilter, searchQuery, sortBy]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedGenre, quickFilter, searchQuery, sortBy]);

  const closeDetail = () => {
    setSelectedSeries(null);
    setEpisodes([]);
    setOpenedSeriesId(null);
    if (searchParams.has('open')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('open');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const resetFilters = () => {
    setSelectedGenre('all');
    setQuickFilter('none');
    setSearchQuery('');
    setSortBy('added');
  };

  const seasons = useMemo(
    () => [...new Set(episodes.map(getSeason))].sort((a, b) => a - b),
    [episodes]
  );
  const seasonEpisodes = useMemo(
    () => episodes.filter((episode) => getSeason(episode) === selectedSeason),
    [episodes, selectedSeason]
  );

  const heroArt = latestSeries?.backdrop || latestSeries?.poster;
  const totalPages = Math.max(1, Math.ceil(filteredSeries.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(0, Math.floor((visibleCount - 1) / PAGE_SIZE)), totalPages - 1);
  const visibleSeries = IS_TIZEN_TV
    ? filteredSeries.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
    : filteredSeries.slice(0, visibleCount);
  const asideMeta = latestSeries
    ? [
        latestSeries.year,
        latestSeries.seasonCount
          ? `${latestSeries.seasonCount} ${
              latestSeries.seasonCount === 1 ? 'temporada' : 'temporadas'
            }`
          : '',
        latestSeries.genres?.[0],
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  if (loading) {
    return (
      <div className="catalog-page">
        <div className="catalog-skeleton">
          <div className="skeleton catalog-skeleton-hero" />
          <div className="skeleton catalog-skeleton-toolbar" />
          <div className="catalog-skeleton-grid">
            {Array.from({ length: 12 }).map((_, index) => (
              <div className="skeleton catalog-skeleton-card" key={index} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (selectedSeries) {
    return (
      <SeriesDetail
        series={selectedSeries}
        episodes={seasonEpisodes}
        allEpisodesCount={episodes.length}
        seasons={seasons}
        selectedSeason={selectedSeason}
        episodesLoading={episodesLoading}
        progressByContent={progressByContent}
        onSeasonChange={setSelectedSeason}
        onClose={closeDetail}
      />
    );
  }

  if (series.length === 0) {
    return (
      <div className="catalog-page">
        <div className="catalog-empty catalog-empty--page">
          <div className="catalog-empty-icon">
            <SeriesIcon size={30} />
          </div>
          <h2>Tu catálogo de series está vacío</h2>
          <p>Sincroniza tu proveedor para empezar a maratonear temporadas completas.</p>
          <Link to="/providers" className="catalog-reset-btn">
            Ir a proveedores
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-page">
      <section className="catalog-hero" aria-labelledby="series-title">
        {heroArt && (
          <div className="catalog-hero-art" style={{ backgroundImage: `url("${heroArt}")` }} />
        )}

        <div className="catalog-hero-inner">
          <div className="catalog-hero-copy">
            <span className="catalog-eyebrow">
              <span className="catalog-eyebrow-dot" />
              Tu catálogo
            </span>
            <h1 className="catalog-title" id="series-title">
              Series
            </h1>
            <p className="catalog-subtitle">
              Historias para maratonear, temporada tras temporada. Explora episodios y retoma
              justo donde lo dejaste.
            </p>
            <div className="catalog-hero-stats">
              <span className="catalog-hero-stat">
                <strong>{series.length.toLocaleString('es-ES')}</strong> series
              </span>
              {genres.length > 0 && (
                <span className="catalog-hero-stat">
                  <strong>{genres.length}</strong> géneros
                </span>
              )}
              {newCount > 0 && (
                <span className="catalog-hero-stat catalog-hero-stat--accent">
                  <strong>{newCount}</strong> novedades
                </span>
              )}
            </div>
          </div>

          {latestSeries && (
            <aside className="catalog-hero-aside" aria-label="Última serie agregada">
              <p className="catalog-aside-label">
                <span className="catalog-eyebrow-dot" />
                Última incorporación
              </p>
              <Link
                to={seriesPath(latestSeries)}
                className="catalog-aside-card"
                aria-label={`Ver episodios de ${latestSeries.name}`}
              >
                <div className="catalog-aside-poster">
                  <PosterImage src={latestSeries.poster} alt="" loading="lazy" />
                </div>
                <div className="catalog-aside-info">
                  <strong>{latestSeries.name}</strong>
                  <span>{asideMeta}</span>
                </div>
                <span className="catalog-aside-play" aria-hidden="true">
                  <PlayIcon size={14} />
                </span>
              </Link>
            </aside>
          )}
        </div>
      </section>

      <div className="catalog-body">
        <div className="catalog-toolbar" role="search">
          <div className="catalog-toolbar-main">
            <div className="provider-type-pills" role="group" aria-label="Ordenar series">
              {(
                [
                  { value: 'added', label: 'Recientes' },
                  { value: 'name', label: 'A-Z' },
                  { value: 'year', label: 'Año' },
                  { value: 'rating', label: 'Mejor valoradas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`catalog-chip${sortBy === opt.value ? ' is-active' : ''}`}
                  aria-pressed={sortBy === opt.value}
                  onClick={() => setSortBy(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="catalog-view" role="group" aria-label="Modo de vista">
              <button
                type="button"
                className={`catalog-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
                aria-label="Cuadrícula"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
              >
                <GridIcon size={15} />
                <span>Cuadrícula</span>
              </button>
              <button
                type="button"
                className={`catalog-view-btn${viewMode === 'list' ? ' is-active' : ''}`}
                aria-label="Lista"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
              >
                <ListIcon size={15} />
                <span>Lista</span>
              </button>
            </div>
          </div>

          <div className="catalog-toolbar-filters">
            <span className="catalog-results" aria-live="polite">
              <strong>{filteredSeries.length.toLocaleString('es-ES')}</strong> resultados
            </span>
          </div>

          {genres.length > 0 && (
            <div className="catalog-chips" role="group" aria-label="Filtrar por género">
              <button
                type="button"
                className={`catalog-chip${selectedGenre === 'all' && quickFilter === 'none' ? ' is-active' : ''}`}
                aria-pressed={selectedGenre === 'all' && quickFilter === 'none'}
                onClick={() => {
                  setSelectedGenre('all');
                  setQuickFilter('none');
                }}
              >
                Todos
              </button>
              <button
                type="button"
                className={`catalog-chip${quickFilter === 'recent' ? ' is-active' : ''}`}
                aria-pressed={quickFilter === 'recent'}
                onClick={() => setQuickFilter((f) => (f === 'recent' ? 'none' : 'recent'))}
              >
                Estrenos {recentMinYear}+
              </button>
              <button
                type="button"
                className={`catalog-chip${quickFilter === 'top' ? ' is-active' : ''}`}
                aria-pressed={quickFilter === 'top'}
                onClick={() => setQuickFilter((f) => (f === 'top' ? 'none' : 'top'))}
              >
                ★ Mejor valoradas (8+)
              </button>
              {genres.map((genre) => (
                <button
                  type="button"
                  key={genre}
                  className={`catalog-chip${selectedGenre === genre ? ' is-active' : ''}`}
                  aria-pressed={selectedGenre === genre}
                  onClick={() => setSelectedGenre(genre)}
                >
                  {genre}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredSeries.length === 0 ? (
          <div className="catalog-empty">
            <div className="catalog-empty-icon">
              <SearchIcon size={28} />
            </div>
            <h2>No encontramos series con esos filtros</h2>
            <p>Prueba con otra búsqueda, cambia el género o vuelve a ver todo el catálogo.</p>
            <button type="button" className="catalog-reset-btn" onClick={resetFilters}>
              Limpiar filtros
            </button>
          </div>
        ) : (
          <>
            {viewMode === 'grid' ? (
              <div className="catalog-grid">
                {visibleSeries.map((item) => (
                  <MediaCard
                    key={item.id}
                    item={item}
                    to={seriesPath(item)}
                    mode="grid"
                    meta={buildGridMeta(item)}
                    actionLabel="Ver episodios"
                    isNew={isNewItem(item)}
                  />
                ))}
              </div>
            ) : (
              <div className="catalog-list">
                {visibleSeries.map((item) => (
                  <MediaCard
                    key={item.id}
                    item={item}
                    to={seriesPath(item)}
                    mode="list"
                    meta={buildListMeta(item)}
                    actionLabel="Ver episodios"
                    isNew={isNewItem(item)}
                  />
                ))}
              </div>
            )}

            {IS_TIZEN_TV ? (
              totalPages > 1 && (
                <div className="catalog-loadmore" style={{ flexDirection: 'row', gap: '1rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="catalog-loadmore-btn"
                    disabled={currentPage === 0}
                    onClick={() => {
                      setVisibleCount(Math.max(PAGE_SIZE, currentPage * PAGE_SIZE));
                      window.scrollTo(0, 0);
                    }}
                  >
                    ← Anterior
                  </button>
                  <span className="catalog-loadmore-hint">
                    Página {currentPage + 1} de {totalPages}
                  </span>
                  <button
                    type="button"
                    className="catalog-loadmore-btn"
                    disabled={currentPage >= totalPages - 1}
                    onClick={() => {
                      setVisibleCount((currentPage + 2) * PAGE_SIZE);
                      window.scrollTo(0, 0);
                    }}
                  >
                    Siguiente →
                  </button>
                </div>
              )
            ) : (
              visibleCount < filteredSeries.length && (
                <div className="catalog-loadmore">
                  <button
                    type="button"
                    className="catalog-loadmore-btn"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                  >
                    Cargar más series
                    <ChevronDownIcon size={16} />
                  </button>
                  <span className="catalog-loadmore-hint">
                    Quedan {(filteredSeries.length - visibleCount).toLocaleString('es-ES')} por
                    descubrir
                  </span>
                </div>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SeriesDetail({
  series,
  episodes,
  allEpisodesCount,
  seasons,
  selectedSeason,
  episodesLoading,
  progressByContent,
  onSeasonChange,
  onClose,
}: {
  series: UIContentItem;
  episodes: UIContentItem[];
  allEpisodesCount: number;
  seasons: number[];
  selectedSeason: number;
  episodesLoading: boolean;
  progressByContent: Record<string, PlaybackProgress>;
  onSeasonChange: (season: number) => void;
  onClose: () => void;
}) {
  const art = series.backdrop || series.poster;
  const firstEpisode = episodes[0];
  const totalSeasons = series.seasonCount || seasons.length;
  const totalEpisodes = series.episodeCount || allEpisodesCount;
  const hasRating = typeof series.rating === 'number' && series.rating > 0;
  const [isFav, setIsFav] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    let active = true;
    const profileId = getActiveProfileId();
    storage.favorites.getAll().then((list) => {
      if (!active) return;
      setIsFav(
        list.some((f: any) => f.contentId === series.id && (f.profileId || 'default') === profileId)
      );
    });
    return () => {
      active = false;
    };
  }, [series.id]);

  const toggleFavorite = async () => {
    const next = !isFav;
    setIsFav(next);
    const profileId = getActiveProfileId();
    try {
      if (next) {
        await storage.favorites.add({
          id: `fav_${profileId}_${series.id}`,
          contentId: series.id,
          providerId: series.providerId,
          contentType: 'series',
          addedAt: Date.now(),
          profileId,
        } as any);
      } else {
        await storage.favorites.remove(series.id, profileId);
      }
      scheduleCloudPush();
    } catch {
      setIsFav(!next);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.keyCode === 10009 || e.key === 'XF86Back') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="catalog-page series-detail">
      <section className="series-detail-hero" aria-labelledby="series-detail-title">
        {art && <div className="series-detail-art" style={{ backgroundImage: `url("${art}")` }} />}

        <button type="button" className="catalog-back series-detail-back" onClick={onClose}>
          <ArrowLeftIcon size={15} />
          Volver
        </button>

        <div className="series-detail-inner">
          <div className="series-detail-poster">
            <PosterImage src={series.poster} alt={series.name} loading="eager" />
          </div>

          <div className="series-detail-copy">
            <span className="catalog-eyebrow">Serie</span>
            <h1 className="series-detail-title" id="series-detail-title">
              {series.name}
            </h1>

            <div className="catalog-meta-row">
              {hasRating && (
                <span className="catalog-meta-chip catalog-meta-chip--rating">
                  <StarIcon size={12} filled />
                  {series.rating!.toFixed(1)}
                </span>
              )}
              {series.year && <span className="catalog-meta-chip">{series.year}</span>}
              {totalSeasons > 0 && (
                <span className="catalog-meta-chip">
                  {totalSeasons} {totalSeasons === 1 ? 'temporada' : 'temporadas'}
                </span>
              )}
              {totalEpisodes > 0 && (
                <span className="catalog-meta-chip">{totalEpisodes} episodios</span>
              )}
              {series.genres?.slice(0, 3).map((genre) => (
                <span className="catalog-meta-chip catalog-meta-chip--genre" key={genre}>
                  {genre}
                </span>
              ))}
            </div>

            <p className="series-detail-desc">
              {series.description || 'Sin descripción disponible por el momento.'}
            </p>

            <div className="series-detail-actions">
              {firstEpisode && (
                <Link
                  to={`/player/${firstEpisode.type}/${firstEpisode.id}`}
                  className="catalog-btn catalog-btn--primary"
                >
                  <PlayIcon size={16} />
                  Reproducir T{selectedSeason} E{firstEpisode.episodeNumber ?? 1}
                </Link>
              )}
              <button type="button" className="catalog-btn catalog-btn--ghost" onClick={toggleFavorite}>
                {isFav ? '♥ En mi lista' : '♡ Mi lista'}
              </button>
              <button type="button" className="catalog-btn catalog-btn--ghost" onClick={onClose}>
                <ArrowLeftIcon size={16} />
                Volver a series
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="series-detail-body">
        <div className="series-detail-body-head">
          <h2 className="series-detail-heading">Episodios</h2>
          <span className="series-detail-sub">
            {episodesLoading
              ? 'Cargando episodios...'
              : `${episodes.length} ${episodes.length === 1 ? 'episodio' : 'episodios'} · Temporada ${selectedSeason}`}
          </span>
        </div>

        {seasons.length > 0 && (
          <div className="series-seasons" role="group" aria-label="Temporadas">
            {seasons.map((season) => (
              <button
                type="button"
                key={season}
                className={`series-season${season === selectedSeason ? ' is-active' : ''}`}
                aria-pressed={season === selectedSeason}
                onClick={() => onSeasonChange(season)}
              >
                Temporada {season}
              </button>
            ))}
          </div>
        )}

        {episodesLoading ? (
          <div className="series-episodes">
            {Array.from({ length: 5 }).map((_, index) => (
              <div className="skeleton series-episode-skeleton" key={index} />
            ))}
          </div>
        ) : episodes.length === 0 ? (
          <p className="series-detail-empty">No hay episodios disponibles en esta temporada.</p>
        ) : (
          <div className="series-episodes">
            {episodes.map((episode, index) => (
              <EpisodeRow
                key={episode.id}
                episode={episode}
                number={index + 1}
                progress={progressByContent[episode.id]}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EpisodeRow({
  episode,
  number,
  progress,
}: {
  episode: UIContentItem;
  number: number;
  progress?: PlaybackProgress;
}) {
  const percentage =
    progress?.completed || (progress?.percentage ?? 0) >= 90
      ? 100
      : progress && progress.duration > 0
        ? Math.min(100, Math.max(0, (progress.position / progress.duration) * 100))
        : (progress?.percentage ?? 0);
  const isWatched = Boolean(progress?.completed) || percentage >= 90;
  const inProgress = percentage > 0 && !isWatched;
  const episodeNumber = episode.episodeNumber ?? number;
  const metaParts = [
    `T${getSeason(episode)} E${episodeNumber}`,
    formatAirDate(episode.airDate),
  ].filter(Boolean);

  return (
    <Link
      to={`/player/${episode.type}/${episode.id}`}
      className="series-episode"
      aria-label={`Reproducir ${episode.name}`}
    >
      <span className="series-episode-num" aria-hidden="true">
        {isWatched ? <CheckIcon size={17} /> : String(episodeNumber).padStart(2, '0')}
      </span>

      <div className="series-episode-main">
        <div className="series-episode-head">
          <h3 className="series-episode-title">{episode.name}</h3>
          <span className="series-episode-duration">
            {isWatched ? 'Visto' : inProgress ? `${Math.round(percentage)}%` : episodeDuration(episode.duration)}
          </span>
        </div>

        <p className="series-episode-meta">{metaParts.join(' · ')}</p>

        {inProgress && (
          <>
            <span className="series-episode-status">Continuar viendo</span>
            <div className="series-episode-progress" aria-hidden="true">
              <span style={{ width: `${percentage}%` }} />
            </div>
          </>
        )}
      </div>

      <span className="series-episode-play" aria-hidden="true">
        <PlayIcon size={15} />
      </span>
    </Link>
  );
}

export default SeriesPage;
