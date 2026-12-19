import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { storage } from '../services/storage';
import { filterParentalItems } from '../services/parental';
import { getActiveProfileId } from '../services/profiles';
import { scheduleCloudPush } from '../services/syncCloud';
import { UIContentItem, EPGProgram } from '../models';
import { Player } from '../player/Player';
import { ChannelLogoImage } from '../components/ui/Image';
import {
  CalendarIcon,
  ChevronDownIcon,
  CloseIcon,
  FilterIcon,
  GridIcon,
  LiveTvIcon,
  PlayIcon,
  SearchIcon,
} from '../components/ui/Icons';
import '../styles/catalog.css';

const IS_TIZEN_TV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
const PAGE_SIZE = IS_TIZEN_TV ? 24 : 120;
const RECENT_LIVE_KEY = 'streambox_recent_live_v1';
const LIVE_STATE_KEY = 'streambox_live_state_v1';

function loadSavedLiveState(): { channelId?: string; selectedGroup?: string; visibleChannels?: number } {
  try {
    const raw = sessionStorage.getItem(LIVE_STATE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLiveState(patch: { channelId?: string; selectedGroup?: string; visibleChannels?: number }) {
  try {
    const prev = loadSavedLiveState();
    sessionStorage.setItem(LIVE_STATE_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // ignore
  }
}

function loadRecentLiveIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_LIVE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

function recordRecentLiveId(id: string): string[] {
  const prev = loadRecentLiveIds();
  const next = [id, ...prev.filter((x) => x !== id)].slice(0, 12);
  try {
    localStorage.setItem(RECENT_LIVE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function getEpgChannelId(channel: UIContentItem): string {
  return String(channel.metadata?.epgChannelId || channel.metadata?.tvgId || channel.id);
}

function getCurrentProgram(
  channel: UIContentItem,
  epg: Map<string, EPGProgram[]>,
  now: number
): EPGProgram | null {
  return (
    epg
      .get(getEpgChannelId(channel))
      ?.find((program) => program.start <= now && program.end > now) || null
  );
}

function programProgress(program: EPGProgram, now: number): number {
  const span = program.end - program.start;
  if (span <= 0) return 0;
  return Math.min(100, Math.max(0, ((now - program.start) / span) * 100));
}

export function LiveTVPage() {
  const navigate = useNavigate();
  const [channels, setChannels] = useState<UIContentItem[]>([]);
  const [epg, setEpg] = useState<Map<string, EPGProgram[]>>(new Map());
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'split' | 'grid' | 'guide'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 900 ? 'split' : 'grid'
  );
  const savedState = useRef(loadSavedLiveState());
  const [previewChannel, setPreviewChannel] = useState<UIContentItem | null>(null);
  const [visibleChannels, setVisibleChannels] = useState<number>(
    () => savedState.current.visibleChannels || PAGE_SIZE
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>(
    () => savedState.current.selectedGroup || 'all'
  );
  const isFirstFilterRender = useRef(true);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentLiveIds());

  useEffect(() => {
    loadData();
    const interval = setInterval(() => setCurrentTime(new Date()), 60000);
    const onProfileChange = () => loadData();
    window.addEventListener('streambox:profiles-change', onProfileChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener('streambox:profiles-change', onProfileChange);
    };
  }, []);

  const loadData = async () => {
    try {
      const [contentData, epgData, favData] = await Promise.all([
        storage.content.getAll({ type: ['live'], pageSize: 5000 }),
        storage.epg.get(),
        storage.favorites.getAll(),
      ]);

      const profileId = getActiveProfileId();
      setChannels(filterParentalItems(contentData.items));
      setFavoriteIds(
        new Set(
          favData
            .filter((f: any) => (f.profileId || 'default') === profileId)
            .map((f) => f.contentId)
        )
      );

      if (epgData?.programs) {
        const epgMap = new Map<string, EPGProgram[]>();
        epgData.programs.forEach((program) => {
          if (!epgMap.has(program.channelId)) epgMap.set(program.channelId, []);
          epgMap.get(program.channelId)!.push(program);
        });
        setEpg(epgMap);
      }
    } catch (err) {
      console.error('Error loading Live TV:', err);
    } finally {
      setLoading(false);
    }
  };

function isEventText(text?: string): boolean {
  if (!text) return false;
  return /\b(eventos?|events?|ppv)\b/i.test(text);
}

function isLatinoText(text?: string): boolean {
  if (!text) return false;
  return /\b(latino|latinos|lat|mx|mex|mexico|méxico|es|esp|español|espanol|latam)\b/i.test(text);
}

function eventPriority(group?: string, name?: string): number {
  const isEv = isEventText(group) || isEventText(name);
  if (!isEv) return 0;
  const isLat = isLatinoText(group) || isLatinoText(name);
  return isLat ? 2 : 1;
}

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    channels.forEach((channel) => {
      if (channel.group) counts.set(channel.group, (counts.get(channel.group) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => {
        const aEv = eventPriority(a[0]);
        const bEv = eventPriority(b[0]);
        if (aEv !== bEv) return bEv - aEv;
        return b[1] - a[1] || a[0].localeCompare(b[0]);
      })
      .map(([name, count]) => ({ name, count }));
  }, [channels]);

  const topGroups = useMemo(() => groups.slice(0, IS_TIZEN_TV ? 12 : 8), [groups]);

  const toggleFavorite = async (channel: UIContentItem) => {
    const isFav = favoriteIds.has(channel.id);
    const next = new Set(favoriteIds);
    if (isFav) next.delete(channel.id);
    else next.add(channel.id);
    setFavoriteIds(next);

    try {
      const profileId = getActiveProfileId();
      if (isFav) {
        await storage.favorites.remove(channel.id, profileId);
      } else {
        await storage.favorites.add({
          id: `fav_${profileId}_${channel.id}`,
          contentId: channel.id,
          providerId: channel.providerId,
          contentType: 'live',
          addedAt: Date.now(),
          profileId,
        } as any);
      }
      scheduleCloudPush();
    } catch (err) {
      console.error('Error toggling live favorite:', err);
    }
  };

  const handleOpenChannel = (channelId: string) => {
    setRecentIds(recordRecentLiveId(channelId));
  };

  const filteredChannels = useMemo(() => {
    let result = channels;

    if (selectedGroup === '__favorites__') {
      result = result.filter((channel) => favoriteIds.has(channel.id));
    } else if (selectedGroup === '__recent__') {
      const recentSet = new Set(recentIds);
      result = result
        .filter((channel) => recentSet.has(channel.id))
        .sort((a, b) => recentIds.indexOf(a.id) - recentIds.indexOf(b.id));
    } else if (selectedGroup !== 'all') {
      result = result.filter((channel) => channel.group === selectedGroup);
    }

    const query = searchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter(
        (channel) =>
          channel.name.toLowerCase().includes(query) ||
          channel.group?.toLowerCase().includes(query)
      );
    }

    // Float "Eventos Latinos" first, then other "Eventos", then favorite channels, in default view
    if (selectedGroup === 'all') {
      result = [...result].sort((a, b) => {
        const aEv = eventPriority(a.group, a.name);
        const bEv = eventPriority(b.group, b.name);
        if (aEv !== bEv) return bEv - aEv;
        const aFav = favoriteIds.has(a.id) ? 1 : 0;
        const bFav = favoriteIds.has(b.id) ? 1 : 0;
        return bFav - aFav;
      });
    }

    return result;
  }, [channels, selectedGroup, searchQuery, favoriteIds, recentIds]);

  useEffect(() => {
    if (isFirstFilterRender.current) {
      isFirstFilterRender.current = false;
      return;
    }
    setVisibleChannels(PAGE_SIZE);
    saveLiveState({ selectedGroup, visibleChannels: PAGE_SIZE });
  }, [selectedGroup, searchQuery]);

  useEffect(() => {
    saveLiveState({ visibleChannels });
  }, [visibleChannels]);

  const featuredChannels = useMemo(
    () => channels.filter((channel) => channel.logo).slice(0, 6),
    [channels]
  );

  const now = currentTime.getTime();

  const liveNowCount = useMemo(
    () => channels.filter((channel) => getCurrentProgram(channel, epg, now)).length,
    [channels, epg, now]
  );

  const programCount = useMemo(() => {
    let total = 0;
    epg.forEach((programs) => {
      total += programs.length;
    });
    return total;
  }, [epg]);

  const totalPages = Math.max(1, Math.ceil(filteredChannels.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(0, Math.floor((visibleChannels - 1) / PAGE_SIZE)), totalPages - 1);
  const visibleChannelsSlice = IS_TIZEN_TV
    ? filteredChannels.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
    : filteredChannels.slice(0, visibleChannels);

  // Restore last selected channel (or auto-select first) when entering split mode
  useEffect(() => {
    if (viewMode === 'split' && !previewChannel && filteredChannels.length > 0) {
      const savedId = savedState.current.channelId;
      const restored = savedId ? filteredChannels.find((c) => c.id === savedId) : null;
      const target = restored || filteredChannels[0];
      setPreviewChannel(target);
      if (restored) {
        window.requestAnimationFrame(() => {
          const activeEl = document.querySelector<HTMLElement>('.live-split-item.is-active .live-split-item-btn');
          activeEl?.scrollIntoView({ block: 'center', behavior: 'auto' });
          if (IS_TIZEN_TV) activeEl?.focus();
        });
      }
    }
  }, [viewMode, previewChannel, filteredChannels]);

  const handleSelectSplitChannel = (channel: UIContentItem) => {
    handleOpenChannel(channel.id);
    saveLiveState({ channelId: channel.id, selectedGroup, visibleChannels });
    if (previewChannel?.id === channel.id) {
      navigate(`/player/live/${channel.id}`);
    } else {
      setPreviewChannel(channel);
    }
  };

  if (loading) {
    return (
      <div className="catalog-page">
        <div className="catalog-skeleton">
          <div className="skeleton catalog-skeleton-hero" />
          <div className="skeleton catalog-skeleton-toolbar" />
          <div className="live-skeleton-grid">
            {Array.from({ length: 12 }).map((_, index) => (
              <div className="skeleton live-skeleton-card" key={index} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (channels.length === 0) {
    return (
      <div className="catalog-page">
        <div className="catalog-empty catalog-empty--page">
          <div className="catalog-empty-icon">
            <LiveTvIcon size={30} />
          </div>
          <h2>No hay canales disponibles</h2>
          <p>Agrega un proveedor con canales en vivo para empezar a ver TV.</p>
          <Link to="/providers" className="catalog-reset-btn">
            Ir a proveedores
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-page">
      <section className="catalog-hero live-hero" aria-labelledby="live-title">
        <div className="catalog-hero-inner">
          <div className="catalog-hero-copy">
            <span className="catalog-eyebrow">
              <span className="catalog-live-dot" />
              En directo
            </span>
            <h1 className="catalog-title" id="live-title">
              TV en vivo
            </h1>
            <p className="catalog-subtitle">
              Tus canales favoritos al instante, con guía de programación para que nunca te
              pierdas lo que está al aire.
            </p>
            <div className="catalog-hero-stats">
              <span className="catalog-hero-stat">
                <strong>{channels.length.toLocaleString('es-ES')}</strong> canales
              </span>
              {groups.length > 0 && (
                <span className="catalog-hero-stat">
                  <strong>{groups.length}</strong> grupos
                </span>
              )}
              {liveNowCount > 0 && (
                <span className="catalog-hero-stat catalog-hero-stat--accent">
                  <strong>{liveNowCount}</strong> al aire ahora
                </span>
              )}
            </div>
          </div>

          {featuredChannels.length > 0 && (
            <div className="live-hero-wall" aria-label="Canales destacados">
              {featuredChannels.map((channel) => (
                <div className="live-hero-tile" key={channel.id}>
                  <span className="live-hero-tile-dot" />
                  <ChannelLogoImage
                    src={channel.logo}
                    alt={channel.name}
                    placeholder="LIVE"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="catalog-body">
        <div className="catalog-toolbar" role="search">
          <div className="catalog-toolbar-main">
            <span className="catalog-results" style={{ marginLeft: 0 }} aria-live="polite">
              <strong>{filteredChannels.length.toLocaleString('es-ES')}</strong> canales
            </span>

            <div className="catalog-view" role="group" aria-label="Modo de vista">
              <button
                type="button"
                className={`catalog-view-btn${viewMode === 'split' ? ' is-active' : ''}`}
                aria-label="Vista TV con mini reproductor"
                aria-pressed={viewMode === 'split'}
                onClick={() => setViewMode('split')}
              >
                <LiveTvIcon size={15} />
                <span>Vista TV</span>
              </button>
              <button
                type="button"
                className={`catalog-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
                aria-label="Cuadrícula"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
              >
                <GridIcon size={15} />
                <span>Cuadrícula</span>
              </button>
              <button
                type="button"
                className={`catalog-view-btn${viewMode === 'guide' ? ' is-active' : ''}`}
                aria-label="Guía EPG"
                aria-pressed={viewMode === 'guide'}
                onClick={() => setViewMode('guide')}
              >
                <CalendarIcon size={15} />
                <span>Guía EPG</span>
              </button>
            </div>
          </div>

          <div className="catalog-toolbar-filters">
            {!IS_TIZEN_TV && groups.length > 0 && (
              <label className="catalog-select">
                <FilterIcon size={14} className="catalog-select-icon" />
                <select
                  value={selectedGroup}
                  onChange={(event) => setSelectedGroup(event.target.value)}
                  aria-label="Filtrar por grupo"
                >
                  <option value="all">Todos los grupos</option>
                  {groups.map((group) => (
                    <option key={group.name} value={group.name}>
                      {group.name} ({group.count})
                    </option>
                  ))}
                </select>
                <ChevronDownIcon size={14} className="catalog-select-chevron" />
              </label>
            )}

            <span className="catalog-results" aria-live="polite">
              <strong>{filteredChannels.length.toLocaleString('es-ES')}</strong> canales
            </span>
          </div>

          {topGroups.length > 0 && (
            <div className="catalog-chips" role="group" aria-label="Filtrar por grupo">
              <button
                type="button"
                className={`catalog-chip${selectedGroup === 'all' ? ' is-active' : ''}`}
                aria-pressed={selectedGroup === 'all'}
                onClick={() => setSelectedGroup('all')}
              >
                Todos
              </button>
              <button
                type="button"
                className={`catalog-chip${selectedGroup === '__favorites__' ? ' is-active' : ''}`}
                aria-pressed={selectedGroup === '__favorites__'}
                onClick={() => setSelectedGroup('__favorites__')}
              >
                ♥ Favoritos
              </button>
              {recentIds.length > 0 && (
                <button
                  type="button"
                  className={`catalog-chip${selectedGroup === '__recent__' ? ' is-active' : ''}`}
                  aria-pressed={selectedGroup === '__recent__'}
                  onClick={() => setSelectedGroup('__recent__')}
                >
                  ⏱ Recientes
                </button>
              )}
              {topGroups.map((group) => (
                <button
                  type="button"
                  key={group.name}
                  className={`catalog-chip${selectedGroup === group.name ? ' is-active' : ''}`}
                  aria-pressed={selectedGroup === group.name}
                  onClick={() => setSelectedGroup(group.name)}
                >
                  {group.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredChannels.length === 0 ? (
          <div className="catalog-empty">
            <div className="catalog-empty-icon">
              <SearchIcon size={28} />
            </div>
            <h2>No encontramos canales con esos filtros</h2>
            <p>Prueba con otra búsqueda o vuelve a ver todos los canales disponibles.</p>
            <button
              type="button"
              className="catalog-reset-btn"
              onClick={() => {
                setSearchQuery('');
                setSelectedGroup('all');
              }}
            >
              Limpiar filtros
            </button>
          </div>
        ) : viewMode === 'split' ? (
          <div className="live-split">
            <div className="live-split-list" role="list" aria-label="Lista de canales">
              {visibleChannelsSlice.map((channel) => {
                const isActive = previewChannel?.id === channel.id;
                const isFav = favoriteIds.has(channel.id);
                return (
                  <div
                    key={channel.id}
                    className={`live-split-item${isActive ? ' is-active' : ''}`}
                    role="listitem"
                  >
                    <button
                      type="button"
                      className="live-split-item-btn"
                      onClick={() => handleSelectSplitChannel(channel)}
                    >
                      <div className="live-split-logo">
                        <ChannelLogoImage src={channel.logo} alt="" loading="lazy" />
                      </div>
                      <div className="live-split-info">
                        <strong>{channel.name}</strong>
                        <span>{channel.group || 'TV en vivo'}</span>
                      </div>
                      {isActive && <span className="live-split-badge">EN VIVO</span>}
                    </button>
                    <button
                      type="button"
                      className={`live-fav-btn${isFav ? ' is-active' : ''}`}
                      onClick={() => toggleFavorite(channel)}
                      aria-label={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                    >
                      {isFav ? '♥' : '♡'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="live-split-player">
              {previewChannel && previewChannel.streamUrl ? (
                <>
                  <div className="live-split-video">
                    <Player
                      key={previewChannel.id}
                      source={{
                        url: previewChannel.streamUrl,
                        type: previewChannel.streamUrl.includes('.m3u8') ? 'hls' : 'mp4',
                      }}
                      content={previewChannel}
                      autoPlay={true}
                      isMiniPreview={true}
                    />
                  </div>
                  <div className="live-split-player-bar">
                    <div>
                      <h3 className="live-split-player-title">{previewChannel.name}</h3>
                      <p className="live-split-player-meta">
                        {previewChannel.group || 'TV en vivo'} · Presiona OK de nuevo en el canal o aquí para pantalla completa
                      </p>
                    </div>
                    <Link
                      to={`/player/live/${previewChannel.id}`}
                      className="catalog-btn catalog-btn--primary"
                    >
                      <PlayIcon size={15} />
                      Pantalla completa
                    </Link>
                  </div>
                </>
              ) : (
                <div className="live-split-placeholder">
                  <LiveTvIcon size={40} />
                  <p>Selecciona un canal de la lista para verlo aquí</p>
                </div>
              )}
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="live-grid" role="list">
            {visibleChannelsSlice.map((channel) => (
              <ChannelCard
                channel={channel}
                epg={epg}
                now={now}
                isFav={favoriteIds.has(channel.id)}
                onToggleFav={() => toggleFavorite(channel)}
                onOpen={() => handleOpenChannel(channel.id)}
                key={channel.id}
              />
            ))}
          </div>
        ) : (
          <EPGGuide channels={visibleChannelsSlice} epg={epg} currentTime={currentTime} />
        )}

        {filteredChannels.length > 0 && (
          IS_TIZEN_TV ? (
            totalPages > 1 && (
              <div className="catalog-loadmore" style={{ flexDirection: 'row', gap: '1rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="catalog-loadmore-btn"
                  disabled={currentPage === 0}
                  onClick={() => {
                    setVisibleChannels(Math.max(PAGE_SIZE, currentPage * PAGE_SIZE));
                    window.scrollTo(0, 0);
                  }}
                >
                  ← Anterior
                </button>
                <span className="catalog-loadmore-hint">
                  Página {currentPage + 1} de {totalPages}
                </span>
                <button
                  type="button"
                  className="catalog-loadmore-btn"
                  disabled={currentPage >= totalPages - 1}
                  onClick={() => {
                    setVisibleChannels((currentPage + 2) * PAGE_SIZE);
                    window.scrollTo(0, 0);
                  }}
                >
                  Siguiente →
                </button>
              </div>
            )
          ) : (
            visibleChannels < filteredChannels.length && (
              <div className="catalog-loadmore">
                <button
                  type="button"
                  className="catalog-loadmore-btn"
                  onClick={() => setVisibleChannels((count) => count + PAGE_SIZE)}
                >
                  Cargar más canales
                  <ChevronDownIcon size={16} />
                </button>
                <span className="catalog-loadmore-hint">
                  Quedan {(filteredChannels.length - visibleChannels).toLocaleString('es-ES')} por
                  descubrir
                </span>
              </div>
            )
          )
        )}

        {programCount === 0 && viewMode === 'grid' && (
          <p className="live-epg-hint">
            La guía de programación aún no está disponible para tu proveedor.
          </p>
        )}
      </div>
    </div>
  );
}

function ChannelCard({
  channel,
  epg,
  now,
  isFav,
  onToggleFav,
  onOpen,
}: {
  channel: UIContentItem;
  epg: Map<string, EPGProgram[]>;
  now: number;
  isFav: boolean;
  onToggleFav: () => void;
  onOpen: () => void;
}) {
  const current = getCurrentProgram(channel, epg, now);
  const progress = current ? programProgress(current, now) : 0;

  return (
    <Link
      to={`/player/live/${channel.id}`}
      className="live-card"
      role="listitem"
      aria-label={`Ver ${channel.name} en vivo`}
      onClick={onOpen}
    >
      <div className="live-card-frame">
        <ChannelLogoImage
          src={channel.logo}
          alt={channel.name}
          className="live-card-logo"
          placeholder="LIVE"
          style={{ padding: 'clamp(10px, 2vw, 22px) clamp(12px, 2.4vw, 26px) clamp(18px, 3vw, 30px)' }}
        />

        <span className="live-card-live">En vivo</span>

        <button
          type="button"
          className={`catalog-fav-btn${isFav ? ' is-active' : ''}`}
          style={{ top: '8px', right: '8px', bottom: 'auto' }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleFav();
          }}
          aria-label={isFav ? 'Quitar canal de favoritos' : 'Agregar canal a favoritos'}
          aria-pressed={isFav}
        >
          {isFav ? '♥' : '♡'}
        </button>

        <span className="live-card-play" aria-hidden="true">
          <PlayIcon size={16} />
        </span>

        {current && (
          <>
            <div className="live-card-now">
              <span className="live-card-now-time">
                {formatTime(current.start)} - {formatTime(current.end)}
              </span>
              <span className="live-card-now-title">{current.title}</span>
            </div>
            <div className="live-card-progress" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
          </>
        )}
      </div>

      <div className="live-card-body">
        <h3 className="live-card-name">{channel.name}</h3>
        {channel.group && <span className="live-card-group">{channel.group}</span>}
      </div>
    </Link>
  );
}

function EPGGuide({
  channels,
  epg,
  currentTime,
}: {
  channels: UIContentItem[];
  epg: Map<string, EPGProgram[]>;
  currentTime: Date;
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
    .map((channel) => {
      const programs = epg.get(getEpgChannelId(channel)) || [];
      const todaysPrograms = programs.filter(
        (program) => program.start < dayEnd.getTime() && program.end > dayStart.getTime()
      );
      return { channel, programs: todaysPrograms };
    })
    .filter((entry) => entry.programs.length > 0);

  const daySpan = dayEnd.getTime() - dayStart.getTime();
  const nowPercent = Math.min(100, Math.max(0, ((now - dayStart.getTime()) / daySpan) * 100));
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || channelsWithPrograms.length === 0) return;
    const channelColumn = 190;
    const target =
      (nowPercent / 100) * el.scrollWidth - (el.clientWidth + channelColumn) / 2;
    el.scrollLeft = Math.max(0, target);
    // Only center on "now" when the guide opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (channelsWithPrograms.length === 0) {
    return (
      <div className="live-guide-empty">
        <h3>Sin programación EPG disponible</h3>
        <p>
          Tu proveedor no envió la guía de programación para estos canales. Puedes seguir
          viéndolos desde la vista de cuadrícula.
        </p>
      </div>
    );
  }

  return (
    <div className="live-guide-shell">
      <div className="live-guide-scroll" ref={scrollRef}>
        <div className="live-guide-inner">
          <div className="live-guide-head">
            <div className="live-guide-channel-head">Canal</div>
            <div className="live-guide-times">
              {timeSlots.map((slot) => (
                <div key={slot.getTime()} className="live-guide-time">
                  {formatTime(slot.getTime())}
                </div>
              ))}
            </div>
          </div>

          <div role="list">
            {channelsWithPrograms.map(({ channel, programs }) => (
              <div key={channel.id} className="live-guide-row" role="listitem">
                <div className="live-guide-channel">
                  <ChannelLogoImage
                    src={channel.logo}
                    alt={channel.name}
                    className="live-guide-logo"
                    placeholder="LIVE"
                    style={{ width: 48, height: 30, padding: 2 }}
                  />
                  <span className="live-guide-name">{channel.name}</span>
                </div>

                <div className="live-guide-timeline">
                  {programs.map((program) => {
                    const start = Math.max(program.start, dayStart.getTime());
                    const end = Math.min(program.end, dayEnd.getTime());
                    const left = ((start - dayStart.getTime()) / daySpan) * 100;
                    const width = ((end - start) / daySpan) * 100;
                    const isLive = program.start <= now && program.end > now;

                    return (
                      <Link
                        to={`/player/live/${channel.id}`}
                        key={program.id}
                        className={`live-guide-program${isLive ? ' is-live' : ''}`}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        title={program.title}
                      >
                        <span className="live-guide-program-time">
                          {formatTime(program.start)}
                        </span>
                        <span className="live-guide-program-title">{program.title}</span>
                      </Link>
                    );
                  })}

                  {nowPercent > 0 && nowPercent < 100 && (
                    <div
                      className="live-guide-now"
                      style={{ left: `${nowPercent}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const formatTime = (ts: number) =>
  new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

export default LiveTVPage;
