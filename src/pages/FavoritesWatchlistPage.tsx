// STREAMBOX - Favorites & Watchlist Page (Premium)

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { UIContentItem, ContentType } from '../models';
import { useTVMode } from '../hooks/useTVMode';
import { PosterImage } from '../components/ui/Image';
import '../styles/catalog.css';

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
    : currentItems.filter((i) => i.type === filterType);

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
    return (
      <div className="catalog-skeleton">
        <div className="skeleton catalog-skeleton-hero" />
        <div className="skeleton catalog-skeleton-toolbar" />
        <div className="catalog-skeleton-grid">
          {Array.from({ length: 12 }).map((_, index) => (
            <div className="skeleton catalog-skeleton-card" key={index} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-page">
      <header className="catalog-toolbar" role="toolbar">
        <div className="catalog-toolbar-main">
          <h1 className="catalog-title">
            {activeTab === 'favorites' ? 'Favoritos' : 'Lista para ver'}
          </h1>
          <div className="view-toggle" role="group" aria-label="Modo de vista">
            <button
              type="button"
              className={`catalog-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="catalog-select-icon">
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
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="catalog-select-chevron">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </label>

          <span className="catalog-results" aria-live="polite">
            <strong>{filteredItems.length.toLocaleString('es-ES')}</strong> items
          </span>
        </div>
      </header>

      {/* Tab Switcher */}
      <div className="tab-switcher">
        <button
          type="button"
          className={`tab-btn${activeTab === 'favorites' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('favorites')}
        >
          Favoritos <span className="tab-count">{favorites.length}</span>
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'watchlist' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('watchlist')}
        >
          Lista para ver <span className="tab-count">{watchlist.length}</span>
        </button>
      </div>

      {filteredItems.length === 0 ? (
        <div className="catalog-empty catalog-empty--page">
          <div className="catalog-empty-icon">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {activeTab === 'favorites'
                ? '<path d="M17.5 1a.3.3 0 0 1 .132.016l3 2a.3.3 0 0 0 .447 0l3-2a.3.3 0 0 1 .447-.132l1.82 2.4a.3.3 0 0 0 .447.132l2.23 1.49a.3.3 0 0 1 .132.447l-1.5 2.6a.3.3 0 0 0 .132.447l2.23 1.49a.3.3 0 0 1 .132.447l-1.5 2.6a.3.3 0 0 0 .132.447l2.23 1.49a.3.3 0 0 1-.132.447l-3 2a.3.3 0 0 1-.447 0l-3-2a.3.3 0 0 0-.447 0l-1.82 2.4a.3.3 0 0 1-.447-.132l-2.23-1.49a.3.3 0 0 0-.132-.447l1.5-2.6a.3.3 0 0 0-.132-.447l-2.23-1.49a.3.3 0 0 1-.132-.447l-1.5-2.6a.3.3 0 0 1-.132-.447l-2.23-1.49a.3.3 0 0 1 .132-.447l1.5-2.6a.3.3 0 0 0 .132-.447l-2.23-1.49z" fill="currentColor" />'
                : '<path d="M12 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" fill="currentColor"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2v0a2 2 0 0 1-2-2v0a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2v0a2 2 0 0 1 2 2v0a2 2 0 0 1 2 2v1a2 2 0 0 0 2-2v0a2 2 0 0 0 2-2v-1a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33v0a1.65 1.65 0 0 0-.33 1.82v.07l-.06.07a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.07a1.65 1.65 0 0 0 1.82-.33h0a1.65 1.65 0 0 0 1-1.51V12a2 2 0 0 1 2-2v0a2 2 0 0 1 2 2v0a2 2 0 0 1 2 2v1a2 2 0 0 0 2 2v0a2 2 0 0 0 2-2v-1a1.65 1.65 0 0 0-.33-1.82z" fill="currentColor" />'
              }
            </svg>
          </div>
          <h2>
            {activeTab === 'favorites' ? 'Sin favoritos' : 'Lista para ver vacía'}
          </h2>
          <p>
            {activeTab === 'favorites'
              ? 'Marca contenido con la estrella para guardarlo aquí'
              : 'Añade contenido a tu lista para ver más tarde'}
          </p>
          <Link to="/" className="catalog-reset-btn">
            Explorar contenido
          </Link>
        </div>
      ) : (
        <div className="catalog-body">
          {viewMode === 'grid' ? (
            <div className="catalog-grid" role="list">
              {filteredItems.map((content) => (
                <FavoriteWatchlistCard
                  key={content.id}
                  content={content}
                  mode="grid"
                  isFavorite={activeTab === 'favorites'}
                  onRemoveFavorite={handleRemoveFavorite}
                  onRemoveWatchlist={handleRemoveWatchlist}
                  onMoveToWatchlist={handleMoveToWatchlist}
                  onMoveToFavorites={handleMoveToFavorites}
                />
              ))}
            </div>
          ) : (
            <div className="catalog-list" role="list">
              {filteredItems.map((content) => (
                <FavoriteWatchlistCard
                  key={content.id}
                  content={content}
                  mode="list"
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
          {content.rating && (
            <span className="catalog-meta-chip catalog-meta-chip--rating">
              ★ {content.rating.toFixed(1)}
            </span>
          )}
        </div>

        <div className="catalog-list-body">
          <div className="catalog-list-top">
            <h3 className="catalog-list-title">{content.name}</h3>
            <div className="catalog-list-actions">
              <button
                type="button"
                className="catalog-list-action-btn"
                onClick={(e) => { e.preventDefault(); e.stopPropagation();
                  isFavorite ? onMoveToWatchlist(content) : onMoveToFavorites(content);
                }}
                title={isFavorite ? 'Mover a lista para ver' : 'Añadir a favoritos'}
                aria-label={isFavorite ? 'Mover a lista para ver' : 'Añadir a favoritos'}
              >
                {isFavorite ? '●' : '★'}
              </button>
              <button
                type="button"
                className="catalog-list-action-btn"
                onClick={(e) => { e.preventDefault(); e.stopPropagation();
                  isFavorite ? onRemoveFavorite(content.id) : onRemoveWatchlist(content.id);
                }}
                title={isFavorite ? 'Eliminar de favoritos' : 'Eliminar de lista para ver'}
                aria-label={isFavorite ? 'Eliminar de favoritos' : 'Eliminar de lista para ver'}
              >
                ×
              </button>
            </div>
          </div>
          <p className="catalog-list-meta">
            {content.year && `${content.year} · `}
            {content.type === 'episode' && (content as any).seasonNumber &&
             `T{(content as any).seasonNumber} E{(content as any).episodeNumber} · `}
            {content.genres?.slice(0, 2).join(', ') || content.type}
          </p>
          {content.description && <p className="catalog-list-desc">{content.description}</p>}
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
          placeholder="TV"
        />
        {content.rating && (
          <span className="catalog-meta-chip catalog-meta-chip--rating">
            ★ {content.rating.toFixed(1)}
          </span>
        )}
        <div className="catalog-card-actions">
          <button
            type="button"
            className="catalog-card-action-btn"
            onClick={(e) => { e.preventDefault(); e.stopPropagation();
              isFavorite ? onMoveToWatchlist(content) : onMoveToFavorites(content);
            }}
            title={isFavorite ? 'Mover a lista para ver' : 'Añadir a favoritos'}
            aria-label={isFavorite ? 'Mover a lista para ver' : 'Añadir a favoritos'}
          >
            {isFavorite ? '●' : '★'}
          </button>
          <button
            type="button"
            className="catalog-card-action-btn"
            onClick={(e) => { e.preventDefault(); e.stopPropagation();
              isFavorite ? onRemoveFavorite(content.id) : onRemoveWatchlist(content.id);
            }}
            title={isFavorite ? 'Eliminar de favoritos' : 'Eliminar de lista para ver'}
            aria-label={isFavorite ? 'Eliminar de favoritos' : 'Eliminar de lista para ver'}
          >
            ×
          </button>
        </div>
      </div>
      <div className="catalog-card-body">
        <h3 className="catalog-card-title">{content.name}</h3>
        <p className="catalog-card-meta">
          {content.year && `${content.year} · `}
          {content.type === 'episode' && (content as any).seasonNumber &&
           `T{(content as any).seasonNumber} E{(content as any).episodeNumber} · `}
          {content.genres?.[0] || content.type}
        </p>
      </div>
    </Link>
  );
}

export default FavoritesWatchlistPage;