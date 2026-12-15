import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { storage } from '../services/storage';
import { createXtreamSync } from '../services/xtream/sync';
import { UIContentItem } from '../models';
import { PosterImage } from '../components/ui/Image';

export function SeriesPage() {
  const [series, setSeries] = useState<UIContentItem[]>([]);
  const [filteredSeries, setFilteredSeries] = useState<UIContentItem[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'year' | 'rating'>('name');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedSeries, setSelectedSeries] = useState<UIContentItem | null>(null);
  const [episodes, setEpisodes] = useState<UIContentItem[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [visibleCount, setVisibleCount] = useState(120);
  const [searchParams, setSearchParams] = useSearchParams();
  const [autoOpened, setAutoOpened] = useState(false);

  useEffect(() => {
    loadSeries();
  }, []);

  const loadSeries = async () => {
    try {
      const contentData = await storage.content.getAll({ type: ['series'], pageSize: 5000 });
      setSeries(contentData.items);
      
      const allGenres = new Set<string>();
      contentData.items.forEach(item => item.genres?.forEach(g => allGenres.add(g)));
      setGenres(Array.from(allGenres).sort());
    } catch (err) {
      console.error('Error loading series:', err);
    } finally {
      setLoading(false);
    }
  };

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

      const seriesEpisodes = contentData.items;
      setEpisodes(seriesEpisodes);

      const seasons = [...new Set(seriesEpisodes.map(e => (e as any).seasonNumber ?? (e as any).season ?? 1))].sort((a,b) => a-b);
      setSelectedSeason(seasons[0] || 1);
    } catch (err) {
      console.error('Error loading episodes:', err);
    } finally {
      setEpisodesLoading(false);
    }
  };

  // Deep link from Home: /series?open=<series id> opens the series detail.
  useEffect(() => {
    const openId = searchParams.get('open');
    if (!openId || autoOpened || series.length === 0) return;

    setAutoOpened(true);
    const match = series.find(s => s.id === openId);
    if (match) {
      setSelectedSeries(match);
      loadEpisodes(match.id, match.providerId);
    }
  }, [searchParams, series, autoOpened]);

  useEffect(() => {
    let result = [...series];

    if (selectedGenre !== 'all') {
      result = result.filter(s => s.genres?.includes(selectedGenre));
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(s => 
        s.name.toLowerCase().includes(q) || 
        s.description?.toLowerCase().includes(q)
      );
    }

    result.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'year') return (b.year || 0) - (a.year || 0);
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      return 0;
    });

    setFilteredSeries(result);
    setVisibleCount(120);
  }, [series, selectedGenre, searchQuery, sortBy]);

  const handleSeriesClick = (s: UIContentItem) => {
    setSelectedSeries(s);
    loadEpisodes(s.id, s.providerId);
  };

  const closeDetail = () => {
    setSelectedSeries(null);
    setEpisodes([]);
    if (searchParams.has('open')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('open');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const seasonEpisodes = episodes.filter(e => ((e as any).seasonNumber ?? (e as any).season ?? 1) === selectedSeason);
  const seasons = [...new Set(episodes.map(e => (e as any).seasonNumber ?? (e as any).season ?? 1))].sort((a,b) => a-b);

  if (loading) {
    return <div style={styles.loading}>Cargando series...</div>;
  }

  return (
    <div style={styles.container}>
      {selectedSeries ? (
        <SeriesDetail 
          series={selectedSeries}
          episodes={seasonEpisodes}
          seasons={seasons}
          selectedSeason={selectedSeason}
          episodesLoading={episodesLoading}
          onSeasonChange={setSelectedSeason}
          onClose={closeDetail}
        />
      ) : (
        <>
          <header style={styles.header}>
            <h1 style={styles.title}>Series</h1>
            <div style={styles.filters}>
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
                placeholder="Buscar series..."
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

          {filteredSeries.length === 0 ? (
            <div style={styles.emptyState}>
              <h2>No se encontraron series</h2>
              <p>Intenta cambiar los filtros o la búsqueda</p>
            </div>
          ) : (
            <>
              <div style={viewMode === 'grid' ? styles.grid : styles.list} role="list">
                {filteredSeries.slice(0, visibleCount).map(s => (
                  <SeriesCard key={s.id} series={s} mode={viewMode} onClick={handleSeriesClick} />
                ))}
              </div>
              {visibleCount < filteredSeries.length && (
                <div style={styles.loadMoreWrapper}>
                  <button
                    style={styles.loadMoreButton}
                    onClick={() => setVisibleCount(c => c + 120)}
                  >
                    Cargar más ({filteredSeries.length - visibleCount} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function SeriesCard({ series, mode, onClick }: { series: UIContentItem; mode: 'grid' | 'list'; onClick: (s: UIContentItem) => void }) {
  if (mode === 'list') {
    return (
      <div
        style={{ ...styles.cardLink, cursor: 'pointer' }}
        role="button"
        tabIndex={0}
        onClick={() => onClick(series)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(series); }}
      >
        <article style={styles.listItem} role="listitem">
          <div style={styles.listPosterWrapper}>
            <PosterImage
              src={series.poster}
              alt={series.name}
              style={styles.listPoster}
              placeholder="SERIE"
            />
          </div>
          <div style={styles.listInfo}>
            <h3 style={styles.listTitle}>{series.name}</h3>
            <p style={styles.listMeta}>
              {series.year && `${series.year} · `}
              {series.genres?.slice(0, 3).join(', ') || 'Sin género'}
              {series.seasonCount && ` · ${series.seasonCount} temporadas`}
              {series.episodeCount && ` · ${series.episodeCount} episodios`}
            </p>
            {series.description && <p style={styles.listDescription}>{series.description}</p>}
            <div style={styles.listRating}>
              {series.rating && <span>★ {series.rating}/10</span>}
            </div>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div
      style={{ ...styles.cardLink, cursor: 'pointer' }}
      role="button"
      tabIndex={0}
      onClick={() => onClick(series)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(series); }}
    >
      <article style={styles.gridCard} role="listitem">
        <div style={styles.gridPosterWrapper}>
          <PosterImage
            src={series.poster}
            alt={series.name}
            style={styles.gridPoster}
            loading="lazy"
            placeholder="SERIE"
          />
          
          {series.rating && (
            <span style={styles.ratingBadge}>★ {series.rating}</span>
          )}
        </div>
        <div style={styles.gridInfo}>
          <h3 style={styles.gridTitle}>{series.name}</h3>
          <p style={styles.gridMeta}>
            {series.year && `${series.year} · `}
            {series.seasonCount ? `${series.seasonCount} temp.` : ''}
            {series.episodeCount ? ` · ${series.episodeCount} eps` : ''}
          </p>
        </div>
      </article>
    </div>
  );
}

function SeriesDetail({ 
  series, 
  episodes, 
  seasons, 
  selectedSeason, 
  episodesLoading,
  onSeasonChange, 
  onClose 
}: {
  series: UIContentItem;
  episodes: UIContentItem[];
  seasons: number[];
  selectedSeason: number;
  episodesLoading: boolean;
  onSeasonChange: (s: number) => void;
  onClose: () => void;
}) {
  return (
    <div style={styles.detailContainer}>
      <header style={styles.detailHeader}>
        <button style={styles.backBtn} onClick={onClose}>← Volver</button>
        <div style={styles.detailPosterWrapper}>
          <PosterImage
            src={series.poster}
            alt={series.name}
            style={styles.detailPoster}
            placeholder="SERIE"
          />
        </div>
        <div style={styles.detailInfo}>
          <h1 style={styles.detailTitle}>{series.name}</h1>
          <p style={styles.detailMeta}>
            {series.year && `${series.year} · `}
            {series.genres?.join(', ') || 'Sin género'}
            {series.seasonCount && ` · ${series.seasonCount} temporadas`}
            {series.episodeCount && ` · ${series.episodeCount} episodios`}
          </p>
          {series.description && <p style={styles.detailDescription}>{series.description}</p>}
          <div style={styles.detailRating}>
            {series.rating && <span>★ {series.rating}/10</span>}
          </div>
        </div>
      </header>

      <div style={styles.seasonsBar}>
        {seasons.map(s => (
          <button
            key={s}
            style={{ 
              ...styles.seasonBtn, 
              ...(selectedSeason === s ? styles.seasonBtnActive : {}) 
            }}
            onClick={() => onSeasonChange(s)}
          >
            Temporada {s}
          </button>
        ))}
      </div>

      <div style={styles.episodesList}>
        {episodesLoading ? (
          <p style={styles.noEpisodes}>Cargando episodios...</p>
        ) : episodes.length === 0 ? (
          <p style={styles.noEpisodes}>No hay episodios en esta temporada</p>
        ) : (
          episodes.map((ep, idx) => (
            <EpisodeRow key={ep.id} episode={ep} number={idx + 1} />
          ))
        )}
      </div>
    </div>
  );
}

function EpisodeRow({ episode, number }: { episode: UIContentItem; number: number }) {
  const progress = (episode as any).progress || 0;
  const isWatched = progress >= 95;
  const inProgress = progress > 0 && progress < 95;
  const playerPath = `/player/${episode.type}/${episode.id}`;

  return (
    <Link to={playerPath} style={styles.episodeLink}>
      <article style={styles.episodeRow}>
        <div style={styles.episodeNumber}>
          {isWatched ? '✓' : inProgress ? `${Math.round(progress)}%` : number}
        </div>
        <div style={styles.episodeInfo}>
          <h4 style={styles.episodeTitle}>{episode.name}</h4>
          <p style={styles.episodeMeta}>
            {episode.duration && `${Math.floor(episode.duration / 60)} min · `}
            {episode.airDate && new Date(episode.airDate).toLocaleDateString('es-ES') }
          </p>
        </div>
        {inProgress && (
          <div style={styles.episodeProgress}>
            <div style={{ ...styles.progressFill, width: `${progress}%` }} />
          </div>
        )}
        <span style={styles.playEpisodeBtn}>
          {inProgress ? 'Continuar' : 'Play'}
        </span>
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
  detailContainer: {
    maxWidth: '1200px',
    margin: '0 auto'
  },
  detailHeader: {
    display: 'flex',
    gap: '2rem',
    marginBottom: '2rem',
    flexWrap: 'wrap',
    alignItems: 'flex-start'
  },
  backBtn: {
    alignSelf: 'flex-start',
    background: 'transparent',
    border: '1px solid #333',
    color: '#b3b3b3',
    padding: '0.5rem 1rem',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.9rem',
    marginBottom: '1rem'
  },
  detailPosterWrapper: {
    flexShrink: 0,
    width: '240px',
    aspectRatio: '2/3',
    borderRadius: '12px',
    overflow: 'hidden',
    background: '#1e1e1e',
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)'
  },
  detailPoster: {
    width: '100%',
    height: '100%',
    objectFit: 'cover'
  },
  detailPosterPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '5rem'
  },
  detailInfo: {
    flex: 1,
    minWidth: 300
  },
  detailTitle: {
    fontSize: '2.5rem',
    fontWeight: '700',
    margin: '0 0 1rem',
    lineHeight: 1.2
  },
  detailMeta: {
    fontSize: '1.1rem',
    color: '#b3b3b3',
    margin: '0 0 1rem'
  },
  detailDescription: {
    fontSize: '1rem',
    color: '#e5e5e5',
    lineHeight: 1.6,
    margin: '0 0 1.5rem',
    maxWidth: '600px'
  },
  detailRating: {
    fontSize: '1.25rem',
    color: '#ffd700'
  },
  seasonsBar: {
    display: 'flex',
    gap: '0.75rem',
    marginBottom: '1.5rem',
    flexWrap: 'wrap'
  },
  seasonBtn: {
    padding: '0.5rem 1.25rem',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '20px',
    color: '#b3b3b3',
    cursor: 'pointer',
    fontSize: '0.9rem',
    transition: 'all 0.2s'
  },
  seasonBtnActive: {
    background: '#e50914',
    border: '1px solid #e50914',
    color: '#fff'
  },
  episodesList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem'
  },
  noEpisodes: {
    textAlign: 'center',
    padding: '3rem',
    color: '#b3b3b3'
  },
  episodeRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
    padding: '0.75rem 1rem',
    background: '#141414',
    borderRadius: '8px',
    border: '1px solid #2a2a2a',
    cursor: 'pointer',
    transition: 'border-color 0.2s'
  },
  episodeNumber: {
    width: '48px',
    height: '48px',
    borderRadius: '8px',
    background: '#1e1e1e',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '600',
    fontSize: '0.9rem',
    color: '#b3b3b3'
  },
  episodeInfo: {
    flex: 1,
    minWidth: 0
  },
  episodeTitle: {
    margin: '0 0 0.25rem',
    fontSize: '1rem',
    fontWeight: '500',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  episodeMeta: {
    margin: 0,
    fontSize: '0.85rem',
    color: '#b3b3b3'
  },
  episodeProgress: {
    width: '120px',
    height: '4px',
    background: '#2a2a2a',
    borderRadius: '2px',
    overflow: 'hidden'
  },
  progressFill: {
    height: '100%',
    background: '#e50914',
    borderRadius: '2px'
  },
  playEpisodeBtn: {
    padding: '0.5rem 1rem',
    background: '#e50914',
    border: 'none',
    borderRadius: '4px',
    color: '#fff',
    fontWeight: '600',
    fontSize: '0.9rem'
  },
  cardLink: {
    textDecoration: 'none',
    color: 'inherit',
    flexShrink: 0
  },
  episodeLink: {
    textDecoration: 'none',
    color: 'inherit',
    display: 'block'
  }
};

export default SeriesPage;