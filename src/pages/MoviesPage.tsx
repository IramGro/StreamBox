import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { storage } from '../services/storage';
import { filterParentalItems } from '../services/parental';
import { fetchTmdbMetadata, TmdbMetadata } from '../services/tmdb';
import { scheduleCloudPush } from '../services/syncCloud';
import { getActiveProfileId } from '../services/profiles';
import { UIContentItem } from '../models';
import { MediaCard } from '../components/catalog/MediaCard';
import { PosterImage } from '../components/ui/Image';
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  CloseIcon,
  ClockIcon,
  FilterIcon,
  GridIcon,
  ListIcon,
  MovieIcon,
  PlayIcon,
  SearchIcon,
  StarIcon,
} from '../components/ui/Icons';
import '../styles/catalog.css';

type SortOption = 'added' | 'name' | 'year' | 'rating';

const NEW_BADGE_WINDOW = 1000 * 60 * 60 * 24 * 21;
const IS_TIZEN_TV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
const PAGE_SIZE = IS_TIZEN_TV ? 24 : 120;

function hasArtwork(item: UIContentItem): boolean {
  return Boolean(item.poster || item.backdrop);
}

function isNewItem(item: UIContentItem): boolean {
  if (!item.createdAt) return false;
  return Date.now() - item.createdAt < NEW_BADGE_WINDOW;
}

function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function buildMeta(movie: UIContentItem): string {
  return [
    movie.year ? String(movie.year) : '',
    movie.genres?.slice(0, 2).join(', ') || '',
    formatDuration(movie.duration),
  ]
    .filter(Boolean)
    .join(' · ');
}

function moviePath(movie: UIContentItem): string {
  return `/movies?open=${encodeURIComponent(movie.id)}`;
}

function moviePlayPath(movie: UIContentItem): string {
  return `/player/movie/${movie.id}`;
}

