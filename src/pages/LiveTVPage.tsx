import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { storage } from '../services/storage';
import { UIContentItem, EPGProgram } from '../models';
import { ChannelLogoImage } from '../components/ui/Image';

function getEpgChannelId(channel: UIContentItem): string {
  return String(channel.metadata?.epgChannelId || channel.metadata?.tvgId || channel.id);
}

export function LiveTVPage() {
  const navigate = useNavigate();
  const [channels, setChannels] = useState<UIContentItem[]>([]);
  const [epg, setEpg] = useState<Map<string, EPGProgram[]>>(new Map());
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'guide'>('grid');
  const [visibleChannels, setVisibleChannels] = useState(120);

  useEffect(() => {
    loadData();
    const interval = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async () => {
    try {
      const [contentData, epgData] = await Promise.all([
        storage.content.getAll({ type: ['live'], pageSize: 5000 }),
        storage.epg.get()
      ]);

      setChannels(contentData.items);
      setVisibleChannels(120);
      
      if (epgData?.programs) {
        const epgMap = new Map<string, EPGProgram[]>();
        epgData.programs.forEach(p => {
          if (!epgMap.has(p.channelId)) epgMap.set(p.channelId, []);
          epgMap.get(p.channelId)!.push(p);
        });
        setEpg(epgMap);
      }
    } catch (err) {
      console.error('Error loading Live TV:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleChannelSelect = (channel: UIContentItem) => {
    navigate(`/player/live/${channel.id}`);
  };

  if (loading) {
    return <div style={styles.loading}>Cargando TV en vivo...</div>;
  }

  if (channels.length === 0) {
    return (
      <div style={styles.emptyState}>
        <h2>No hay canales disponibles</h2>
        <p>Agrega un proveedor con canales en vivo</p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>TV en vivo</h1>
        <div style={styles.viewToggle}>
          <button 
            style={{ ...styles.viewBtn, ...(viewMode === 'grid' ? styles.viewBtnActive : {}) }}
            onClick={() => setViewMode('grid')}
          >
            Cuadrícula
          </button>
          <button 
            style={{ ...styles.viewBtn, ...(viewMode === 'guide' ? styles.viewBtnActive : {}) }}
            onClick={() => setViewMode('guide')}
          >
            Guía EPG
          </button>
        </div>
      </header>

      {viewMode === 'grid' ? (
        <ChannelGrid 
          channels={channels.slice(0, visibleChannels)} 
          epg={epg}
          currentTime={currentTime}
          onSelect={handleChannelSelect}
        />
      ) : (
        <EPGGuide 
          channels={channels.slice(0, visibleChannels)} 
          epg={epg}
          currentTime={currentTime}
          onSelect={handleChannelSelect}
        />
      )}

      {visibleChannels < channels.length && (
        <div style={styles.loadMoreWrapper}>
          <button
            style={styles.loadMoreButton}
            onClick={() => setVisibleChannels(c => c + 120)}
          >
            Cargar más canales ({channels.length - visibleChannels} restantes)
          </button>
        </div>
      )}
    </div>
  );
}

function ChannelGrid({ 
  channels, 
  epg, 
  currentTime, 
  onSelect
}: {
  channels: UIContentItem[];
  epg: Map<string, EPGProgram[]>;
  currentTime: Date;
  onSelect: (c: UIContentItem) => void;
}) {
  return (
    <div style={styles.grid} role="list">
      {channels.map(channel => {
        const current = epg.get(getEpgChannelId(channel))?.find(p => p.start <= currentTime.getTime() && p.end > currentTime.getTime());
        const playerPath = `/player/live/${channel.id}`;
        
        return (
          <Link to={playerPath} style={styles.channelLink} key={channel.id}>
            <article style={styles.channelCard} role="listitem">
              <div style={styles.channelLogoWrapper}>
                <ChannelLogoImage
                  src={channel.logo}
                  alt={channel.name}
                  style={styles.channelLogo}
                  placeholder="LIVE"
                />
                
                {current && (
                  <div style={styles.currentProgram}>
                    <span style={styles.programTime}>
                      {formatTime(current.start)} - {formatTime(current.end)}
                    </span>
                    <span style={styles.programTitle}>{current.title}</span>
                  </div>
                )}
              </div>
              <div style={styles.channelInfo}>
                <h3 style={styles.channelName}>{channel.name}</h3>
                {channel.group && <span style={styles.channelGroup}>{channel.group}</span>}
              </div>
            </article>
          </Link>
        );
      })}
    </div>
  );
}

function EPGGuide({ channels, epg, currentTime, onSelect }: {
  channels: UIContentItem[];
  epg: Map<string, EPGProgram[]>;
  currentTime: Date;
  onSelect: (c: UIContentItem) => void;
}) {
  const now = currentTime.getTime();
  const dayStart = new Date(currentTime);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setHours(23, 59, 59, 999);
  
  // Generate time slots (30 min intervals)
  const timeSlots: Date[] = [];
  for (let t = dayStart.getTime(); t <= dayEnd.getTime(); t += 30 * 60 * 1000) {
    timeSlots.push(new Date(t));
  }

  const channelsWithPrograms = channels
    .map(channel => {
      const programs = epg.get(getEpgChannelId(channel)) || [];
      const todaysPrograms = programs.filter(p => 
        p.start < dayEnd.getTime() && p.end > dayStart.getTime()
      );
      return { channel, programs: todaysPrograms };
    })
    .filter(c => c.programs.length > 0);

  return (
    <div style={styles.guideContainer}>
      {/* Time header */}
      <div style={styles.guideTimeHeader}>
        <div style={styles.guideChannelHeader}>Canal</div>
        {timeSlots.map(slot => (
          <div key={slot.getTime()} style={styles.guideTimeSlot}>
            {formatTimeShort(slot)}
          </div>
        ))}
      </div>

      {/* Channel rows */}
      <div style={styles.guideRows} role="list">
        {channelsWithPrograms.map(({ channel, programs }) => (
          <div key={channel.id} style={styles.guideRow} role="listitem">
            <div style={styles.guideChannelCell}>
              <ChannelLogoImage
                src={channel.logo}
                alt={channel.name}
                style={styles.guideChannelLogo}
                placeholder="LIVE"
              />
              <span style={styles.guideChannelName}>{channel.name}</span>
            </div>
            <div style={styles.guideProgramsCell}>
              {programs.map(program => {
                const start = Math.max(program.start, dayStart.getTime());
                const end = Math.min(program.end, dayEnd.getTime());
                const left = ((start - dayStart.getTime()) / (dayEnd.getTime() - dayStart.getTime())) * 100;
                const width = ((end - start) / (dayEnd.getTime() - dayStart.getTime())) * 100;
                const isLive = program.start <= now && program.end > now;
                const playerPath = `/player/live/${channel.id}`;
                
                return (
                  <Link to={playerPath} style={styles.guideProgramLink} key={program.id}>
                    <div
                      style={{
                        ...styles.guideProgram,
                        left: `${left}%`,
                        width: `${width}%`,
                        ...(isLive ? styles.guideProgramLive : {})
                      }}
                    >
                      <span style={styles.guideProgramTime}>
                        {formatTime(program.start)}
                      </span>
                      <span style={styles.guideProgramTitle}>{program.title}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlayerOverlay({ channel, currentProgram, onClose }: {
  channel: UIContentItem;
  currentProgram: EPGProgram | null;
  onClose: () => void;
}) {
  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.playerPanel} onClick={e => e.stopPropagation()}>
        <header style={styles.playerHeader}>
          <div>
            {channel.logo && <img src={channel.logo} alt={channel.name} style={styles.playerChannelLogo} />}
            <div>
              <h3 style={styles.playerChannelName}>{channel.name}</h3>
              {currentProgram && (
                <p style={styles.playerProgram}>
                  {currentProgram.title} · {formatTime(currentProgram.start)} - {formatTime(currentProgram.end)}
                </p>
              )}
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>×</button>
        </header>
        
        <div style={styles.playerVideo}>
          <div style={styles.videoPlaceholder}>
            Reproduciendo: {channel.streamUrl || 'Sin URL'}
          </div>
        </div>
        
        <div style={styles.playerControls}>
          <button style={styles.controlBtn} title="Retroceder">◀◀</button>
          <button style={{ ...styles.controlBtn, ...styles.playBtn }} title="Pausar">❚❚</button>
          <button style={styles.controlBtn} title="Adelantar">▶▶</button>
          <div style={styles.volumeControl}>
            <span title="Volumen">♪</span>
            <input type="range" style={styles.volumeSlider} min="0" max="1" step="0.1" defaultValue="0.8" />
          </div>
          <button style={styles.controlBtn} title="Pantalla completa">⛶</button>
        </div>
      </div>
    </div>
  );
}

const formatTime = (ts: number) => new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const formatTimeShort = (d: Date) => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: '1.5rem',
    maxWidth: '100%',
    background: '#000',
    color: '#fff',
    minHeight: '100vh'
  },
  loading: {
    padding: '3rem',
    textAlign: 'center',
    color: '#b3b3b3'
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
  viewToggle: {
    display: 'flex',
    gap: '0.5rem',
    background: '#1e1e1e',
    padding: '0.25rem',
    borderRadius: '8px'
  },
  viewBtn: {
    padding: '0.5rem 1rem',
    background: 'transparent',
    border: 'none',
    color: '#b3b3b3',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.9rem'
  },
  viewBtnActive: {
    background: '#e50914',
    color: '#fff'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
    gap: '1rem'
  },
  channelCard: {
    background: '#141414',
    borderRadius: '12px',
    overflow: 'hidden',
    border: '1px solid #2a2a2a',
    transition: 'border-color 0.2s, transform 0.2s',
    cursor: 'pointer'
  },
  channelCardSelected: {
    border: '1px solid #e50914',
    transform: 'scale(1.02)',
    boxShadow: '0 0 20px rgba(229, 9, 20, 0.3)'
  },
  channelLogoWrapper: {
    position: 'relative',
    aspectRatio: '16/9',
    background: '#1e1e1e',
    overflow: 'hidden'
  },
  channelLogo: {
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    padding: '0.5rem'
  },
  channelLogoPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '3rem'
  },
  currentProgram: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
    padding: '0.75rem',
    fontSize: '0.75rem'
  },
  programTime: {
    display: 'block',
    color: '#b3b3b3',
    marginBottom: '0.25rem'
  },
  programTitle: {
    display: 'block',
    fontWeight: '500',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  channelInfo: {
    padding: '0.75rem'
  },
  channelName: {
    fontSize: '0.9rem',
    fontWeight: '500',
    margin: '0 0 0.25rem',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  channelGroup: {
    fontSize: '0.75rem',
    color: '#b3b3b3'
  },
  guideContainer: {
    overflow: 'auto',
    height: 'calc(100vh - 180px)'
  },
  guideTimeHeader: {
    display: 'grid',
    gridTemplateColumns: '160px repeat(48, 1fr)',
    position: 'sticky',
    top: 0,
    background: '#141414',
    borderBottom: '1px solid #2a2a2a',
    zIndex: 10
  },
  guideChannelHeader: {
    padding: '0.5rem',
    fontWeight: '600',
    borderRight: '1px solid #2a2a2a'
  },
  guideTimeSlot: {
    padding: '0.5rem 0',
    textAlign: 'center',
    fontSize: '0.7rem',
    color: '#b3b3b3',
    borderRight: '1px solid #2a2a2a',
    borderBottom: '1px solid #2a2a2a'
  },
  guideRows: {
    display: 'flex',
    flexDirection: 'column'
  },
  guideRow: {
    display: 'grid',
    gridTemplateColumns: '160px 1fr',
    borderBottom: '1px solid #2a2a2a',
    minHeight: '60px'
  },
  guideChannelCell: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    padding: '0.5rem',
    background: '#141414',
    borderRight: '1px solid #2a2a2a'
  },
  guideChannelLogo: {
    width: '40px',
    height: '24px',
    objectFit: 'contain'
  },
  guideChannelName: {
    fontSize: '0.85rem',
    fontWeight: '500',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  guideProgramsCell: {
    position: 'relative',
    height: '60px'
  },
  guideProgram: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    background: '#2a2a2a',
    borderRadius: '4px',
    margin: '2px 1px',
    padding: '0.25rem 0.5rem',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    cursor: 'pointer',
    transition: 'background 0.2s',
    overflow: 'hidden',
    border: '1px solid #333'
  },
  guideProgramLive: {
    background: '#e50914',
    border: '1px solid #ff4444',
    boxShadow: '0 0 8px rgba(229, 9, 20, 0.5)'
  },
  guideProgramTime: {
    fontSize: '0.65rem',
    color: '#b3b3b3',
    marginBottom: '0.125rem'
  },
  guideProgramTitle: {
    fontSize: '0.75rem',
    fontWeight: '500',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.9)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '1rem'
  },
  playerPanel: {
    background: '#141414',
    borderRadius: '12px',
    overflow: 'hidden',
    maxWidth: '900px',
    width: '100%',
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    border: '1px solid #2a2a2a'
  },
  playerHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1rem 1.5rem',
    borderBottom: '1px solid #2a2a2a'
  },
  playerChannelLogo: {
    width: '48px',
    height: '32px',
    objectFit: 'contain',
    marginRight: '1rem'
  },
  playerChannelName: {
    margin: 0,
    fontSize: '1.1rem'
  },
  playerProgram: {
    margin: 0,
    color: '#b3b3b3',
    fontSize: '0.9rem'
  },
  closeBtn: {
    background: 'transparent',
    border: 'none',
    color: '#b3b3b3',
    fontSize: '1.5rem',
    cursor: 'pointer',
    padding: '0.25rem'
  },
  playerVideo: {
    flex: 1,
    minHeight: '300px',
    background: '#000'
  },
  videoPlaceholder: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    color: '#b3b3b3',
    fontSize: '1.25rem'
  },
  playerControls: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1.5rem',
    padding: '1.5rem',
    borderTop: '1px solid #2a2a2a'
  },
  controlBtn: {
    background: '#2a2a2a',
    border: 'none',
    color: '#fff',
    width: '48px',
    height: '48px',
    borderRadius: '50%',
    fontSize: '1.25rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  playBtn: {
    background: '#e50914',
    width: '56px',
    height: '56px',
    fontSize: '1.5rem'
  },
  volumeControl: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem'
  },
  volumeSlider: {
    width: '100px',
    accentColor: '#e50914'
  },
  channelLink: {
    textDecoration: 'none',
    color: 'inherit',
    display: 'block'
  },
  guideProgramLink: {
    textDecoration: 'none',
    color: 'inherit',
    display: 'block',
    height: '100%'
  }
};

export default LiveTVPage;