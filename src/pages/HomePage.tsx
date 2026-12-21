import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { getActiveProfileId } from '../services/profiles';
import { getParentalConfig, isAdultItem } from '../services/parental';
import { PlaybackProgress, Provider, UIContentItem } from '../models';
import { ChannelLogoImage, PosterImage } from '../components/ui/Image';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  InfoIcon,
  PlayIcon,
  StarIcon,
} from '../components/ui/Icons';
import '../styles/home.css';

const IS_TIZEN_TV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
const HERO_LIMIT = IS_TIZEN_TV ? 1 : 6;
const ROW_LIMIT = IS_TIZEN_TV ? 12 : 22;
const NEW_BADGE_WINDOW = 1000 * 60 * 60 * 24 * 21;

interface HomeRowData {
  key: string;
  title: string;
  subtitle?: string;
  href?: string;
  items: UIContentItem[];
  variant?: 'poster' | 'live';
}

function hasArtwork(item: UIContentItem): boolean {
  return Boolean(item.poster || item.backdrop || item.logo);
}

function isNewItem(item: UIContentItem): boolean {
  if (item.type === 'live' || !item.createdAt) return false;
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

function contentHref(item: UIContentItem): string {
  if (item.type === 'series') {
    return `/series?open=${encodeURIComponent(item.id)}`;
  }
  return `/player/${item.type}/${item.id}`;
}

function buildCardMeta(item: UIContentItem, progress?: PlaybackProgress): string {
  const parts: string[] = [];

  if (item.type === 'episode' && (item.seasonNumber || item.episodeNumber)) {
    const s = item.seasonNumber || 1;
    const e = item.episodeNumber || 1;
    parts.push(`T${s} E${e}`);
  }

  if (progress) {
    const remaining = Math.max(0, (progress.duration || item.duration || 0) - progress.position);
    if (remaining > 0) parts.push(`${formatDuration(remaining)} restantes`);
  } else if (item.type === 'episode') {
    const duration = formatDuration(item.duration);
    if (duration) parts.push(duration);
  } else if (item.type === 'series') {
    if (item.episodeCount) parts.push(`${item.episodeCount} episodios`);
    else if (item.seasonCount) parts.push(`${item.seasonCount} temporadas`);
  } else if (item.type === 'live') {
    if (item.group) parts.push(item.group);
  }

  if (item.year && item.type !== 'live' && parts.length < 2) {
    parts.push(String(item.year));
  }

  if (item.type === 'movie' && parts.length < 2) {
    const duration = formatDuration(item.duration);
    if (duration) parts.push(duration);
  }

  if (!parts.length && item.genres?.length) {
    parts.push(item.genres[0]);
  }

  return parts.join(' · ');
}

export function HomePage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [featured, setFeatured] = useState<UIContentItem[]>([]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [rows, setRows] = useState<HomeRowData[]>([]);
  const [progressByContent, setProgressByContent] = useState<Record<string, PlaybackProgress>>({});
  const [selectedItem, setSelectedItem] = useState<UIContentItem | null>(null);
  const [loading, setLoading] = useState(true);

  const activeHero = featured[heroIndex] ?? null;

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        const fetchSize = IS_TIZEN_TV ? 20 : 60;
        const [providersData, progressData, latestMovies, latestSeries, latestLive, topRatedMovies] =
          await Promise.all([
            storage.providers.getAll(),
            storage.progress.getAll(),
            storage.content.getAll({
              type: ['movie'],
              sortBy: 'createdAt',
              sortOrder: 'desc',
              pageSize: fetchSize,
            }),
            storage.content.getAll({
              type: ['series'],
              sortBy: 'createdAt',
              sortOrder: 'desc',
              pageSize: fetchSize,
            }),
            storage.content.getAll({
              type: ['live'],
              sortBy: 'createdAt',
              sortOrder: 'desc',
              pageSize: fetchSize,
            }),
            storage.content.getAll({
              type: ['movie'],
              sortBy: 'rating',
              sortOrder: 'desc',
              pageSize: IS_TIZEN_TV ? 20 : 30,
            }),
          ]);

        if (cancelled) return;

        const typedProviders = providersData as Provider[];
        const activeProfileId = getActiveProfileId();
        const typedProgress = (progressData as any[]).filter(
          (entry) => (entry.profileId || 'default') === activeProfileId
        ) as PlaybackProgress[];
        const enabledProviders = new Set(
          typedProviders.filter((provider) => provider.isEnabled !== false).map((provider) => provider.id)
        );
        const hideAdult = getParentalConfig().hideAdult;
        const isVisible = (item: UIContentItem) =>
          (enabledProviders.size === 0 || enabledProviders.has(item.providerId)) &&
          (!hideAdult || !isAdultItem(item));

        setProviders(typedProviders);

        const progressMap: Record<string, PlaybackProgress> = {};
        for (const entry of typedProgress) {
          const prev = progressMap[entry.contentId];
          if (!prev || (entry.position || 0) > (prev.position || 0)) {
            progressMap[entry.contentId] = entry;
          }
        }
        setProgressByContent(progressMap);

        const latestProgress = Object.values(progressMap)
          .filter(
            (entry: any) =>
              entry.percentage > 0 &&
              entry.percentage < 95 &&
              entry.contentType !== 'live'
          )
          .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
          .slice(0, 14);

        const progressContent = await Promise.all(
          latestProgress.map(async (entry: any) => {
            const found = await storage.content.getById(entry.contentId);
            const parentSeries = entry.seriesId ? await storage.content.getById(entry.seriesId) : null;
            const fallbackPoster = entry.poster || parentSeries?.poster || parentSeries?.backdrop;
            const epLabel =
              entry.seasonNumber || entry.episodeNumber
                ? `T${entry.seasonNumber || 1} E${entry.episodeNumber || 1}`
                : '';
            const isGenericTitle =
              !entry.title ||
              entry.title === 'Reproduciendo' ||
              entry.title === 'Continuar viendo';
            const fallbackName = !isGenericTitle
              ? entry.title
              : parentSeries?.name
                ? epLabel
                  ? `${parentSeries.name} · ${epLabel}`
                  : parentSeries.name
                : epLabel || 'Continuar viendo';
            if (found) {
              if (found.type === 'live') return null;
              return found.poster ? found : { ...found, poster: fallbackPoster };
            }
            if (entry.title || entry.streamUrl) {
              return {
                id: entry.contentId,
                providerId: entry.providerId || '',
                type: entry.contentType || 'movie',
                name: fallbackName,
                poster: fallbackPoster,
                streamUrl: entry.streamUrl,
                categories: [],
                genres: [],
                seasonNumber: entry.seasonNumber,
                episodeNumber: entry.episodeNumber,
                seriesId: entry.seriesId,
              } as UIContentItem;
            }
            return null;
          })
        );
        if (cancelled) return;

        const continueWatching = progressContent.filter(
          (item): item is UIContentItem => Boolean(item) && isVisible(item as UIContentItem)
        );

        const movies = (latestMovies.items as UIContentItem[]).filter(isVisible);
        const series = (latestSeries.items as UIContentItem[]).filter(isVisible);
        const live = (latestLive.items as UIContentItem[]).filter(isVisible);
        const topRated = (topRatedMovies.items as UIContentItem[]).filter(
          (item) => isVisible(item) && (item.rating || 0) >= 6.5
        );

        const heroPool = [...movies, ...series]
          .filter(hasArtwork)
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, HERO_LIMIT);
        setFeatured(heroPool);
        setHeroIndex(0);

        const recent = [...movies, ...series]
          .filter(hasArtwork)
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, ROW_LIMIT);

        const nextRows: HomeRowData[] = [];

        if (continueWatching.length > 0) {
          nextRows.push({
            key: 'continue',
            title: 'Continuar viendo',
            subtitle: 'Retoma justo donde lo dejaste',
            href: '/continue-watching',
            items: continueWatching,
          });
        }

        if (recent.length > 0) {
          nextRows.push({
            key: 'recent',
            title: 'Recién agregado',
            subtitle: 'Lo último que llegó a tu catálogo',
            items: recent,
          });
        }

        if (movies.length > 0) {
          nextRows.push({
            key: 'movies',
            title: 'Películas',
            subtitle: 'Estrenos y novedades para esta noche',
            href: '/movies',
            items: movies.slice(0, ROW_LIMIT),
          });
        }

        if (series.length > 0) {
          nextRows.push({
            key: 'series',
            title: 'Series',
            subtitle: 'Historias para maratonear',
            href: '/series',
            items: series.slice(0, ROW_LIMIT),
          });
        }

        if (live.length > 0) {
          nextRows.push({
            key: 'live',
            title: 'TV en vivo',
            subtitle: 'Tus canales, al instante',
            href: '/live',
            items: live.slice(0, ROW_LIMIT),
            variant: 'live',
          });
        }

        if (topRated.length >= 5) {
          nextRows.push({
            key: 'top-rated',
            title: 'Aclamadas',
            subtitle: 'Las mejor valoradas de tu catálogo',
            href: '/movies',
            items: topRated.slice(0, ROW_LIMIT),
          });
        }

        setRows(nextRows);
      } catch (err) {
        console.error('Error loading home data:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadData();
    const onProfileChange = () => loadData();
    window.addEventListener('streambox:profiles-change', onProfileChange);

    return () => {
      cancelled = true;
      window.removeEventListener('streambox:profiles-change', onProfileChange);
    };
  }, []);

  // Auto-advance the hero carousel, pausing while the user interacts with it.
  useEffect(() => {
    if (featured.length < 2 || heroPaused || selectedItem) return;

    const timer = window.setTimeout(() => {
      setHeroIndex((index) => (index + 1) % featured.length);
    }, 8000);

    return () => window.clearTimeout(timer);
  }, [featured, heroIndex, heroPaused, selectedItem]);

  const closeDetails = useCallback(() => setSelectedItem(null), []);

  if (loading) {
    return (
      <div className="home-page">
        <div className="home-skeleton">
          <div className="skeleton home-skeleton-hero" />
          <div className="home-skeleton-body">
            {[0, 1, 2].map((row) => (
              <div className="home-skeleton-row" key={row}>
                {Array.from({ length: 7 }).map((_, index) => (
                  <div className="skeleton home-skeleton-card" key={index} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (providers.length === 0) {
    return (
      <div className="home-page">
        <div className="home-empty">
          <span className="home-empty-logo">STREAMBOX</span>
          <h1>Tu cine empieza aquí</h1>
          <p>Agrega tu proveedor IPTV para disfrutar TV en vivo, películas y series en todas tus pantallas.</p>
          <div className="home-empty-actions">
            <Link to="/providers" className="home-btn home-btn--accent">
              + Agregar proveedor
            </Link>
            <Link to="/settings?tab=sync" className="home-btn home-btn--ghost">
              Vincular con QR
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="home-page">
        <div className="home-empty">
          <span className="home-empty-logo">STREAMBOX</span>
          <h1>Aún no hay contenido</h1>
          <p>Sincroniza tu proveedor para llenar el catálogo con películas, series y canales en vivo.</p>
          <div className="home-empty-actions">
            <Link to="/providers" className="home-btn home-btn--accent">
              Ir a proveedores
            </Link>
            <Link to="/settings" className="home-btn home-btn--ghost">
              Ajustes
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="home-page">
      {activeHero && (
        <section
          className="home-hero"
          aria-label="Contenido destacado"
          aria-roledescription="carrusel"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={() => setHeroPaused(false)}
        >
          <div className="home-hero-slides" aria-hidden="true">
            {featured.map((item, index) => (
              <div
                key={item.id}
                className={`home-hero-slide${index === heroIndex ? ' is-active' : ''}`}
              >
                <div
                  className="home-hero-backdrop"
                  style={{ backgroundImage: `url("${item.backdrop || item.poster}")` }}
                />
              </div>
            ))}
          </div>

          <div className="home-hero-inner">
            <div className="home-hero-copy" key={activeHero.id}>
              <span className="home-hero-eyebrow">Destacado</span>
              <h1 className="home-hero-title">{activeHero.name}</h1>

              <ItemMeta item={activeHero} />

              {activeHero.description && (
                <p className="home-hero-description">{activeHero.description}</p>
              )}

              <div className="home-hero-actions">
                <Link to={contentHref(activeHero)} className="home-btn home-btn--primary">
                  <PlayIcon size={18} />
                  {activeHero.type === 'series' ? 'Ver episodios' : 'Reproducir'}
                </Link>
                <button
                  type="button"
                  className="home-btn home-btn--ghost"
                  onClick={() => setSelectedItem(activeHero)}
                >
                  <InfoIcon size={18} />
                  Más información
                </button>
              </div>
            </div>

            {activeHero.poster && (
              <div className="home-hero-poster" key={`poster-${activeHero.id}`}>
                <PosterImage src={activeHero.poster} alt={activeHero.name} loading="eager" />
              </div>
            )}
          </div>

          {featured.length > 1 && (
            <div className="home-hero-dots" role="tablist" aria-label="Elegir destacado">
              {featured.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={index === heroIndex}
                  aria-label={`Ver ${item.name}`}
                  className={`home-hero-dot${index === heroIndex ? ' is-active' : ''}`}
                  onClick={() => setHeroIndex(index)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <div className={`home-rows${activeHero ? '' : ' home-rows--flush'}`}>
        {rows.map((row) => (
          <HomeRow key={row.key} row={row} progressByContent={progressByContent} />
        ))}
      </div>

      {selectedItem && <DetailsModal item={selectedItem} onClose={closeDetails} />}
    </div>
  );
}

function ItemMeta({ item }: { item: UIContentItem }) {
  return (
    <div className="home-hero-meta">
      {item.year && <span className="home-meta-chip">{item.year}</span>}
      {typeof item.rating === 'number' && item.rating > 0 && (
        <span className="home-meta-chip home-meta-chip--rating">
          <StarIcon size={13} filled />
          {item.rating.toFixed(1)}
        </span>
      )}
      {item.duration ? <span className="home-meta-chip">{formatDuration(item.duration)}</span> : null}
      {item.type === 'series' && item.episodeCount ? (
        <span className="home-meta-chip">{item.episodeCount} episodios</span>
      ) : null}
      {item.genres?.slice(0, 3).map((genre) => (
        <span key={genre} className="home-meta-chip home-meta-chip--genre">
          {genre}
        </span>
      ))}
    </div>
  );
}

const HomeRow = React.memo(function HomeRow({
  row,
  progressByContent,
}: {
  row: HomeRowData;
  progressByContent: Record<string, PlaybackProgress>;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const updateEdges = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 8,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8,
    });
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    updateEdges();
    el.addEventListener('scroll', updateEdges, { passive: true });

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateEdges);
      observer.observe(el);
    }
    window.addEventListener('resize', updateEdges);

    return () => {
      el.removeEventListener('scroll', updateEdges);
      window.removeEventListener('resize', updateEdges);
      observer?.disconnect();
    };
  }, [updateEdges, row.items.length]);

  const scrollRow = (direction: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(el.clientWidth * 0.82, 280),
      behavior: IS_TIZEN_TV ? 'auto' : 'smooth',
    });
  };

  return (
    <section className="home-section" aria-labelledby={`home-row-${row.key}`}>
      <header className="home-section-header">
        <div className="home-section-title-wrap">
          <h2 className="home-section-title" id={`home-row-${row.key}`}>
            {row.title}
          </h2>
          {row.subtitle && <p className="home-section-subtitle">{row.subtitle}</p>}
        </div>
        {row.href && (
          <Link to={row.href} className="home-section-link">
            Ver todo
            <ChevronRightIcon size={14} />
          </Link>
        )}
      </header>

      <div className="home-row">
        <button
          type="button"
          tabIndex={IS_TIZEN_TV ? -1 : 0}
          className="home-row-arrow home-row-arrow--left"
          onClick={() => scrollRow(-1)}
          disabled={edges.start}
          aria-label={`Desplazar ${row.title} a la izquierda`}
        >
          <ChevronLeftIcon size={20} />
        </button>

        <div className="home-row-track" ref={trackRef}>
          {row.items.map((item) => (
            <ContentCard
              key={item.id}
              item={item}
              progress={progressByContent[item.id]}
              variant={row.variant}
              showNewBadge={row.key !== 'recent'}
            />
          ))}
        </div>

        <button
          type="button"
          tabIndex={IS_TIZEN_TV ? -1 : 0}
          className="home-row-arrow home-row-arrow--right"
          onClick={() => scrollRow(1)}
          disabled={edges.end}
          aria-label={`Desplazar ${row.title} a la derecha`}
        >
          <ChevronRightIcon size={20} />
        </button>
      </div>
    </section>
  );
});

const ContentCard = React.memo(function ContentCard({
  item,
  progress,
  variant,
  showNewBadge = true,
}: {
  item: UIContentItem;
  progress?: PlaybackProgress;
  variant?: 'poster' | 'live';
  showNewBadge?: boolean;
}) {
  const isLive = variant === 'live' || item.type === 'live';
  const progressPercent =
    progress && progress.duration > 0
      ? Math.min(100, Math.max(0, (progress.position / progress.duration) * 100))
      : 0;
  const meta = buildCardMeta(item, progress);
  const showNew = showNewBadge && isNewItem(item);

  return (
    <Link
      to={contentHref(item)}
      className={`home-card${isLive ? ' home-card--live' : ''}`}
      aria-label={`${item.name}${item.type === 'series' ? ', ver episodios' : ', reproducir'}`}
    >
      <div className="home-card-poster">
        {isLive ? (
          <ChannelLogoImage
            src={item.logo || item.poster}
            alt=""
            className="home-card-img"
            loading="lazy"
          />
        ) : (
          <PosterImage src={item.poster} alt="" className="home-card-img" loading="lazy" />
        )}

        {isLive && <span className="home-badge home-badge--live">En vivo</span>}
        {!isLive && showNew && <span className="home-badge home-badge--new">Nuevo</span>}
        {!isLive && item.type === 'series' && item.episodeCount ? (
          <span className="home-badge home-badge--episodes">{item.episodeCount} eps</span>
        ) : null}

        {progressPercent > 0 && (
          <div className="home-card-progress" aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
        )}

        <span className="home-card-play" aria-hidden="true">
          <span>
            <PlayIcon size={18} />
          </span>
        </span>
      </div>

      <div className="home-card-body">
        <h3 className="home-card-title">{item.name}</h3>
        {meta && (
          <p className={`home-card-meta${progress ? ' home-card-meta--accent' : ''}`}>{meta}</p>
        )}
      </div>
    </Link>
  );
});

function DetailsModal({ item, onClose }: { item: UIContentItem; onClose: () => void }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.keyCode === 10009 || event.key === 'XF86Back') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const isSeries = item.type === 'series';

  return (
    <div
      className="home-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="home-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-details-title"
      >
        <button type="button" className="home-modal-close" onClick={onClose} aria-label="Cerrar">
          <CloseIcon size={20} />
        </button>

        <div className="home-modal-poster">
          <PosterImage src={item.poster} alt={item.name} loading="eager" />
        </div>

        <div className="home-modal-body">
          <span className="home-hero-eyebrow">{isSeries ? 'Serie' : 'Película'}</span>
          <h2 className="home-modal-title" id="home-details-title">
            {item.name}
          </h2>

          <ItemMeta item={item} />

          <p className="home-modal-description">
            {item.description || 'Sin descripción disponible por el momento.'}
          </p>

          <div className="home-modal-actions">
            <Link
              to={contentHref(item)}
              className="home-btn home-btn--primary"
              onClick={onClose}
            >
              <PlayIcon size={18} />
              {isSeries ? 'Ver episodios' : 'Reproducir'}
            </Link>
            <button type="button" className="home-btn home-btn--ghost" onClick={onClose}>
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HomePage;
