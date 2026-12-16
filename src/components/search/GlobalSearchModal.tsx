// STREAMBOX - Global Search Modal (Movies, Series & Live TV + Search History)

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { storage } from '../../services/storage';
import { filterParentalItems } from '../../services/parental';
import { UIContentItem } from '../../models';
import { PosterImage, ChannelLogoImage } from '../ui/Image';
import { CloseIcon, SearchIcon, MovieIcon, SeriesIcon, LiveTvIcon, ClockIcon } from '../ui/Icons';

const HISTORY_KEY = 'streambox_search_history_v1';
const MAX_HISTORY = 8;

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string').slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveHistory(items: string[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
  } catch {
    // ignore
  }
}

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [allItems, setAllItems] = useState<UIContentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<string[]>(() => loadHistory());

  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => inputRef.current?.focus(), 40);

    if (allItems.length > 0) return;
    let cancelled = false;
    setLoading(true);
    storage.content
      .getAll({ type: ['movie', 'series', 'live'], pageSize: 30000 })
      .then((res) => {
        if (!cancelled) setAllItems(filterParentalItems(res.items as UIContentItem[]));
      })
      .catch((err) => console.error('Global search load error:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, allItems.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { movies: [], series: [], live: [] };

    const movies: UIContentItem[] = [];
    const series: UIContentItem[] = [];
    const live: UIContentItem[] = [];

    for (const item of allItems) {
      const match =
        item.name.toLowerCase().includes(q) ||
        item.group?.toLowerCase().includes(q) ||
        item.genres?.some((g) => g.toLowerCase().includes(q));
      if (!match) continue;

      if (item.type === 'movie' && movies.length < 8) movies.push(item);
      else if (item.type === 'series' && series.length < 8) series.push(item);
      else if (item.type === 'live' && live.length < 8) live.push(item);

      if (movies.length >= 8 && series.length >= 8 && live.length >= 8) break;
    }

    return { movies, series, live };
  }, [query, allItems]);

  const totalResults = results.movies.length + results.series.length + results.live.length;

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    const next = [clean, ...history.filter((h) => h.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_HISTORY);
    setHistory(next);
    saveHistory(next);
  };

  const handleSelectItem = (item: UIContentItem) => {
    recordSearch(query || item.name);
    onClose();
    if (item.type === 'series') {
      navigate(`/series?open=${encodeURIComponent(item.id)}`);
    } else {
      navigate(`/player/${item.type}/${item.id}`);
    }
  };

  const clearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  if (!isOpen) return null;

  return (
    <div className="global-search-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Búsqueda global">
      <div className="global-search-modal" onClick={(e) => e.stopPropagation()}>
        <div className="global-search-input-row">
          <SearchIcon size={18} className="global-search-icon" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar películas, series o canales..."
            aria-label="Buscar en todo el catálogo"
          />
          {query && (
            <button type="button" className="global-search-clear" onClick={() => setQuery('')} aria-label="Limpiar">
              <CloseIcon size={14} />
            </button>
          )}
          <button type="button" className="global-search-close" onClick={onClose} aria-label="Cerrar búsqueda">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="global-search-body">
          {!query.trim() ? (
            history.length > 0 ? (
              <div className="global-search-history">
                <div className="global-search-section-head">
                  <span><ClockIcon size={13} /> Búsquedas recientes</span>
                  <button type="button" className="global-search-clear-history" onClick={clearHistory}>
                    Limpiar
                  </button>
                </div>
                <div className="global-search-history-chips">
                  {history.map((term) => (
                    <button
                      key={term}
                      type="button"
                      className="catalog-chip"
                      onClick={() => setQuery(term)}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="global-search-hint">
                Escribe el nombre de una película, serie o canal en vivo.
              </p>
            )
          ) : loading ? (
            <p className="global-search-hint">Cargando catálogo...</p>
          ) : totalResults === 0 ? (
            <p className="global-search-hint">No encontramos resultados para "{query}".</p>
          ) : (
            <div className="global-search-results">
              {results.movies.length > 0 && (
                <section className="global-search-group">
                  <h3 className="global-search-group-title"><MovieIcon size={14} /> Películas</h3>
                  <div className="global-search-list">
                    {results.movies.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="global-search-item"
                        onClick={() => handleSelectItem(item)}
                      >
                        <div className="global-search-thumb">
                          <PosterImage src={item.poster} alt="" loading="lazy" />
                        </div>
                        <div className="global-search-item-info">
                          <strong>{item.name}</strong>
                          <span>{[item.year, item.genres?.[0]].filter(Boolean).join(' · ') || 'Película'}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.series.length > 0 && (
                <section className="global-search-group">
                  <h3 className="global-search-group-title"><SeriesIcon size={14} /> Series</h3>
                  <div className="global-search-list">
                    {results.series.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="global-search-item"
                        onClick={() => handleSelectItem(item)}
                      >
                        <div className="global-search-thumb">
                          <PosterImage src={item.poster} alt="" loading="lazy" />
                        </div>
                        <div className="global-search-item-info">
                          <strong>{item.name}</strong>
                          <span>{[item.year, item.genres?.[0]].filter(Boolean).join(' · ') || 'Serie'}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.live.length > 0 && (
                <section className="global-search-group">
                  <h3 className="global-search-group-title"><LiveTvIcon size={14} /> TV en vivo</h3>
                  <div className="global-search-list">
                    {results.live.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="global-search-item"
                        onClick={() => handleSelectItem(item)}
                      >
                        <div className="global-search-thumb global-search-thumb--live">
                          <ChannelLogoImage src={item.logo} alt="" loading="lazy" />
                        </div>
                        <div className="global-search-item-info">
                          <strong>{item.name}</strong>
                          <span>{item.group || 'En vivo'}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default GlobalSearchModal;
