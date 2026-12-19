import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UIContentItem } from '../../models';
import { PosterImage } from '../ui/Image';
import { PlayIcon, StarIcon } from '../ui/Icons';
import { storage } from '../../services/storage';
import { scheduleCloudPush } from '../../services/syncCloud';
import { getActiveProfileId } from '../../services/profiles';

let favoriteIdsPromise: Promise<Set<string>> | null = null;
let favoriteIdsSet: Set<string> | null = null;
let favoriteIdsProfile: string | null = null;

function loadFavoriteIds(): Promise<Set<string>> {
  const currentProfile = getActiveProfileId();
  if (favoriteIdsSet && favoriteIdsProfile === currentProfile) {
    return Promise.resolve(favoriteIdsSet);
  }
  favoriteIdsProfile = currentProfile;
  favoriteIdsPromise = storage.favorites
    .getAll()
    .then((list) => {
      favoriteIdsSet = new Set(
        list
          .filter((f: any) => (f.profileId || 'default') === currentProfile)
          .map((f) => f.contentId)
      );
      return favoriteIdsSet;
    })
    .catch(() => {
      favoriteIdsSet = new Set();
      return favoriteIdsSet;
    });
  return favoriteIdsPromise;
}

interface MediaCardProps {
  item: UIContentItem;
  to: string;
  mode: 'grid' | 'list';
  meta: string;
  actionLabel: string;
  isNew?: boolean;
}

/**
 * Shared premium poster/list card for movies and series.
 * The parent decides the destination and the metadata shown under the title.
 */
export const MediaCard = React.memo(function MediaCard({ item, to, mode, meta, actionLabel, isNew = false }: MediaCardProps) {
  const [isFav, setIsFav] = useState<boolean>(() => favoriteIdsSet?.has(item.id) ?? false);
  const hasRating = typeof item.rating === 'number' && item.rating > 0;
  const tags = (item.genres || []).filter(Boolean).slice(0, 3);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadFavoriteIds().then((set) => {
        if (active) setIsFav(set.has(item.id));
      });
    };
    refresh();
    window.addEventListener('streambox:profiles-change', refresh);
    return () => {
      active = false;
      window.removeEventListener('streambox:profiles-change', refresh);
    };
  }, [item.id]);

  const toggleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !isFav;
    setIsFav(next);
    try {
      if (next) {
        const profileId = getActiveProfileId();
        await storage.favorites.add({
          id: `fav_${profileId}_${item.id}`,
          contentId: item.id,
          providerId: item.providerId,
          contentType: item.type,
          addedAt: Date.now(),
          profileId,
        } as any);
        favoriteIdsSet?.add(item.id);
      } else {
        await storage.favorites.remove(item.id, getActiveProfileId());
        favoriteIdsSet?.delete(item.id);
      }
      scheduleCloudPush();
    } catch (err) {
      console.error('Error toggling favorite:', err);
      setIsFav(!next);
    }
  };

  if (mode === 'list') {
    return (
      <Link to={to} className="catalog-list-row" aria-label={`${item.name}, ${actionLabel}`}>
        <div className="catalog-list-poster">
          <PosterImage src={item.poster} alt="" loading="lazy" />
        </div>

        <div className="catalog-list-body">
          <div className="catalog-list-top">
            <h3 className="catalog-list-title">{item.name}</h3>
            {hasRating && (
              <span className="catalog-list-rating">
                <StarIcon size={12} filled />
                {item.rating!.toFixed(1)}
              </span>
            )}
          </div>

          {meta && <p className="catalog-list-meta">{meta}</p>}
          {item.description && <p className="catalog-list-desc">{item.description}</p>}

          {tags.length > 0 && (
            <div className="catalog-list-tags">
              {tags.map((tag) => (
                <span className="catalog-list-tag" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`catalog-fav-btn catalog-fav-btn--inline${isFav ? ' is-active' : ''}`}
          onClick={toggleFavorite}
          aria-label={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
          aria-pressed={isFav}
        >
          {isFav ? '♥' : '♡'}
        </button>

        <span className="catalog-list-play" aria-hidden="true">
          <PlayIcon size={16} />
        </span>
      </Link>
    );
  }

  return (
    <Link to={to} className="catalog-card" aria-label={`${item.name}, ${actionLabel}`}>
      <div className="catalog-card-poster">
        <PosterImage src={item.poster} alt="" className="catalog-card-img" loading="lazy" />

        {isNew && <span className="catalog-badge catalog-badge--new">Nuevo</span>}

        {hasRating && (
          <span className="catalog-rating">
            <StarIcon size={11} filled />
            {item.rating!.toFixed(1)}
          </span>
        )}

        <button
          type="button"
          className={`catalog-fav-btn${isFav ? ' is-active' : ''}`}
          onClick={toggleFavorite}
          aria-label={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
          aria-pressed={isFav}
        >
          {isFav ? '♥' : '♡'}
        </button>

        <span className="catalog-card-play" aria-hidden="true">
          <span>
            <PlayIcon size={14} />
            {actionLabel}
          </span>
        </span>
      </div>

      <div className="catalog-card-body">
        <h3 className="catalog-card-title">{item.name}</h3>
        {meta && <p className="catalog-card-meta">{meta}</p>}
      </div>
    </Link>
  );
});

export default MediaCard;
