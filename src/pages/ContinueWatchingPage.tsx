// STREAMBOX - Continue Watching Page

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { UIContentItem, ContentType, PlaybackProgress } from '../models';
import { useTVMode } from '../hooks/useTVMode';
import { PosterImage } from '../components/ui/Image';

interface ProgressWithContent extends PlaybackProgress {
  content?: UIContentItem;
}

export function ContinueWatchingPage() {
  const { isTVMode } = useTVMode();
  const [items, setItems] = useState<ProgressWithContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterType, setFilterType] = useState<ContentType | 'all'>('all');

  useEffect(() => {
    loadContinueWatching();
  }, []);

  const loadContinueWatching = async () => {
    try {
      const [progressData, contentData] = await Promise.all([
        storage.progress.getAll(),
        storage.content.getAll({ pageSize: 1000 })
      ]);

      const contentMap = new Map(contentData.items.map(c => [c.id, c]));

      // Filter: progress > 0% and < 95% (not completed)
      const filtered = progressData
        .filter(p => p.percentage > 0 && p.percentage < 95)
        .map(p => ({
          ...p,
          content: contentMap.get(p.contentId)
        }))
        .filter(p => p.content) // Only items that still exist
        .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);

      setItems(filtered);
    } catch (err) {
      console.error('Error loading continue watching:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (progressId: string) => {
    try {
      await storage.progress.remove(progressId);
      setItems(prev => prev.filter(p => p.id !== progressId));
    } catch (err) {
      console.error('Error removing from continue watching:', err);
    }
  };

  const handleClearAll = async () => {
    if (!confirm('¿Limpiar todo el historial de "Continuar viendo"?')) return;
    try {
      // Remove all progress entries that are not completed
      for (const item of items) {
        if (item.percentage < 95) {
          await storage.progress.remove(item.id);
        }
      }
      setItems([]);
    } catch (err) {
      console.error('Error clearing continue watching:', err);
    }
  };

  const filteredItems = filterType === 'all' 
    ? items 
    : items.filter(i => i.content?.type === filterType);

  if (loading) {
    return <div style={styles.loading}>Cargando...</div>;
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>Continuar viendo</h1>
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
          {items.length > 0 && (
            <button style={styles.clearButton} onClick={handleClearAll}>
              Limpiar todo
            </button>
          )}
        </div>
      </header>

      {filteredItems.length === 0 ? (
        <div style={styles.emptyState}>
          <div style={styles.emptyIcon}>▶</div>
          <h2 style={styles.emptyTitle}>Nada por continuar</h2>
          <p style={styles.emptyText}>
            {items.length === 0 
              ? 'Empieza a ver contenido para que aparezca aquí' 
              : `No hay ${filterType === 'all' ? 'contenido' : filterType} en progreso`}
          </p>
          <Link to="/" style={styles.ctaButton}>
            Explorar contenido
          </Link>
        </div>
      ) : (
        <div style={viewMode === 'grid' ? styles.grid : styles.list} role="list">
          {filteredItems.map(item => (
            <ContinueWatchingCard 
              key={item.id} 
              item={item} 
              mode={viewMode}
              onRemove={() => handleRemove(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ContinueWatchingCard({ 
  item, 
  mode, 
  onRemove 
}: { 
  item: ProgressWithContent; 
  mode: 'grid' | 'list'; 
  onRemove: () => void; 
}) {
  const content = item.content!;
  const progressPercent = Math.round(item.percentage);
  const isLive = content.type === 'live';
  const isEpisode = content.type === 'episode';
  const playerPath = `/player/${content.type}/${content.id}`;

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const getResumeLabel = () => {
    if (isLive) return 'En vivo';
    if (isEpisode) return `Ep ${(content as any).episodeNumber || '?'}`;
    return formatTime(item.position);
  };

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
            
            <div style={styles.listProgressBar}>
              <div style={{ ...styles.progressFill, width: `${progressPercent}%` }} />
            </div>
            
            <span style={styles.listProgressLabel}>{progressPercent}%</span>
          </div>
          <div style={styles.listInfo}>
            <div style={styles.listHeader}>
              <h3 style={styles.listTitle}>{content.name}</h3>
              <button 
                style={styles.removeBtn}
                onClick={e => { e.preventDefault(); e.stopPropagation(); onRemove(); }}
                aria-label="Eliminar de continuar viendo"
              >×</button>
            </div>
            <p style={styles.listMeta}>
              {content.type === 'episode' && (content as any).seasonNumber && 
               `T{(content as any).seasonNumber} E{(content as any).episodeNumber} · `}
              {getResumeLabel()}
            </p>
            <p style={styles.listMeta}>
              {formatTime(item.position)} / {formatTime(item.duration)}
              {item.lastPlayedAt && ` · Hace ${getRelativeTime(item.lastPlayedAt)}`}
            </p>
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
          
          <div style={styles.gridProgressBar}>
            <div style={{ ...styles.progressFill, width: `${progressPercent}%` }} />
          </div>
          
          <span style={styles.gridProgressLabel}>{progressPercent}%</span>
          
          {isLive && <span style={styles.liveBadge}>EN VIVO</span>}
          
          <button 
            style={styles.removeBtn}
            onClick={e => { e.preventDefault(); e.stopPropagation(); onRemove(); }}
            aria-label="Eliminar de continuar viendo"
          >×</button>
        </div>
        <div style={styles.gridInfo}>
          <h3 style={styles.gridTitle}>{content.name}</h3>
          <p style={styles.gridMeta}>
            {content.type === 'episode' && (content as any).seasonNumber && 
             `T{(content as any).seasonNumber} E{(content as any).episodeNumber} · `}
            {getResumeLabel()}
          </p>
          <p style={styles.gridMetaSmall}>
            {formatTime(item.position)} / {formatTime(item.duration)}
          </p>
        </div>
      </article>
    </Link>
  );
}

function getRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes}m`;
  if (hours < 24) return `hace ${hours}h`;
  if (days < 7) return `hace ${days}d`;
  return `hace ${Math.floor(days / 7)} sem`;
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
    marginBottom: '1.5rem',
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
  clearButton: {
    padding: '0.5rem 1rem',
    background: 'transparent',
    color: '#f87171',
    border: '1px solid #f87171',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '0.85rem'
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
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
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
  gridProgressBar: {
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
  gridProgressLabel: {
    position: 'absolute',
    bottom: '8px',
    right: '8px',
    background: 'rgba(0,0,0,0.8)',
    color: '#fff',
    padding: '0.125rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.7rem',
    fontWeight: '600',
    zIndex: 10
  },
  liveBadge: {
    position: 'absolute',
    top: '8px',
    left: '8px',
    background: '#e50914',
    color: '#fff',
    padding: '0.125rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.6rem',
    fontWeight: '600',
    zIndex: 10
  },
  removeBtn: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    background: 'rgba(0,0,0,0.7)',
    border: 'none',
    color: '#fff',
    width: '28px',
    height: '28px',
    borderRadius: '50%',
    fontSize: '0.8rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    opacity: 0,
    transition: 'opacity 0.2s'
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
  gridMetaSmall: {
    fontSize: '0.7rem',
    color: '#888',
    margin: 0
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
  listProgressBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '4px',
    background: 'rgba(255,255,255,0.3)'
  },
  listProgressLabel: {
    position: 'absolute',
    bottom: '4px',
    right: '8px',
    background: 'rgba(0,0,0,0.8)',
    color: '#fff',
    padding: '0.125rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.7rem',
    fontWeight: '600'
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
  listMeta: {
    fontSize: '0.85rem',
    color: '#b3b3b3',
    margin: '0.25rem 0'
  },
  listMetaSmall: {
    fontSize: '0.75rem',
    color: '#888',
    margin: 0
  }
};

export default ContinueWatchingPage;