// STREAMBOX - Favorites & Watchlist Page

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { UIContentItem, ContentType } from '../models';
import { useTVMode } from '../hooks/useTVMode';
import { PosterImage } from '../components/ui/Image';

type TabType = 'favorites' | 'watchlist';

export function FavoritesWatchlistPage() {
  const { isTVMode } = useTVMode();
  const [activeTab, setActiveTab] = useState<TabType>('favorites');
  const [favorites, setFavorites] = useState<UIContentItem[]>([]);
  const [watchlist, setWatchlist] = useState<UIContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterType, setFilterType] = useState<ContentType | 'all'>('all');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [favData, watchData, contentData] = await Promise.all([
        storage.favorites.getAll(),
        storage.watchlist.getAll(),
        storage.content.getAll({ pageSize: 1000 })
      ]);

      const contentMap = new Map(contentData.items.map(c => [c.id, c]));

      const favItems = favData
        .map(f => contentMap.get(f.contentId))
        .filter((c): c is UIContentItem => !!c)
        .sort((a, b) => {
          const fa = favData.find(f => f.contentId === a.id);
          const fb = favData.find(f => f.contentId === b.id);
          return (fb?.addedAt || 0) - (fa?.addedAt || 0);
        });

      const watchItems = watchData
        .map(w => contentMap.get(w.contentId))
        .filter((c): c is UIContentItem => !!c)
        .sort((a, b) => {
          const wa = watchData.find(w => w.contentId === a.id);
          const wb = watchData.find(w => w.contentId === b.id);
          return (wb?.addedAt || 0) - (wa?.addedAt || 0);
        });

      setFavorites(favItems);
      setWatchlist(watchItems);
    } catch (err) {
      console.error('Error loading favorites/watchlist:', err);
    } finally {
      setLoading(false);
    }
  };

  const currentItems = activeTab === 'favorites' ? favorites : watchlist;
  const filteredItems = filterType === 'all' 
    ? currentItems 
    : currentItems.filter(i => i.type === filterType);

  const handleRemoveFavorite = async (contentId: string) => {
    try {
      await storage.favorites.remove(contentId);
      setFavorites(prev => prev.filter(c => c.id !== contentId));
    } catch (err) {
      console.error('Error removing favorite:', err);
    }
  };

  const handleRemoveWatchlist = async (contentId: string) => {
    try {
      await storage.watchlist.remove(contentId);
      setWatchlist(prev => prev.filter(c => c.id !== contentId));
    } catch (err) {
      console.error('Error removing from watchlist:', err);
    }
  };

  const handleMoveToWatchlist = async (content: UIContentItem) => {
    try {
      await storage.favorites.remove(content.id);
      await storage.watchlist.add({
        id: `watch_${Date.now()}`,
        contentId: content.id,
        providerId: content.providerId,
        contentType: content.type,
        addedAt: Date.now()
      });
      setFavorites(prev => prev.filter(c => c.id !== content.id));
      setWatchlist(prev => [content, ...prev.filter(c => c.id !== content.id)]);
    } catch (err) {
      console.error('Error moving to watchlist:', err);
    }
  };

  const handleMoveToFavorites = async (content: UIContentItem) => {
    try {
      await storage.watchlist.remove(content.id);
      await storage.favorites.add({
        id: `fav_${Date.now()}`,
        contentId: content.id,
        providerId: content.providerId,
        contentType: content.type,
        addedAt: Date.now()
      });
      setWatchlist(prev => prev.filter(c => c.id !== content.id));
      setFavorites(prev => [content, ...prev.filter(c => c.id !== content.id)]);
    } catch (err) {
      console.error('Error moving to favorites:', err);
    }
  };

  if (loading) {
    return <div style={styles.loading}>Cargando...</div>;
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>
          {activeTab === 'favorites' ? 'Favoritos' : 'Lista para ver'}
        </h1>
        <div style={styles.headerActions}>
          <select 
            style={styles.filterSelect} 
            value={filterType} 
            onChange={e => setFilterType(e.target.value as any)}
          >
            <option value="all">Todo</option>
            <option value="movie">Películas</option>
            <option value="series">Series</option>
            <option value="episode">Episodios</option>
            <option value="live">TV en vivo</option>
          </select>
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

      {/* Tab Switcher */}
      <div style={styles.tabSwitcher}>
        <button
          style={{ ...styles.tabButton, ...(activeTab === 'favorites' ? styles.tabButtonActive : {}) }}
          onClick={() => setActiveTab('favorites')}
        >
          Favoritos <span style={styles.tabCount}>{favorites.length}</span>
        </button>
        <button
          style={{ ...styles.tabButton, ...(activeTab === 'watchlist' ? styles.tabButtonActive : {}) }}
          onClick={() => setActiveTab('watchlist')}
        >
          Lista para ver <span style={styles.tabCount}>{watchlist.length}</span>
        </button>
      </div>

      {filteredItems.length === 0 ? (
        <div style={styles.emptyState}>
          <div style={styles.emptyIcon}>
            {activeTab === 'favorites' ? '★' : '●'}
          </div>
          <h2 style={styles.emptyTitle}>
            {activeTab === 'favorites' ? 'Sin favoritos' : 'Lista para ver vacía'}
          </h2>
          <p style={styles.emptyText}>
            {activeTab === 'favorites' 
              ? 'Marca contenido con la estrella para guardarlo aquí' 
              : 'Añade contenido a tu lista para ver más tarde'}
          </p>
          <Link to="/" style={styles.ctaButton}>
            Explorar contenido
          </Link>
        </div>
      ) : (
        <div style={viewMode === 'grid' ? styles.grid : styles.list} role="list">
          {filteredItems.map(content => (
            <FavoriteWatchlistCard
              key={content.id}
              content={content}
              mode={viewMode}
              isFavorite={activeTab === 'favorites'}
              onRemoveFavorite={handleRemoveFavorite}
              onRemoveWatchlist={handleRemoveWatchlist}
              onMoveToWatchlist={handleMoveToWatchlist}
              onMoveToFavorites={handleMoveToFavorites}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FavoriteWatchlistCard({ 
  content, 
  mode, 
  isFavorite,
  onRemoveFavorite,
  onRemoveWatchlist,
  onMoveToWatchlist,
  onMoveToFavorites
}: { 
  content: UIContentItem; 
  mode: 'grid' | 'list'; 
  isFavorite: boolean;
  onRemoveFavorite: (contentId: string) => void;
  onRemoveWatchlist: (contentId: string) => void;
  onMoveToWatchlist: (content: UIContentItem) => void;
  onMoveToFavorites: (content: UIContentItem) => void;
}) {
  const playerPath = `/player/${content.type}/${content.id}`;

  if (mode === 'list') {
    return (
      <Link to={playerPath} style={styles.listCardLink}>
        <article style={styles.listCard} role="listitem">
          <div style={styles.listPosterWrapper}>
            <PosterImage
              src={content.poster}
              alt={content.name}
              style={styles.listPoster}
              placeholder="TV"
            />
            
            {content.rating && (
              <span style={styles.ratingBadge}>★ {content.rating}</span>
            )}
          </div>
          <div style={styles.listInfo}>
            <div style={styles.listHeader}>
              <h3 style={styles.listTitle}>{content.name}</h3>
              <div style={styles.listActions}>
                <button
                  style={styles.actionBtn}
                  onClick={e => { e.preventDefault(); e.stopPropagation(); 
                    isFavorite ? onMoveToWatchlist(content) : onMoveToFavorites(content); 
                  }}
                  title={isFavorite ? 'Mover a lista para ver' : 'Añadir a favoritos'}
                >
                  {isFavorite ? '●' : '★'}
                </button>
                <button
                  style={styles.actionBtn}
                  onClick={e => { e.preventDefault(); e.stopPropagation(); 
                    isFavorite ? onRemoveFavorite(content.id) : onRemoveWatchlist(content.id); 
                  }}
                  title={isFavorite ? 'Eliminar de favoritos' : 'Eliminar de lista para ver'}
                >
                  ×
                </button>
              </div>
            </div>
            <p style={styles.listMeta}>
              {content.year && `${content.year} · `}
              {content.type === 'episode' && (content as any).seasonNumber && 
               `T{(content as any).seasonNumber} E{(content as any).episodeNumber} · `}
              {content.genres?.slice(0, 2).join(', ') || content.type}
            </p>
            {content.description && <p style={styles.listDescription}>{content.description}</p>}
          </div>
        </article>
      </Link>
    );
  }

  return (
    <Link to={playerPath} style={styles.gridCardLink}>
      <article style={styles.gridCard} role="listitem">
        <div style={styles.gridPosterWrapper}>
          <PosterImage
            src={content.poster}
            alt={content.name}
            style={styles.gridPoster}
            loading="lazy"
            placeholder="TV"
          />
          
          {content.rating && (
            <span style={styles.ratingBadge}>★ {content.rating}</span>
          )}
          
          <div style={styles.gridActions}>
            <button
              style={styles.actionBtn}
              onClick={e => { e.preventDefault(); e.stopPropagation(); 
                isFavorite ? onMoveToWatchlist(content) : onMoveToFavorites(content); 
              }}
              title={isFavorite ? 'Mover a lista para ver' : 'Añadir a favoritos'}
            >
              {isFavorite ? '●' : '★'}
            </button>
            <button
              style={styles.actionBtn}
              onClick={e => { e.preventDefault(); e.stopPropagation(); 
                isFavorite ? onRemoveFavorite(content.id) : onRemoveWatchlist(content.id); 
              }}
              title={isFavorite ? 'Eliminar de favoritos' : 'Eliminar de lista para ver'}
            >
              ×
            </button>
          </div>
        </div>
        <div style={styles.gridInfo}>
          <h3 style={styles.gridTitle}>{content.name}</h3>
          <p style={styles.gridMeta}>
            {content.year && `${content.year} · `}
            {content.type === 'episode' && (content as any).seasonNumber && 
             `T{(content as any).seasonNumber} E{(content as any).episodeNumber} · `}
            {content.genres?.[0] || content.type}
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
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '1rem',
    flexWrap: 'wrap',
    gap: '1rem'
  },
  title: {
    fontSize: '1.75rem',
    fontWeight: '700',
    margin: 0
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    flexWrap: 'wrap'
  },
  filterSelect: {
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '6px',
    padding: '0.5rem 1rem',
    color: '#fff',
    fontSize: '0.9rem',
    minWidth: '160px'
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
  tabSwitcher: {
    display: 'flex',
    gap: '0.5rem',
    marginBottom: '1.5rem',
    background: '#141414',
    padding: '0.5rem',
    borderRadius: '8px',
    border: '1px solid #2a2a2a'
  },
  tabButton: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    padding: '0.75rem 1rem',
    background: 'transparent',
    border: 'none',
    color: '#b3b3b3',
    borderRadius: '6px',
    fontSize: '0.95rem',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'all 0.2s'
  },
  tabButtonActive: {
    background: '#e50914',
    color: '#fff'
  },
  tabCount: {
    background: 'rgba(255,255,255,0.2)',
    padding: '0.125rem 0.5rem',
    borderRadius: '12px',
    fontSize: '0.75rem',
    fontWeight: '600'
  },
  emptyState: {
    textAlign: 'center',
    padding: '4rem 2rem',
    background: '#141414',
    borderRadius: '12px',
    border: '1px solid #2a2a2a'
  },
  emptyIcon: {
    fontSize: '4rem',
    marginBottom: '1rem'
  },
  emptyTitle: {
    margin: '0 0 0.5rem',
    fontSize: '1.5rem'
  },
  emptyText: {
    color: '#b3b3b3',
    margin: '0 0 2rem'
  },
  ctaButton: {
    display: 'inline-block',
    padding: '0.75rem 1.5rem',
    background: '#e50914',
    color: '#fff',
    borderRadius: '4px',
    textDecoration: 'none',
    fontWeight: '600'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
    gap: '1.25rem'
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem'
  },
  gridCardLink: {
    textDecoration: 'none',
    color: 'inherit',
    display: 'block'
  },
  gridCard: {
    background: '#141414',
    borderRadius: '8px',
    overflow: 'hidden',
    border: '1px solid #2a2a2a',
    position: 'relative'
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
    objectFit: 'cover'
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
    fontSize: '0.7rem',
    fontWeight: '600'
  },
  gridActions: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    opacity: 0,
    transition: 'opacity 0.2s',
    zIndex: 10
  },
  actionBtn: {
    background: 'rgba(0,0,0,0.7)',
    border: 'none',
    color: '#fff',
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    fontSize: '0.9rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.2s'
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
  listCardLink: {
    textDecoration: 'none',
    color: 'inherit',
    display: 'block'
  },
  listCard: {
    display: 'flex',
    gap: '1rem',
    background: '#141414',
    borderRadius: '8px',
    overflow: 'hidden',
    border: '1px solid #2a2a2a',
    position: 'relative'
  },
  listPosterWrapper: {
    position: 'relative',
    flexShrink: 0,
    width: '140px',
    aspectRatio: '2/3',
    background: '#1e1e1e',
    overflow: 'hidden'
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
    padding: '0.75rem 1rem 0.75rem 0'
  },
  listHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '0.5rem'
  },
  listTitle: {
    fontSize: '1rem',
    fontWeight: '600',
    margin: 0,
    flex: 1
  },
  listActions: {
    display: 'flex',
    gap: '0.5rem'
  },
  listMeta: {
    fontSize: '0.85rem',
    color: '#b3b3b3',
    margin: '0.25rem 0'
  },
  listDescription: {
    fontSize: '0.85rem',
    color: '#e5e5e5',
    margin: '0.5rem 0 0',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden'
  }
};

export default FavoritesWatchlistPage;