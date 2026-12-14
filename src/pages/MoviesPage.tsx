import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { UIContentItem } from '../models';
import { PosterImage } from '../components/ui/Image';

export function MoviesPage() {
  const [movies, setMovies] = useState<UIContentItem[]>([]);
  const [filteredMovies, setFilteredMovies] = useState<UIContentItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'year' | 'rating'>('name');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [visibleCount, setVisibleCount] = useState(120);

  useEffect(() => {
    loadMovies();
  }, []);

  const loadMovies = async () => {
    try {
      const [contentData, catsData] = await Promise.all([
        storage.content.getAll({ type: ['movie'], pageSize: 30000 }),
        storage.categories.getAll(undefined, 'movie')
      ]);
      
      setMovies(contentData.items);
      
      // Extract unique categories and genres
      const allCats = new Set<string>();
      const allGenres = new Set<string>();
      contentData.items.forEach(item => {
        item.categories?.forEach(c => allCats.add(c));
        item.genres?.forEach(g => allGenres.add(g));
      });
      setCategories(Array.from(allCats).sort());
      setGenres(Array.from(allGenres).sort());
    } catch (err) {
      console.error('Error loading movies:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let result = [...movies];

    if (selectedCategory !== 'all') {
      result = result.filter(m => m.categories?.includes(selectedCategory));
    }
    if (selectedGenre !== 'all') {
      result = result.filter(m => m.genres?.includes(selectedGenre));
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(m => 
        m.name.toLowerCase().includes(q) || 
        m.description?.toLowerCase().includes(q)
      );
    }

    result.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'year') return (b.year || 0) - (a.year || 0);
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      return 0;
    });

    setFilteredMovies(result);
    setVisibleCount(120);
  }, [movies, selectedCategory, selectedGenre, searchQuery, sortBy]);

  if (loading) {
    return <div style={styles.loading}>Cargando películas...</div>;
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>Películas</h1>
        <div style={styles.filters}>
          <select style={styles.select} value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)}>
            <option value="all">Todas las categorías</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select style={styles.select} value={selectedGenre} onChange={e => setSelectedGenre(e.target.value)}>
            <option value="all">Todos los géneros</option>
            {genres.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <select style={styles.select} value={sortBy} onChange={e => setSortBy(e.target.value as any)}>
            <option value="name">Nombre</option>
            <option value="year">Año (nuevo primero)</option>
            <option value="rating">Mejor valoradas</option>
          </select>
          <input
            type="search"
            style={styles.searchInput}
            placeholder="Buscar películas..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          <div style={styles.viewToggle}>
            <button 
              style={{ ...styles.viewBtn, ...(viewMode === 'grid' ? styles.viewBtnActive : {}) }}
              onClick={() => setViewMode('grid')}
            >Cuadrícula</button>
            <button 
              style={{ ...styles.viewBtn, ...(viewMode === 'list' ? styles.viewBtnActive : {}) }}
              onClick={() => setViewMode('list')}
            >Lista</button>
          </div>
        </div>
      </header>

      {filteredMovies.length === 0 ? (
        <div style={styles.emptyState}>
          <h2>No se encontraron películas</h2>
          <p>Intenta cambiar los filtros o la búsqueda</p>
        </div>
      ) : (
        <>
          <div style={viewMode === 'grid' ? styles.grid : styles.list} role="list">
            {filteredMovies.slice(0, visibleCount).map(movie => (
              <MovieCard key={movie.id} movie={movie} mode={viewMode} />
            ))}
          </div>
          {visibleCount < filteredMovies.length && (
            <div style={styles.loadMoreWrapper}>
              <button
                style={styles.loadMoreButton}
                onClick={() => setVisibleCount(c => c + 120)}
              >
                Cargar más ({filteredMovies.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MovieCard({ movie, mode }: { movie: UIContentItem; mode: 'grid' | 'list' }) {
  const playerPath = `/player/${movie.type}/${movie.id}`;
  
  if (mode === 'list') {
    return (
      <Link to={playerPath} style={styles.cardLink}>
        <article style={styles.listItem} role="listitem">
          <div style={styles.listPosterWrapper}>
            <PosterImage
              src={movie.poster}
              alt={movie.name}
              style={styles.listPoster}
              placeholder="MOVIE"
            />
          </div>
          <div style={styles.listInfo}>
            <h3 style={styles.listTitle}>{movie.name}</h3>
            <p style={styles.listMeta}>
              {movie.year && `${movie.year} · `}
              {movie.genres?.slice(0, 3).join(', ') || 'Sin género'}
            </p>
            {movie.description && <p style={styles.listDescription}>{movie.description}</p>}
            <div style={styles.listRating}>
              {movie.rating && <span>★ {movie.rating}/10</span>}
              {movie.duration && <span>{Math.floor(movie.duration / 60)}h {movie.duration % 60}m</span>}
            </div>
          </div>
        </article>
      </Link>
    );
  }

  return (
    <Link to={playerPath} style={styles.cardLink}>
      <article style={styles.gridCard} role="listitem">
        <div style={styles.gridPosterWrapper}>
          <PosterImage
            src={movie.poster}
            alt={movie.name}
            style={styles.gridPoster}
            loading="lazy"
            placeholder="MOVIE"
          />
          
          {movie.rating && (
            <span style={styles.ratingBadge}>★ {movie.rating}</span>
          )}
        </div>
        <div style={styles.gridInfo}>
          <h3 style={styles.gridTitle}>{movie.name}</h3>
          <p style={styles.gridMeta}>
            {movie.year && `${movie.year} · `}
            {movie.genres?.[0] || ''}
          </p>
        </div>
      </article>
    </Link>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: '1.5rem',
    maxWidth: '1400px',
    margin: '0 auto',
    background: '#000',
    color: '#fff',
    minHeight: '100vh'
  },
  loading: {
    padding: '3rem',
    textAlign: 'center',
    color: '#b3b3b3'
  },
  header: {
    marginBottom: '1.5rem'
  },
  title: {
    fontSize: '1.75rem',
    fontWeight: '700',
    margin: '0 0 1rem'
  },
  filters: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.75rem',
    alignItems: 'center'
  },
  select: {
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '6px',
    padding: '0.5rem 1rem',
    color: '#fff',
    fontSize: '0.9rem',
    minWidth: '160px'
  },
  searchInput: {
    flex: 1,
    minWidth: '200px',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '6px',
    padding: '0.5rem 1rem',
    color: '#fff',
    fontSize: '0.9rem'
  },
  viewToggle: {
    display: 'flex',
    background: '#1e1e1e',
    borderRadius: '6px',
    padding: '0.25rem'
  },
  viewBtn: {
    padding: '0.5rem 1rem',
    background: 'transparent',
    border: 'none',
    color: '#b3b3b3',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '0.85rem'
  },
  viewBtnActive: {
    background: '#e50914',
    color: '#fff'
  },
  emptyState: {
    textAlign: 'center',
    padding: '4rem',
    color: '#b3b3b3'
  },
  loadMoreWrapper: {
    display: 'flex',
    justifyContent: 'center',
    padding: '2rem 0'
  },
  loadMoreButton: {
    padding: '0.75rem 1.75rem',
    background: '#1f1f1f',
    color: '#fff',
    border: '1px solid #333',
    borderRadius: '6px',
    fontSize: '0.95rem',
    cursor: 'pointer'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
    gap: '1.25rem'
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem'
  },
  gridCard: {
    background: '#141414',
    borderRadius: '8px',
    overflow: 'hidden',
    border: '1px solid #2a2a2a',
    transition: 'transform 0.2s, border-color 0.2s',
    cursor: 'pointer'
  },
  gridPosterWrapper: {
    position: 'relative',
    aspectRatio: '2/3',
    background: '#1e1e1e',
    overflow: 'hidden'
  },
  gridPoster: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transition: 'transform 0.3s'
  },
  gridPosterPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '3rem'
  },
  ratingBadge: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    background: 'rgba(0,0,0,0.8)',
    color: '#ffd700',
    padding: '0.25rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: '600'
  },
  gridInfo: {
    padding: '0.75rem'
  },
  gridTitle: {
    fontSize: '0.875rem',
    fontWeight: '500',
    margin: '0 0 0.25rem',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  gridMeta: {
    fontSize: '0.75rem',
    color: '#b3b3b3',
    margin: 0,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  listItem: {
    display: 'flex',
    gap: '1rem',
    background: '#141414',
    borderRadius: '8px',
    overflow: 'hidden',
    border: '1px solid #2a2a2a',
    padding: '0.75rem',
    cursor: 'pointer',
    transition: 'border-color 0.2s'
  },
  listPosterWrapper: {
    flexShrink: 0,
    width: '120px',
    aspectRatio: '2/3',
    borderRadius: '6px',
    overflow: 'hidden',
    background: '#1e1e1e'
  },
  listPoster: {
    width: '100%',
    height: '100%',
    objectFit: 'cover'
  },
  listPosterPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '2.5rem'
  },
  listInfo: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    minWidth: 0,
    padding: '0.5rem 0'
  },
  listTitle: {
    fontSize: '1.1rem',
    fontWeight: '600',
    margin: '0 0 0.5rem'
  },
  listMeta: {
    fontSize: '0.9rem',
    color: '#b3b3b3',
    margin: '0 0 0.5rem'
  },
  listDescription: {
    fontSize: '0.875rem',
    color: '#e5e5e5',
    margin: '0 0 0.5rem',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden'
  },
  listRating: {
    display: 'flex',
    gap: '1rem',
    fontSize: '0.875rem',
    color: '#b3b3b3'
  },
  cardLink: {
    textDecoration: 'none',
    color: 'inherit',
    flexShrink: 0
  }
};

export default MoviesPage;