// STREAMBOX - Favorites & Watchlist Page (Premium)

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { getActiveProfileId } from '../services/profiles';
import { getParentalConfig, isAdultItem } from '../services/parental';
import { scheduleCloudPush } from '../services/syncCloud';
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
    const onProfileChange = () => loadData();
    window.addEventListener('streambox:profiles-change', onProfileChange);
    return () => window.removeEventListener('streambox:profiles-change', onProfileChange);
  }, []);

  const loadData = async () => {
    try {
      const profileId = getActiveProfileId();
      const [allFavData, allWatchData] = await Promise.all([
        storage.favorites.getAll(),
        storage.watchlist.getAll(),
      ]);
      const favData = allFavData.filter((f: any) => (f.profileId || 'default') === profileId);
      const watchData = allWatchData.filter((w: any) => (w.profileId || 'default') === profileId);

      const uniqueIds = Array.from(
        new Set([...favData.map((f) => f.contentId), ...watchData.map((w) => w.contentId)])
      );
      const resolved = await Promise.all(uniqueIds.map((id) => storage.content.getById(id)));
      const contentMap = new Map(
        resolved.filter((c): c is UIContentItem => Boolean(c)).map((c) => [c.id, c])
      );

      const hideAdult = getParentalConfig().hideAdult;
      const favItems = favData
        .map(f => contentMap.get(f.contentId))
        .filter((c): c is UIContentItem => !!c && (!hideAdult || !isAdultItem(c)))
        .sort((a, b) => {
          const fa = favData.find(f => f.contentId === a.id);
          const fb = favData.find(f => f.contentId === b.id);
          return (fb?.addedAt || 0) - (fa?.addedAt || 0);
        });

      const watchItems = watchData
        .map(w => contentMap.get(w.contentId))
        .filter((c): c is UIContentItem => !!c && (!hideAdult || !isAdultItem(c)))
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
      await storage.favorites.remove(contentId, getActiveProfileId());
      setFavorites(prev => prev.filter(c => c.id !== contentId));
      scheduleCloudPush();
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
      const profileId = getActiveProfileId();
      await storage.favorites.remove(content.id, profileId);
      await storage.watchlist.add({
        id: `watch_${profileId}_${content.id}`,
        contentId: content.id,
        providerId: content.providerId,
        contentType: content.type,
        addedAt: Date.now(),
        profileId,
      } as any);
      setFavorites(prev => prev.filter(c => c.id !== content.id));
      setWatchlist(prev => [content, ...prev.filter(c => c.id !== content.id)]);
      scheduleCloudPush();
    } catch (err) {
      console.error('Error moving to watchlist:', err);
    }
  };

  const handleMoveToFavorites = async (content: UIContentItem) => {
    try {
      const profileId = getActiveProfileId();
      await storage.watchlist.remove(content.id);
      await storage.favorites.add({
        id: `fav_${profileId}_${content.id}`,
        contentId: content.id,
        providerId: content.providerId,
        contentType: content.type,
        addedAt: Date.now(),
        profileId,
      } as any);
      setWatchlist(prev => prev.filter(c => c.id !== content.id));
      setFavorites(prev => [content, ...prev.filter(c => c.id !== content.id)]);
      scheduleCloudPush();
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
    <div className="catalog-page providers-page">
      <div className="catalog-body">
        <header className="catalog-toolbar providers-toolbar" role="toolbar">
          <div className="catalog-toolbar-main">
            <h1 className="catalog-title providers-title">
              {activeTab === 'favorites' ? 'Favoritos' : 'Lista para ver'}
            </h1>
            <div className="catalog-view" role="group" aria-label="Modo de vista">
              <button
                type="button"
                className={`catalog-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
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
            <div className="provider-type-pills" role="group" aria-label="Filtrar por tipo">
              {(
                [
                  { value: 'all', label: 'Todo' },
                  { value: 'movie', label: 'Películas' },
                  { value: 'series', label: 'Series' },
                  { value: 'live', label: 'TV en vivo' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`catalog-chip${filterType === opt.value ? ' is-active' : ''}`}
                  aria-pressed={filterType === opt.value}
                  onClick={() => setFilterType(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span className="catalog-results" aria-live="polite">
              <strong>{filteredItems.length.toLocaleString('es-ES')}</strong> items
            </span>
          </div>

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
        </header>

        {filteredItems.length === 0 ? (
          <div className="catalog-empty">
            <div className="catalog-empty-icon">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                {activeTab === 'favorites' ? (
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                ) : (
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                )}
              </svg>
            </div>
            <h2>
              {activeTab === 'favorites' ? 'Sin favoritos' : 'Lista para ver vacía'}
            </h2>
            <p>
              {activeTab === 'favorites'
                ? 'Toca el corazón en cualquier película o serie para guardarla aquí'
                : 'Añade contenido a tu lista para ver más tarde'}
            </p>
            <Link to="/movies" className="catalog-reset-btn">
              Explorar contenido
            </Link>
          </div>
        ) : (
          <>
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
        </>
      )}
      </div>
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