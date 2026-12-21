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

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [allItems, setAllItems] = useState<UIContentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<string[]>(() => loadHistory());

  const loadedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    inputRef.current?.focus();

    if (loadedRef.current) return;
    let cancelled = false;
    setLoading(true);
    storage.content
      .getAll({ pageSize: 50000 })
      .then((res) => {
        if (cancelled) return;
        const items = (res.items as UIContentItem[]).filter(
          (i) => i.type === 'movie' || i.type === 'series' || i.type === 'live'
        );
        loadedRef.current = true;
        setAllItems(filterParentalItems(items));
        setLoading(false);
      })
      .catch((err) => {
        console.error('Global search load error:', err);
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    const onCatalogRefresh = () => {
      loadedRef.current = false;
    };
    window.addEventListener('streambox:profiles-change', onCatalogRefresh);
    return () => window.removeEventListener('streambox:profiles-change', onCatalogRefresh);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.keyCode === 10009 || e.key === 'XF86Back') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const results = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return { movies: [], series: [], live: [] };
    const tokens = q.split(/\s+/).filter(Boolean);

    const scoreItem = (item: UIContentItem): number => {
      const name = normalizeText(item.name || '');
      const extra = normalizeText([item.group || '', ...(item.genres || [])].join(' '));
      const combined = `${name} ${extra}`;

      if (!tokens.every((t) => combined.includes(t))) return 0;
      if (name === q) return 100;
      if (name.startsWith(q)) return 80;
      if (tokens.every((t) => name.includes(t))) return 60;
      return 30;
    };

    const movies: Array<{ item: UIContentItem; score: number }> = [];
    const series: Array<{ item: UIContentItem; score: number }> = [];
    const live: Array<{ item: UIContentItem; score: number }> = [];

    for (const item of allItems) {
      const score = scoreItem(item);
      if (score === 0) continue;

      if (item.type === 'movie') movies.push({ item, score });
      else if (item.type === 'series') series.push({ item, score });
      else if (item.type === 'live') live.push({ item, score });
    }

    const top = (arr: Array<{ item: UIContentItem; score: number }>) =>
      arr
        .sort((a, b) => b.score - a.score || (b.item.year || 0) - (a.item.year || 0))
        .slice(0, 10)
        .map((x) => x.item);

    return {
      movies: top(movies),
      series: top(series),
      live: top(live),
    };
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
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar películas, series o canales..."
            aria-label="Buscar en todo el catálogo"
          />
          {query && (
            <button
              type="button"
              className="global-search-clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Limpiar búsqueda"
            >
              <CloseIcon size={14} />
            </button>
          )}
          <button type="button" className="global-search-cancel" onClick={onClose}>
            Cancelar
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