export function MoviesPage() {
  const [movies, setMovies] = useState<UIContentItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [quickFilter, setQuickFilter] = useState<'none' | 'recent' | 'top'>('none');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('added');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedMovie, setSelectedMovie] = useState<UIContentItem | null>(null);

  useEffect(() => {
    const openId = searchParams.get('open');
    if (!openId) {
      if (selectedMovie) setSelectedMovie(null);
      return;
    }
    const found = movies.find((m) => m.id === openId) || null;
    setSelectedMovie(found);
  }, [searchParams, movies]);

  const closeDetail = () => {
    setSelectedMovie(null);
    if (searchParams.has('open')) {
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    let cancelled = false;

    const loadMovies = async () => {
      try {
        const contentData = await storage.content.getAll({ type: ['movie'], pageSize: 30000 });
        if (!cancelled) setMovies(filterParentalItems(contentData.items as UIContentItem[]));
      } catch (err) {
        console.error('Error loading movies:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadMovies();

    return () => {
      cancelled = true;
    };
  }, []);

  const categoriesCount = useMemo(() => {
    const all = new Set<string>();
    movies.forEach((movie) => movie.categories?.forEach((category) => all.add(category)));
    return all.size;
  }, [movies]);

  const genres = useMemo(() => {
    const all = new Set<string>();
    movies.forEach((movie) => movie.genres?.forEach((genre) => all.add(genre)));
    return Array.from(all).sort();
  }, [movies]);

  const recentMinYear = new Date().getFullYear() - 1;

  const newCount = useMemo(() => movies.filter(isNewItem).length, [movies]);

  const latestMovie = useMemo(() => {
    return movies.reduce<UIContentItem | null>((best, movie) => {
      if (!hasArtwork(movie)) return best;
      if (!best || (movie.createdAt || 0) > (best.createdAt || 0)) return movie;
      return best;
    }, null);
  }, [movies]);

  const filteredMovies = useMemo(() => {
    let result = [...movies];

    if (selectedCategory !== 'all') {
      result = result.filter((movie) => movie.categories?.includes(selectedCategory));
    }
    if (selectedGenre !== 'all') {
      result = result.filter((movie) => movie.genres?.includes(selectedGenre));
    }
    if (quickFilter === 'recent') {
      result = result.filter((movie) => (movie.year || 0) >= recentMinYear);
    } else if (quickFilter === 'top') {
      result = result.filter((movie) => (movie.rating || 0) >= 8);
    }
    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      result = result.filter(
        (movie) =>
          movie.name.toLowerCase().includes(query) ||
          movie.description?.toLowerCase().includes(query)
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
  }, [movies, selectedCategory, selectedGenre, quickFilter, searchQuery, sortBy]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedCategory, selectedGenre, quickFilter, searchQuery, sortBy]);

  const resetFilters = () => {
    setSelectedCategory('all');
    setSelectedGenre('all');
    setQuickFilter('none');
    setSearchQuery('');
    setSortBy('added');
  };

  const heroArt = latestMovie?.backdrop || latestMovie?.poster;
  const totalPages = Math.max(1, Math.ceil(filteredMovies.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(0, Math.floor((visibleCount - 1) / PAGE_SIZE)), totalPages - 1);
  const visibleMovies = IS_TIZEN_TV
    ? filteredMovies.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
    : filteredMovies.slice(0, visibleCount);
  const asideMeta = latestMovie
    ? [latestMovie.year, formatDuration(latestMovie.duration), latestMovie.genres?.[0]]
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

  if (selectedMovie) {
    return <MovieDetail movie={selectedMovie} onClose={closeDetail} />;
  }

  if (movies.length === 0) {
    return (
      <div className="catalog-page">
        <div className="catalog-empty catalog-empty--page">
          <div className="catalog-empty-icon">
            <MovieIcon size={30} />
          </div>
          <h2>Tu catálogo de películas está vacío</h2>
          <p>Sincroniza tu proveedor para llenar esta sección con estrenos y clásicos.</p>
          <Link to="/providers" className="catalog-reset-btn">
            Ir a proveedores
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-page">
      <section className="catalog-hero" aria-labelledby="movies-title">
        {heroArt && (
          <div className="catalog-hero-art" style={{ backgroundImage: `url("${heroArt}")` }} />
        )}

        <div className="catalog-hero-inner">
          <div className="catalog-hero-copy">
            <span className="catalog-eyebrow">
              <span className="catalog-eyebrow-dot" />
              Tu catálogo
            </span>
            <h1 className="catalog-title" id="movies-title">
              Películas
            </h1>
            <p className="catalog-subtitle">
              Estrenos, clásicos y todo el cine que llegó a tu biblioteca. Encuentra tu próxima
              película en segundos.
            </p>
            <div className="catalog-hero-stats">
              <span className="catalog-hero-stat">
                <strong>{movies.length.toLocaleString('es-ES')}</strong> títulos
              </span>
              {categoriesCount > 0 && (
                <span className="catalog-hero-stat">
                  <strong>{categoriesCount}</strong> categorías
                </span>
              )}
              {newCount > 0 && (
                <span className="catalog-hero-stat catalog-hero-stat--accent">
                  <strong>{newCount}</strong> novedades
                </span>
              )}
            </div>
          </div>

          {latestMovie && (
            <aside className="catalog-hero-aside" aria-label="Última película agregada">
              <p className="catalog-aside-label">
                <span className="catalog-eyebrow-dot" />
                Última incorporación
              </p>
              <Link
                to={moviePath(latestMovie)}
                className="catalog-aside-card"
                aria-label={`Reproducir ${latestMovie.name}`}
              >
                <div className="catalog-aside-poster">
                  <PosterImage src={latestMovie.poster} alt="" loading="lazy" />
                </div>
                <div className="catalog-aside-info">
                  <strong>{latestMovie.name}</strong>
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
            <div className="provider-type-pills" role="group" aria-label="Ordenar películas">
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
              <strong>{filteredMovies.length.toLocaleString('es-ES')}</strong> resultados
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

        {filteredMovies.length === 0 ? (
          <div className="catalog-empty">
            <div className="catalog-empty-icon">
              <SearchIcon size={28} />
            </div>
            <h2>No encontramos películas con esos filtros</h2>
            <p>Prueba con otra búsqueda, cambia el género o vuelve a ver todo el catálogo.</p>
            <button type="button" className="catalog-reset-btn" onClick={resetFilters}>
              Limpiar filtros
            </button>
          </div>
        ) : (
          <>
            {viewMode === 'grid' ? (
              <div className="catalog-grid">
                {visibleMovies.map((movie) => (
                  <MediaCard
                    key={movie.id}
                    item={movie}
                    to={moviePath(movie)}
                    mode="grid"
                    meta={buildMeta(movie)}
                    actionLabel="Reproducir"
                    isNew={isNewItem(movie)}
                  />
                ))}
              </div>
            ) : (
              <div className="catalog-list">
                {visibleMovies.map((movie) => (
                  <MediaCard
                    key={movie.id}
                    item={movie}
                    to={moviePath(movie)}
                    mode="list"
                    meta={buildMeta(movie)}
                    actionLabel="Reproducir"
                    isNew={isNewItem(movie)}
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
              visibleCount < filteredMovies.length && (
                <div className="catalog-loadmore">
                  <button
                    type="button"
                    className="catalog-loadmore-btn"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                  >
                    Cargar más películas
                    <ChevronDownIcon size={16} />
                  </button>
                  <span className="catalog-loadmore-hint">
                    Quedan {(filteredMovies.length - visibleCount).toLocaleString('es-ES')} por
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

function MovieDetail({ movie, onClose }: { movie: UIContentItem; onClose: () => void }) {
  const [tmdb, setTmdb] = useState<TmdbMetadata | null>(null);
  const [isFav, setIsFav] = useState(false);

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

  useEffect(() => {
    let active = true;
    window.scrollTo({ top: 0, behavior: 'auto' });

    const profileId = getActiveProfileId();
    storage.favorites.getAll().then((list) => {
      if (!active) return;
      const match = list.some(
        (f: any) => f.contentId === movie.id && ((f.profileId || 'default') === profileId)
      );
      setIsFav(match);
    });

    fetchTmdbMetadata(movie.name, 'movie', movie.year).then((meta) => {
      if (active && meta) setTmdb(meta);
    });

    return () => {
      active = false;
    };
  }, [movie.id, movie.name, movie.year]);

  const toggleFavorite = async () => {
    const profileId = getActiveProfileId();
    const next = !isFav;
    setIsFav(next);
    try {
      if (next) {
        await storage.favorites.add({
          id: `fav_${profileId}_${movie.id}`,
          contentId: movie.id,
          providerId: movie.providerId,
          contentType: 'movie',
          addedAt: Date.now(),
          profileId,
        } as any);
      } else {
        await storage.favorites.remove(movie.id, profileId);
      }
      scheduleCloudPush();
    } catch {
      setIsFav(!next);
    }
  };

  const art = tmdb?.backdrop || movie.backdrop || tmdb?.poster || movie.poster;
  const poster = tmdb?.poster || movie.poster;
  const rating = tmdb?.rating || movie.rating;
  const description = tmdb?.overview || movie.description || 'Sin sinopsis disponible por el momento.';
  const hasRating = typeof rating === 'number' && rating > 0;

  return (
    <div className="catalog-page series-detail">
      <section className="series-detail-hero" aria-labelledby="movie-detail-title">
        {art && <div className="series-detail-art" style={{ backgroundImage: `url("${art}")` }} />}

        <button type="button" className="catalog-back series-detail-back" onClick={onClose}>
          <ArrowLeftIcon size={15} />
          Volver
        </button>

        <div className="series-detail-inner">
          <div className="series-detail-poster">
            <PosterImage src={poster} alt={movie.name} loading="eager" />
          </div>

          <div className="series-detail-copy">
            <span className="catalog-eyebrow">Película</span>
            <h1 className="series-detail-title" id="movie-detail-title">
              {movie.name}
            </h1>

            <div className="catalog-meta-row">
              {hasRating && (
                <span className="catalog-meta-chip catalog-meta-chip--rating">
                  <StarIcon size={12} filled />
                  {rating!.toFixed(1)}
                </span>
              )}
              {movie.year && <span className="catalog-meta-chip">{movie.year}</span>}
              {movie.duration && (
                <span className="catalog-meta-chip">{formatDuration(movie.duration)}</span>
              )}
              {movie.genres?.slice(0, 3).map((genre) => (
                <span className="catalog-meta-chip catalog-meta-chip--genre" key={genre}>
                  {genre}
                </span>
              ))}
            </div>

            <p className="series-detail-desc">{description}</p>

            <div className="series-detail-actions">
              <Link to={moviePlayPath(movie)} className="catalog-btn catalog-btn--primary">
                <PlayIcon size={16} />
                Reproducir
              </Link>
              <button type="button" className="catalog-btn catalog-btn--ghost" onClick={toggleFavorite}>
                {isFav ? '♥ En mi lista' : '♡ Mi lista'}
              </button>
              <button type="button" className="catalog-btn catalog-btn--ghost" onClick={onClose}>
                <ArrowLeftIcon size={16} />
                Volver
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default MoviesPage;
