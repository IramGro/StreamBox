import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { UIContentItem, Provider } from '../models';
import { PosterImage } from '../components/ui/Image';

interface HomePageProps {}

export function HomePage() {
  const [heroContent, setHeroContent] = useState<UIContentItem | null>(null);
  const [continueWatching, setContinueWatching] = useState<UIContentItem[]>([]);
  const [movies, setMovies] = useState<UIContentItem[]>([]);
  const [series, setSeries] = useState<UIContentItem[]>([]);
  const [liveChannels, setLiveChannels] = useState<UIContentItem[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [providersData, progressData, contentData] = await Promise.all([
        storage.providers.getAll(),
        storage.progress.getAll(),
        storage.content.getAll({ pageSize: 100 })
      ]);

      setProviders(providersData);

      const allContent = contentData.items;
      
      // Hero: featured movie/series (first movie with backdrop)
      const hero = allContent.find(c => c.type === 'movie' && c.backdrop) || allContent[0];
      setHeroContent(hero || null);

      // Continue watching: content with progress > 0 and < 95%
      const withProgress = allContent
        .filter(c => {
          const prog = progressData.find(p => p.contentId === c.id);
          return prog && prog.position > 0 && prog.position < prog.duration * 0.95;
        })
        .sort((a, b) => {
          const pa = progressData.find(p => p.contentId === a.id);
          const pb = progressData.find(p => p.contentId === b.id);
          return (pb?.updatedAt || 0) - (pa?.updatedAt || 0);
        })
        .slice(0, 10);
      setContinueWatching(withProgress);

      // Movies
      setMovies(allContent.filter(c => c.type === 'movie').slice(0, 20));

      // Series
      setSeries(allContent.filter(c => c.type === 'series').slice(0, 20));

      // Live channels
      setLiveChannels(allContent.filter(c => c.type === 'live').slice(0, 20));

    } catch (err) {
      console.error('Error loading home data:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.loadingRow}>Cargando contenido...</div>
      </div>
    );
  }

  if (providers.length === 0) {
    return (
      <div style={styles.container}>
        <div style={styles.emptyState}>
          <h1 style={styles.emptyTitle}>STREAMBOX</h1>
          <p style={styles.emptyText}>No hay proveedores configurados</p>
          <Link to="/providers" style={styles.ctaButton}>
            + Agregar proveedor
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Hero Banner */}
      {heroContent && (
        <section style={styles.hero} aria-label="Contenido destacado">
          <div style={styles.heroBg}>
            {heroContent.backdrop && (
              <img 
                src={heroContent.backdrop} 
                alt="" 
                style={styles.heroImage}
                loading="eager"
              />
            )}
            <div style={styles.heroOverlay} />
          </div>
          <div style={styles.heroContent}>
            <div style={styles.heroInfo}>
              <h1 style={styles.heroTitle}>{heroContent.name}</h1>
              {heroContent.description && (
                <p style={styles.heroDescription}>{heroContent.description}</p>
              )}
              <div style={styles.heroMeta}>
                {heroContent.year && <span>{heroContent.year}</span>}
                {heroContent.rating && <span>★ {heroContent.rating}/10</span>}
                {heroContent.genres?.slice(0, 3).map(g => (
                  <span key={g} style={styles.genreBadge}>{g}</span>
                ))}
              </div>
              <div style={styles.heroActions}>
                <button style={styles.playButton}>
                  Reproducir
                </button>
                <button style={styles.infoButton}>
                  Info
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Continue Watching */}
      {continueWatching.length > 0 && (
        <Section title="Continuar viendo" items={continueWatching} showProgress={true} />
      )}

      {/* Live TV */}
      {liveChannels.length > 0 && (
        <Section title="TV en vivo" items={liveChannels} />
      )}

      {/* Movies */}
      {movies.length > 0 && (
        <Section title="Películas" items={movies} />
      )}

      {/* Series */}
      {series.length > 0 && (
        <Section title="Series" items={series} />
      )}

      {/* Empty state for categories */}
      {continueWatching.length === 0 && liveChannels.length === 0 && movies.length === 0 && series.length === 0 && (
        <div style={styles.emptyState}>
          <p style={styles.emptyText}>No hay contenido disponible. Sincroniza tus proveedores.</p>
        </div>
      )}
    </div>
  );
}

// Section component for carousels
function Section({ 
  title, 
  items, 
  showProgress = false 
}: { 
  title: string; 
  items: UIContentItem[]; 
  showProgress?: boolean;
}) {
  return (
    <section style={styles.section} aria-labelledby={title.toLowerCase().replace(' ', '-')}>
      <header style={styles.sectionHeader}>
        <h2 style={styles.sectionTitle}>{title}</h2>
        <Link to={`/${title.toLowerCase().replace(' ', '-')}`} style={styles.seeAll}>
          Ver todo →
        </Link>
      </header>
      <div style={styles.carousel} role="list">
        {items.map(item => (
          <ContentCard key={item.id} item={item} showProgress={showProgress} />
        ))}
      </div>
    </section>
  );
}

// Content Card Component
function ContentCard({ item, showProgress }: { item: UIContentItem; showProgress?: boolean }) {
  const progress = showProgress ? (item as any).progress : undefined;
  const playerPath = `/player/${item.type}/${item.id}`;
  
  return (
    <Link to={playerPath} style={styles.cardLink}>
      <article style={styles.card} role="listitem">
        <div style={styles.posterWrapper}>
          <PosterImage
            src={item.poster}
            alt={item.name}
            style={styles.poster}
            loading="lazy"
            placeholder={item.type === 'live' ? 'LIVE' : item.type === 'movie' ? 'MOVIE' : 'TV'}
          />
          
          {showProgress && progress && (
            <div style={styles.progressBar}>
              <div style={{ ...styles.progressFill, width: `${progress}%` }} />
            </div>
          )}

          {item.type === 'live' && (
            <span style={styles.liveBadge}>EN VIVO</span>
          )}

          {item.type === 'series' && item.episodeCount && (
            <span style={styles.episodeBadge}>{item.episodeCount} eps</span>
          )}
        </div>
        <div style={styles.cardInfo}>
          <h3 style={styles.cardTitle}>{item.name}</h3>
          <p style={styles.cardMeta}>
            {item.year && `${item.year} · `}
            {item.genres?.[0] || item.type}
          </p>
        </div>
      </article>
    </Link>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    background: '#000',
    color: '#fff',
    overflowX: 'hidden'
  },
  loadingRow: {
    padding: '2rem',
    textAlign: 'center',
    color: '#b3b3b3'
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
    textAlign: 'center',
    padding: '2rem'
  },
  emptyTitle: {
    fontSize: '3rem',
    marginBottom: '1rem',
    background: 'linear-gradient(90deg, #e50914, #ff4444)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent'
  },
  emptyText: {
    color: '#b3b3b3',
    marginBottom: '2rem',
    fontSize: '1.1rem'
  },
  ctaButton: {
    display: 'inline-block',
    padding: '1rem 2rem',
    background: '#e50914',
    color: '#fff',
    borderRadius: '4px',
    textDecoration: 'none',
    fontWeight: '600',
    fontSize: '1.1rem'
  },
  hero: {
    position: 'relative',
    height: '60vh',
    minHeight: '400px',
    maxHeight: '600px',
    display: 'flex',
    alignItems: 'flex-end',
    marginBottom: '2rem'
  },
  heroBg: {
    position: 'absolute',
    inset: 0,
    zIndex: 0
  },
  heroImage: {
    width: '100%',
    height: '100%',
    objectFit: 'cover'
  },
  heroOverlay: {
    position: 'absolute',
    inset: 0,
    background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.3) 60%, transparent 100%)'
  },
  heroContent: {
    position: 'relative',
    zIndex: 1,
    width: '100%',
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '0 2rem 4rem'
  },
  heroInfo: {
    maxWidth: '600px'
  },
  heroTitle: {
    fontSize: 'clamp(2rem, 5vw, 4rem)',
    fontWeight: '700',
    margin: '0 0 1rem',
    lineHeight: 1.1,
    textShadow: '0 2px 8px rgba(0,0,0,0.5)'
  },
  heroDescription: {
    fontSize: '1.25rem',
    color: '#e5e5e5',
    margin: '0 0 1.5rem',
    lineHeight: 1.5,
    maxWidth: '500px'
  },
  heroMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.75rem',
    marginBottom: '1.5rem',
    fontSize: '1rem',
    color: '#b3b3b3'
  },
  genreBadge: {
    background: '#2a2a2a',
    padding: '0.25rem 0.75rem',
    borderRadius: '4px',
    fontSize: '0.875rem'
  },
  heroActions: {
    display: 'flex',
    gap: '1rem'
  },
  playButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.75rem 1.5rem',
    background: '#fff',
    color: '#000',
    border: 'none',
    borderRadius: '4px',
    fontSize: '1.1rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  infoButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.75rem 1.5rem',
    background: 'rgba(255,255,255,0.2)',
    color: '#fff',
    border: '1px solid rgba(255,255,255,0.3)',
    borderRadius: '4px',
    fontSize: '1.1rem',
    fontWeight: '600',
    cursor: 'pointer'
  },
  section: {
    padding: '0 1.5rem 2.5rem',
    maxWidth: '100%'
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '1rem'
  },
  sectionTitle: {
    fontSize: '1.5rem',
    fontWeight: '600',
    margin: 0
  },
  seeAll: {
    color: '#b3b3b3',
    textDecoration: 'none',
    fontSize: '0.9rem'
  },
  carousel: {
    display: 'flex',
    gap: '1rem',
    overflowX: 'auto',
    scrollbarWidth: 'none',
    paddingBottom: '1rem',
    WebkitOverflowScrolling: 'touch'
  },
  cardLink: {
    textDecoration: 'none',
    color: 'inherit',
    flexShrink: 0
  },
  card: {
    width: '160px',
    transition: 'transform 0.2s',
    cursor: 'pointer'
  },
  posterWrapper: {
    position: 'relative',
    borderRadius: '8px',
    overflow: 'hidden',
    aspectRatio: '2/3',
    background: '#1e1e1e'
  },
  poster: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transition: 'transform 0.3s'
  },
  posterPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '3rem'
  },
  progressBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '4px',
    background: 'rgba(255,255,255,0.3)'
  },
  progressFill: {
    height: '100%',
    background: '#e50914',
    borderRadius: '0 0 8px 8px',
    transition: 'width 0.3s'
  },
  liveBadge: {
    position: 'absolute',
    top: '8px',
    left: '8px',
    background: '#e50914',
    color: '#fff',
    padding: '0.25rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.7rem',
    fontWeight: '600'
  },
  episodeBadge: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    background: 'rgba(0,0,0,0.8)',
    color: '#fff',
    padding: '0.25rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.7rem'
  },
  cardInfo: {
    padding: '0.75rem 0.25rem 0'
  },
  cardTitle: {
    fontSize: '0.9rem',
    fontWeight: '500',
    margin: '0 0 0.25rem',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  cardMeta: {
    fontSize: '0.75rem',
    color: '#b3b3b3',
    margin: 0,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  }
};

export default HomePage;