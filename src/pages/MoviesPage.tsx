import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { filterParentalItems } from '../services/parental';
import { UIContentItem } from '../models';
import { MediaCard } from '../components/catalog/MediaCard';
import { PosterImage } from '../components/ui/Image';
import {
  ChevronDownIcon,
  CloseIcon,
  ClockIcon,
  FilterIcon,
  GridIcon,
  ListIcon,
  MovieIcon,
  PlayIcon,
  SearchIcon,
} from '../components/ui/Icons';
import '../styles/catalog.css';

type SortOption = 'added' | 'name' | 'year' | 'rating';

const NEW_BADGE_WINDOW = 1000 * 60 * 60 * 24 * 21;
const PAGE_SIZE = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv') ? 36 : 120;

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

  const categories = useMemo(() => {
    const all = new Set<string>();
    movies.forEach((movie) => movie.categories?.forEach((category) => all.add(category)));
    return Array.from(all).sort((a, b) => a.localeCompare(b));
  }, [movies]);

  const genres = useMemo(() => {
    const all = new Set<string>();
    movies.forEach((movie) => movie.genres?.forEach((genre) => all.add(genre)));
    return Array.from(all).sort((a, b) => a.localeCompare(b));
  }, [movies]);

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
      result = result.filter((movie) => (movie.year || 0) >= 2025);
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

    result.sort((a, b) => {
      if (sortBy === 'added') {
        return (b.createdAt || 0) - (a.createdAt || 0) || a.name.localeCompare(b.name);
      }
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'year') return (b.year || 0) - (a.year || 0) || a.name.localeCompare(b.name);
      return (b.rating || 0) - (a.rating || 0) || a.name.localeCompare(b.name);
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
  const visibleMovies = filteredMovies.slice(0, visibleCount);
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
              {categories.length > 0 && (
                <span className="catalog-hero-stat">
                  <strong>{categories.length}</strong> categorías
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
            <label className="catalog-search">
              <SearchIcon size={17} className="catalog-search-icon" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Buscar películas, actores, géneros..."
                aria-label="Buscar películas"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="catalog-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </label>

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
            {categories.length > 0 && (
              <label className="catalog-select">
                <FilterIcon size={14} className="catalog-select-icon" />
                <select
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                  aria-label="Filtrar por categoría"
                >
                  <option value="all">Todas las categorías</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon size={14} className="catalog-select-chevron" />
              </label>
            )}

            <label className="catalog-select">
              <ClockIcon size={14} className="catalog-select-icon" />
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as SortOption)}
                aria-label="Ordenar películas"
              >
                <option value="added">Recién agregadas</option>
                <option value="name">Nombre (A-Z)</option>
                <option value="year">Año (nuevo primero)</option>
                <option value="rating">Mejor valoradas</option>
              </select>
              <ChevronDownIcon size={14} className="catalog-select-chevron" />
            </label>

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
                Estrenos 2025+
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

            {visibleCount < filteredMovies.length && (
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
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default MoviesPage;
