// STREAMBOX - Player Page (Fullscreen)

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { storage } from '../services/storage';
import { Player } from '../player/Player';
import { UIContentItem, ContentType } from '../models';
import { useTVMode } from '../hooks/useTVMode';
import { fetchWithTimeout, proxyXtreamUrl } from '../services/xtream/proxy';
import { getSyncCode, pushSyncToCloud, scheduleCloudPush } from '../services/syncCloud';
import { getActiveProfileId } from '../services/profiles';

interface EpisodeProgress {
  id: string;
  contentId: string;
  providerId: string;
  contentType: ContentType;
  streamUrl: string;
  position: number;
  duration: number;
  percentage: number;
  startedAt: number;
  lastPlayedAt: number;
  completed: boolean;
  seasonNumber?: number;
  episodeNumber?: number;
  seriesId?: string;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

type ExternalPlayerId = '' | 'vlc' | 'outplayer' | 'infuse';
const IOS_AUTO_PLAYER_KEY = 'streambox_ios_auto_player';

function getSavedAutoPlayer(): ExternalPlayerId {
  try {
    const val = localStorage.getItem(IOS_AUTO_PLAYER_KEY);
    if (val === 'vlc' || val === 'outplayer' || val === 'infuse') return val;
  } catch {
    // ignore storage errors
  }
  return '';
}

function buildExternalPlayerUrl(playerId: Exclude<ExternalPlayerId, ''>, streamUrl: string): string {
  const encoded = encodeURIComponent(streamUrl);
  if (playerId === 'vlc') return `vlc-x-callback://x-callback-url/stream?url=${encoded}`;
  if (playerId === 'infuse') return `infuse://x-callback-url/play?url=${encoded}`;
  return `outplayer://${streamUrl}`;
}

export function PlayerPage() {
  const { type, id } = useParams<{ type: string; id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { isTVMode } = useTVMode();
  
  const [content, setContent] = useState<UIContentItem | null>(null);
  const [relatedContent, setRelatedContent] = useState<UIContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [progress, setProgress] = useState<EpisodeProgress | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [autoPlayer, setAutoPlayer] = useState<ExternalPlayerId>(() => getSavedAutoPlayer());
  const autoOpenedIdRef = React.useRef<string | null>(null);
  const [nextEpisodePrompt, setNextEpisodePrompt] = useState<{ episode: UIContentItem; seconds: number } | null>(null);
  const [showUpNextBanner, setShowUpNextBanner] = useState(false);
  const [upNextDismissed, setUpNextDismissed] = useState(false);
  const [liveChannels, setLiveChannels] = useState<UIContentItem[]>([]);
  const lastProgressSaveRef = React.useRef<number>(0);
  const upNextLeadRef = React.useRef<number>(60);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('streambox_upnext_seconds');
      if (raw !== null) {
        const n = parseInt(raw, 10);
        if (Number.isFinite(n) && n >= 0) upNextLeadRef.current = n;
      }
    } catch {
      // ignore
    }
  }, [type, id]);

  useEffect(() => {
    setShowUpNextBanner(false);
    setUpNextDismissed(false);
    setNextEpisodePrompt(null);
  }, [type, id]);

  const nextEpisodeItem = React.useMemo(() => {
    if (!content || (content.type !== 'episode' && content.type !== 'series')) return null;
    const curSeriesId = (content as any).seriesId;
    const curSeason = Number((content as any).seasonNumber || 1);
    const curEp = Number((content as any).episodeNumber || 0);
    const sameSeries = relatedContent.filter(
      (c) => c.type === 'episode' && (!curSeriesId || (c as any).seriesId === curSeriesId)
    );
    return (
      sameSeries.find(
        (c) => Number((c as any).seasonNumber || 1) === curSeason && Number((c as any).episodeNumber || 0) === curEp + 1
      ) ||
      sameSeries.find(
        (c) => Number((c as any).seasonNumber || 1) === curSeason + 1 && Number((c as any).episodeNumber || 0) === 1
      ) ||
      null
    );
  }, [content, relatedContent]);

  // Countdown timer for Netflix-style next episode overlay
  useEffect(() => {
    if (!nextEpisodePrompt) return;
    if (nextEpisodePrompt.seconds <= 0) {
      const target = nextEpisodePrompt.episode;
      setNextEpisodePrompt(null);
      navigate(`/player/${target.type}/${target.id}`, { replace: true });
      return;
    }
    const timer = window.setTimeout(() => {
      setNextEpisodePrompt((prev) => (prev ? { ...prev, seconds: prev.seconds - 1 } : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [nextEpisodePrompt, navigate]);

  // Load live channels for quick zapping when watching Live TV
  useEffect(() => {
    if (content?.type !== 'live') return;
    let cancelled = false;
    storage.content.getAll({ type: ['live'], pageSize: 500 }).then((res) => {
      if (!cancelled) setLiveChannels(res.items as UIContentItem[]);
    });
    return () => {
      cancelled = true;
    };
  }, [content?.type]);

  const zapChannel = useCallback(
    (delta: number) => {
      if (!content || content.type !== 'live' || liveChannels.length < 2) return;
      const idx = liveChannels.findIndex((c) => c.id === content.id);
      if (idx === -1) return;
      const nextIdx = (idx + delta + liveChannels.length) % liveChannels.length;
      const nextCh = liveChannels[nextIdx];
      if (nextCh) navigate(`/player/live/${nextCh.id}`, { replace: true });
    },
    [content, liveChannels, navigate]
  );

  // Samsung TV Channel Up (427) / Channel Down (428) remote zapping
  useEffect(() => {
    if (content?.type !== 'live') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.keyCode === 427 || e.key === 'ChannelUp' || e.key === 'PageUp') {
        e.preventDefault();
        zapChannel(1);
      } else if (e.keyCode === 428 || e.key === 'ChannelDown' || e.key === 'PageDown') {
        e.preventDefault();
        zapChannel(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [content?.type, zapChannel]);

  const handleSetAutoPlayer = (playerId: ExternalPlayerId) => {
    setAutoPlayer(playerId);
    try {
      if (playerId) localStorage.setItem(IOS_AUTO_PLAYER_KEY, playerId);
      else localStorage.removeItem(IOS_AUTO_PLAYER_KEY);
    } catch {
      // ignore storage errors
    }
  };

  // Get continue position from URL or progress
  const resumeFrom = location.state?.resumeFrom as number | undefined;

  useEffect(() => {
    loadContent();
  }, [type, id]);

  // Auto-push playback progress to cloud when leaving the player (if sync code is set)
  useEffect(() => {
    return () => {
      const code = getSyncCode();
      if (code) {
        pushSyncToCloud(code).catch(() => {
          // non-fatal
        });
      }
    };
  }, [type, id]);

  // Always start playback at the top of the page (player links come from long lists)
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [type, id]);

  const loadContent = async () => {
    if (!type || !id) {
      setError('Parámetros inválidos');
      setLoading(false);
      return;
    }

    try {
      const contentType = type as ContentType;
      let item = await storage.content.getById(id);

      // Fallback for episodes/movies synced via Cloud Sync before local catalog/series episodes are downloaded
      if (!item) {
        const allProgress = await storage.progress.getAll();
        const progMatch: any = allProgress.find((p: any) => p.contentId === id && p.streamUrl);
        if (progMatch) {
          item = {
            id: progMatch.contentId,
            providerId: progMatch.providerId || '',
            type: progMatch.contentType || contentType,
            name: progMatch.title || 'Reproduciendo',
            poster: progMatch.poster,
            streamUrl: progMatch.streamUrl,
            categories: [],
            genres: [],
            seasonNumber: progMatch.seasonNumber,
            episodeNumber: progMatch.episodeNumber,
            seriesId: progMatch.seriesId,
          } as UIContentItem;
        }
      }

      if (!item) {
        setError('Contenido no encontrado');
        setLoading(false);
        return;
      }

      setContent(item);

      // On iPhone/iPad an MKV will never play, so skip the track metadata
      // request (it can take up to 12s) and show the VLC hint immediately.
      const iosMkvEarly = Boolean(item.streamUrl && /\.mkv(\?|$)/i.test(item.streamUrl) && isIOSDevice());

      // Fetch detailed track metadata (audio/subtitle) from the Xtream API.
      // This is best-effort: any failure here must never block playback.
      const xtreamId = item.metadata?.xtreamId;
      const xtreamSeriesId = item.metadata?.xtreamSeriesId;

      const applyTrackMetadata = async (info: any) => {
        const infoData = info?.info || {};
        const audioTracks = Array.isArray(infoData.audio) ? infoData.audio : infoData.audio ? [infoData.audio] : [];
        const subtitleTracks = Array.isArray(infoData.subtitle) ? infoData.subtitle : infoData.subtitle ? [infoData.subtitle] : [];
        if (!audioTracks.length && !subtitleTracks.length) return;

        const updatedContent = {
          ...item,
          metadata: {
            ...item.metadata,
            audioTracks: audioTracks.length ? audioTracks : undefined,
            subtitleTracks: subtitleTracks.length ? subtitleTracks : undefined,
          },
        };
        await storage.content.save(updatedContent);
        setContent(updatedContent);
      };

      const fetchTrackMetadata = async (actionUrl: string) => {
        try {
          const infoRes = await fetchWithTimeout(proxyXtreamUrl(actionUrl), {}, 12000);
          if (!infoRes.ok) return;
          await applyTrackMetadata(await infoRes.json());
        } catch (err) {
          console.warn('Track metadata unavailable (non-fatal):', err);
        }
      };

      const buildApiUrl = async (action: 'get_vod_info' | 'get_series_info', actionId: string) => {
        const provider = await storage.providers.getById(item.providerId);
        if (!provider) return null;
        const base = provider.config.baseUrl || provider.config.url || '';
        const baseUrl = /:\d+$/.test(base) ? base : `${base}:8080`;
        const idParam = action === 'get_vod_info' ? 'vod_id' : 'series_id';
        return `${baseUrl}/player_api.php?username=${encodeURIComponent(provider.config.username || '')}&password=${encodeURIComponent(provider.config.password || '')}&action=${action}&${idParam}=${encodeURIComponent(actionId)}`;
      };

      // Fire track metadata lookup in the background so playback starts immediately
      if (!iosMkvEarly) {
        void (async () => {
          try {
            if (contentType === 'movie' && xtreamId) {
              const apiUrl = await buildApiUrl('get_vod_info', String(xtreamId));
              if (apiUrl) await fetchTrackMetadata(apiUrl);
            } else if (contentType === 'episode' && xtreamSeriesId) {
              const apiUrl = await buildApiUrl('get_series_info', String(xtreamSeriesId));
              if (apiUrl) await fetchTrackMetadata(apiUrl);
            } else if (xtreamId) {
              const apiUrl = await buildApiUrl('get_vod_info', String(xtreamId));
              if (apiUrl) await fetchTrackMetadata(apiUrl);
            }
          } catch (err) {
            console.warn('Track metadata lookup skipped (non-fatal):', err);
          }
        })();
      }

      // Load progress (non-critical)
      try {
        const profileId = getActiveProfileId();
        const allProgress = await storage.progress.getAll();
        const progressData = allProgress.find(
          (p: any) => p.contentId === id && (p.profileId || 'default') === profileId
        );
        if (progressData) {
          setProgress(progressData as EpisodeProgress);
        }
      } catch (err) {
        console.warn('Could not load progress (non-fatal):', err);
      }

      // Load related content (for episodes, load all episodes of the same series so Next Episode always works)
      try {
        if (contentType === 'episode') {
          const allEps = await storage.content.getAll({
            providers: item.providerId ? [item.providerId] : undefined,
            type: ['episode'],
            pageSize: 5000,
          });
          const itemSeriesId = (item as any).seriesId;
          const seriesEps = itemSeriesId
            ? allEps.items.filter((c) => c.id !== id && (c as any).seriesId === itemSeriesId)
            : allEps.items.filter((c) => c.id !== id);
          setRelatedContent(seriesEps);
        } else {
          const related = await storage.content.getAll({
            providers: [item.providerId],
            type: [contentType],
            pageSize: 20
          });
          setRelatedContent(related.items.filter(c => c.id !== id));
        }
      } catch (err) {
        console.warn('Could not load related content (non-fatal):', err);
      }

      // Save to watchlist/history (non-critical)
      try {
        await storage.watchlist.add({
          id: `watch_${Date.now()}`,
          contentId: item.id,
          providerId: item.providerId,
          contentType: item.type,
          addedAt: Date.now()
        });
      } catch (err) {
        console.warn('Could not update watchlist (non-fatal):', err);
      }

    } catch (err) {
      setError('Error cargando contenido');
      console.error('Player load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleProgress = useCallback(async (currentTime: number, duration: number) => {
    if (!content || content.type === 'live' || currentTime < 10) return;
    
    const percentage = (currentTime / duration) * 100;

    // Show non-blocking "Next episode" button during credits (configurable in Settings, default 60s)
    const upNextLead = upNextLeadRef.current;
    if (
      upNextLead > 0 &&
      nextEpisodeItem &&
      !upNextDismissed &&
      duration > 180 &&
      duration - currentTime <= upNextLead
    ) {
      setShowUpNextBanner(true);
    }

    // Throttle progress saves to once every 5 seconds to avoid localStorage churn on TV
    const now = Date.now();
    if (now - lastProgressSaveRef.current >= 5000) {
      lastProgressSaveRef.current = now;
      try {
        const profileId = getActiveProfileId();
        await storage.progress.save({
          id: `prog_${profileId}_${content.id}`,
          contentId: content.id,
          providerId: content.providerId,
          contentType: content.type,
          streamUrl: content.streamUrl || '',
          position: currentTime,
          duration,
          percentage,
          startedAt: progress?.startedAt || Date.now(),
          lastPlayedAt: Date.now(),
          completed: percentage >= 95,
          seasonNumber: (content as any).seasonNumber,
          episodeNumber: (content as any).episodeNumber,
          seriesId: (content as any).seriesId,
          title: content.name,
          poster: content.poster,
          profileId,
          sessions: []
        } as any);
        scheduleCloudPush(2000);
      } catch (err) {
        console.warn('Failed to save progress:', err);
      }
    }
  }, [content, progress, nextEpisodeItem, upNextDismissed]);

  const handleEnded = useCallback(async () => {
    if (!content) return;
    
    // Mark as completed (scoped per profile)
    const profileId = getActiveProfileId();
    await storage.progress.save({
      id: `prog_${profileId}_${content.id}`,
      contentId: content.id,
      providerId: content.providerId,
      contentType: content.type,
      streamUrl: content.streamUrl || '',
      position: 0,
      duration: 0,
      percentage: 100,
      startedAt: Date.now(),
      lastPlayedAt: Date.now(),
      completed: true,
      seasonNumber: (content as any).seasonNumber,
      episodeNumber: (content as any).episodeNumber,
      seriesId: (content as any).seriesId,
      title: content.name,
      poster: content.poster,
      profileId,
      sessions: []
    } as any);
    scheduleCloudPush(1000);

    // Auto-play next episode for series
    if (content.type === 'episode' || content.type === 'series') {
      const nextEpisode = relatedContent.find(c => 
        c.type === 'episode' && 
        (c as any).seasonNumber === (content as any).seasonNumber &&
        (c as any).episodeNumber === ((content as any).episodeNumber || 0) + 1
      );
      
      if (nextEpisode) {
        setNextEpisodePrompt({ episode: nextEpisode, seconds: 5 });
        return;
      }
    }
  }, [content, relatedContent, navigate]);

  const handleError = useCallback((err: Error) => {
    setError(err.message);
    console.error('Player error:', err);
  }, []);

  // Keyboard shortcuts for TV mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'i' || e.key === 'I') {
        setShowInfo(!showInfo);
      }
      if (e.key === 'Escape' && showInfo) {
        setShowInfo(false);
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showInfo]);

  // Auto-open in preferred external player on iOS to save 1 click
  useEffect(() => {
    if (!isIOSDevice() || !autoPlayer || !content?.streamUrl || !content?.id) return;
    if (autoOpenedIdRef.current === content.id) return;
    autoOpenedIdRef.current = content.id;
    window.location.href = buildExternalPlayerUrl(autoPlayer, content.streamUrl);
  }, [autoPlayer, content?.id, content?.streamUrl]);

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner} />
        <p>Preparando reproductor...</p>
      </div>
    );
  }

  const isIOS = isIOSDevice();
  const streamUrl = content?.streamUrl || '';
  const externalPlayers: Array<{ id: Exclude<ExternalPlayerId, ''>; name: string; href: string }> = [
    { id: 'vlc', name: 'VLC', href: buildExternalPlayerUrl('vlc', streamUrl) },
    { id: 'outplayer', name: 'Outplayer', href: buildExternalPlayerUrl('outplayer', streamUrl) },
    { id: 'infuse', name: 'Infuse', href: buildExternalPlayerUrl('infuse', streamUrl) },
  ];

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(streamUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      window.prompt('Copia este enlace:', streamUrl);
    }
  };

  // Safari on iPhone/iPad cannot decode Matroska at all. Detect it up front
  // instead of leaving the user on a black screen until the media element
  // reports an error, and offer external players (VLC, Outplayer, Infuse).
  const isIOSMkv = Boolean(streamUrl && /\.mkv(\?|$)/i.test(streamUrl) && isIOS);
  const mkvOnIOS = Boolean(error && streamUrl && /\.mkv(\?|$)/i.test(streamUrl) && isIOS);

  if (error || !content || isIOSMkv) {
    return (
      <div style={styles.errorContainer}>
        {mkvOnIOS || isIOSMkv ? (
          <>
            <h2>Abrir en reproductor externo</h2>
            <p style={styles.iosHint}>
              Safari en iPhone/iPad no soporta archivos MKV ni selección de múltiples audios/subtítulos. Ábrelo directamente en tu app favorita:
            </p>
            <div style={styles.externalActions}>
              {externalPlayers.map((app) => (
                <a
                  key={app.id}
                  href={app.href}
                  style={styles.externalBtnPrimary}
                >
                  Abrir en {app.name}
                </a>
              ))}
              <button style={styles.externalBtnGhost} onClick={handleCopyLink}>
                {linkCopied ? '¡Enlace copiado!' : 'Copiar enlace'}
              </button>
            </div>
            <div style={styles.autoPlayerRow}>
              <span style={styles.iosExternalLabel}>Abrir directo la próxima vez:</span>
              <div style={styles.iosExternalButtons}>
                <button
                  type="button"
                  onClick={() => handleSetAutoPlayer('')}
                  style={autoPlayer === '' ? styles.iosExternalChip : styles.iosExternalChipGhost}
                >
                  Preguntar
                </button>
                {externalPlayers.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      handleSetAutoPlayer(app.id);
                      if (streamUrl) window.location.href = app.href;
                    }}
                    style={autoPlayer === app.id ? styles.iosExternalChip : styles.iosExternalChipGhost}
                  >
                    Siempre {app.name}
                  </button>
                ))}
              </div>
            </div>
            <p style={styles.iosHint}>
              VLC y Outplayer son gratis en la App Store y soportan múltiples audios y subtítulos.
            </p>
          </>
        ) : (
          <>
            <h2>No se pudo cargar el contenido</h2>
            <p>{error || 'Contenido no encontrado'}</p>
          </>
        )}
        <button style={styles.backButton} onClick={() => navigate(-1)}>
          Volver
        </button>
      </div>
    );
  }

  const resumePosition = resumeFrom || progress?.position || 0;

  return (
    <div style={styles.container}>
      {/* Player */}
      <div style={styles.playerWrapper} className="player-page">
        <Player
          source={{
            url: content.streamUrl || '',
            type: content.streamUrl?.includes('.m3u8') ? 'hls' : 'mp4',
            headers: content.metadata?.headers,
            drm: content.metadata?.drm
          }}
          content={content}
          startTime={resumePosition > 10 && (!progress?.duration || resumePosition < progress.duration * 0.95) ? resumePosition : 0}
          config={{
            autoPlay: true,
            volume: 0.8,
            doubleTapSeek: 10
          }}
          autoPlay
          onProgress={handleProgress}
          onEnded={handleEnded}
          onError={handleError}
          onBack={() => navigate(-1)}
        />
      </div>

      {/* External player bar for iOS (audio/subtitle tracks in VLC, Outplayer, Infuse) */}
      {isIOS && streamUrl && !isTVMode && (
        <div style={styles.iosExternalBar}>
          <span style={styles.iosExternalLabel}>
            {autoPlayer
              ? `Apertura automática activa (${autoPlayer.toUpperCase()}) · Cambiar:`
              : '¿Sin audio o subtítulos? Abrir en:'}
          </span>
          <div style={styles.iosExternalButtons}>
            {externalPlayers.map((app) => (
              <a key={app.id} href={app.href} style={styles.iosExternalChip}>
                {app.name}
              </a>
            ))}
            <button type="button" onClick={handleCopyLink} style={styles.iosExternalChipGhost}>
              {linkCopied ? 'Copiado' : 'Copiar URL'}
            </button>
          </div>
          <div style={styles.iosExternalButtons}>
            <span style={styles.iosExternalLabel}>Abrir siempre directo:</span>
            <button
              type="button"
              onClick={() => handleSetAutoPlayer('')}
              style={autoPlayer === '' ? styles.iosExternalChip : styles.iosExternalChipGhost}
            >
              No
            </button>
            {externalPlayers.map((app) => (
              <button
                key={`auto-${app.id}`}
                type="button"
                onClick={() => {
                  handleSetAutoPlayer(app.id);
                  window.location.href = app.href;
                }}
                style={autoPlayer === app.id ? styles.iosExternalChip : styles.iosExternalChipGhost}
              >
                {app.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Live TV quick zapping bar */}
      {content.type === 'live' && liveChannels.length > 1 && (
        <div style={styles.iosExternalBar}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => zapChannel(-1)} style={styles.iosExternalChipGhost}>
              ◀ Canal anterior
            </button>
            <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff' }}>
              {content.name}
            </span>
            <button type="button" onClick={() => zapChannel(1)} style={styles.iosExternalChip}>
              Siguiente canal ▶
            </button>
          </div>
        </div>
      )}

      {/* Floating "Next Episode" button during credits (last 45s) */}
      {showUpNextBanner && nextEpisodeItem && !upNextDismissed && !nextEpisodePrompt && (
        <div
          style={{
            position: 'fixed',
            right: '24px',
            bottom: '96px',
            zIndex: 95,
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: '16px',
            background: 'rgba(18, 18, 22, 0.94)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.65)',
            maxWidth: '360px',
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.68rem', color: '#ff4a54', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Siguiente episodio
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {nextEpisodeItem.name}
            </div>
          </div>
          <button
            type="button"
            style={{ ...styles.externalBtnPrimary, height: '38px', padding: '0 14px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
            onClick={() => navigate(`/player/${nextEpisodeItem.type}/${nextEpisodeItem.id}`, { replace: true })}
          >
            Ver ▶
          </button>
          <button
            type="button"
            style={{ background: 'rgba(255,255,255,0.1)', color: '#ccc', border: 'none', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer' }}
            onClick={() => setUpNextDismissed(true)}
            aria-label="Cerrar aviso de siguiente episodio"
          >
            ×
          </button>
        </div>
      )}

      {/* Netflix-style Next Episode countdown overlay */}
      {nextEpisodePrompt && (
        <div style={styles.resumeOverlay}>
          <div style={styles.resumeCard}>
            <p style={{ margin: '0 0 6px', fontSize: '0.78rem', color: '#ff4a54', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Siguiente episodio en {nextEpisodePrompt.seconds}s
            </p>
            <h3 style={{ margin: '0 0 16px', fontSize: '1.1rem' }}>{nextEpisodePrompt.episode.name}</h3>
            <div style={styles.resumeButtons}>
              <button
                type="button"
                style={styles.externalBtnPrimary}
                onClick={() => {
                  const target = nextEpisodePrompt.episode;
                  setNextEpisodePrompt(null);
                  navigate(`/player/${target.type}/${target.id}`, { replace: true });
                }}
              >
                Reproducir ahora
              </button>
              <button
                type="button"
                style={styles.externalBtnGhost}
                onClick={() => setNextEpisodePrompt(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info overlay */}
      {showInfo && (
        <div style={styles.infoOverlay} onClick={() => setShowInfo(false)}>
          <div style={styles.infoCard} onClick={e => e.stopPropagation()}>
            <button style={styles.closeInfo} onClick={() => setShowInfo(false)}>✕</button>
            
            {content.backdrop && (
              <img src={content.backdrop} alt="" style={styles.infoBackdrop} />
            )}
            
            <div style={styles.infoContent}>
              <h2>{content.name}</h2>
              <p style={styles.infoMeta}>
                {content.type === 'live' ? 'Canal en vivo' : 
                 content.type === 'movie' ? 'Película' : 
                 content.type === 'episode' ? 'Episodio' : 'Serie'}
                {content.year && ` · ${content.year}`}
                {content.duration && ` · ${Math.floor(content.duration / 60)} min`}
                {content.rating && ` · ${content.rating}/10`}
              </p>
              {content.description && <p>{content.description}</p>}
              {content.genres?.length && (
                <div style={styles.infoGenres}>
                  {content.genres.map(g => (
                    <span key={g} style={styles.genreTag}>{g}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Related content (for series/episodes) */}
      {relatedContent.length > 0 && (
        <div style={styles.relatedSection}>
          <h3 style={styles.relatedTitle}>
            {content.type === 'episode' ? 'Próximos episodios' : 'Más contenido'}
          </h3>
          <div style={styles.relatedCarousel}>
            {relatedContent.slice(0, 10).map(item => (
              <div key={item.id} style={styles.relatedCard}>
                {item.poster && (
                  <img src={item.poster} alt={item.name} style={styles.relatedPoster} loading="lazy" />
                )}
                <div style={styles.relatedInfo}>
                  <h4 style={styles.relatedName}>{item.name}</h4>
                  <p style={styles.relatedMeta}>
                    {item.type === 'episode' && (item as any).seasonNumber && 
                     `T${(item as any).seasonNumber} E${(item as any).episodeNumber}`}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const formatTime = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}` : `${m}:${s.toString().padStart(2, '0')}`;
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    background: '#000',
    color: '#fff'
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    gap: '1rem'
  },
  spinner: {
    width: '48px',
    height: '48px',
    border: '4px solid #333',
    borderTopColor: '#e50914',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite'
  },
  errorContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    gap: '1rem',
    padding: '2rem',
    textAlign: 'center'
  },
  backButton: {
    padding: '0.75rem 1.5rem',
    background: '#e50914',
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  iosHint: {
    fontSize: '0.88rem',
    color: '#aaa',
    maxWidth: '360px',
    lineHeight: 1.5
  },
  externalActions: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.65rem',
    width: '100%',
    maxWidth: '280px',
    margin: '0.5rem 0'
  },
  externalBtnPrimary: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '44px',
    padding: '0 1.25rem',
    background: '#e50914',
    color: '#fff',
    borderRadius: '999px',
    fontWeight: 600,
    fontSize: '0.92rem',
    textDecoration: 'none'
  },
  externalBtnGhost: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '44px',
    padding: '0 1.25rem',
    background: 'rgba(255, 255, 255, 0.1)',
    color: '#fff',
    border: '1px solid rgba(255, 255, 255, 0.18)',
    borderRadius: '999px',
    fontWeight: 600,
    fontSize: '0.92rem',
    cursor: 'pointer'
  },
  iosExternalBar: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.6rem',
    padding: '0.9rem 1rem',
    background: '#0d0d10',
    borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
  },
  autoPlayerRow: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.5rem',
    marginTop: '0.25rem'
  },
  iosExternalLabel: {
    fontSize: '0.78rem',
    color: '#a1a1aa',
    fontWeight: 500
  },
  iosExternalButtons: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem'
  },
  iosExternalChip: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '36px',
    padding: '0 14px',
    borderRadius: '999px',
    background: 'rgba(229, 9, 20, 0.16)',
    border: '1px solid rgba(229, 9, 20, 0.4)',
    color: '#fff',
    fontSize: '0.82rem',
    fontWeight: 600,
    textDecoration: 'none'
  },
  iosExternalChipGhost: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '36px',
    padding: '0 14px',
    borderRadius: '999px',
    background: 'rgba(255, 255, 255, 0.08)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    color: '#d4d4d8',
    fontSize: '0.82rem',
    fontWeight: 600,
    cursor: 'pointer'
  },
  playerWrapper: {
    position: 'relative',
    width: '100%',
    maxWidth: '100%',
    background: '#000'
  },
  resumeOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.9)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    padding: '1rem'
  },
  resumeCard: {
    background: '#141414',
    borderRadius: '12px',
    padding: '2rem',
    maxWidth: '400px',
    width: '100%',
    border: '1px solid #2a2a2a',
    textAlign: 'center'
  },
  resumeButtons: {
    display: 'flex',
    gap: '1rem',
    marginTop: '1.5rem',
    justifyContent: 'center'
  },
  resumeButton: {
    padding: '0.75rem 1.5rem',
    background: '#e50914',
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  restartButton: {
    padding: '0.75rem 1.5rem',
    background: 'transparent',
    color: '#b3b3b3',
    border: '1px solid #333',
    borderRadius: '4px',
    cursor: 'pointer'
  },
  infoOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.9)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    padding: '2rem',
    overflow: 'auto'
  },
  infoCard: {
    background: '#141414',
    borderRadius: '12px',
    overflow: 'hidden',
    maxWidth: '600px',
    width: '100%',
    maxHeight: '90vh',
    border: '1px solid #2a2a2a',
    position: 'relative'
  },
  closeInfo: {
    position: 'absolute',
    top: '1rem',
    right: '1rem',
    background: 'rgba(0,0,0,0.5)',
    border: 'none',
    color: '#fff',
    width: '40px',
    height: '40px',
    borderRadius: '50%',
    fontSize: '1.25rem',
    cursor: 'pointer',
    zIndex: 10,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoBackdrop: {
    width: '100%',
    height: '300px',
    objectFit: 'cover'
  },
  infoContent: {
    padding: '1.5rem'
  },
  infoMeta: {
    margin: '0.5rem 0 1rem',
    color: '#b3b3b3',
    fontSize: '0.95rem'
  },
  infoGenres: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
    marginTop: '1rem'
  },
  genreTag: {
    padding: '0.25rem 0.75rem',
    background: '#2a2a2a',
    borderRadius: '4px',
    fontSize: '0.85rem'
  },
  relatedSection: {
    padding: '1.5rem',
    maxWidth: '1400px',
    margin: '0 auto'
  },
  relatedTitle: {
    margin: '0 0 1rem',
    fontSize: '1.25rem',
    fontWeight: '600'
  },
  relatedCarousel: {
    display: 'flex',
    gap: '1rem',
    overflowX: 'auto',
    scrollbarWidth: 'none',
    paddingBottom: '1rem'
  },
  relatedCard: {
    flexShrink: 0,
    width: '160px',
    cursor: 'pointer'
  },
  relatedPoster: {
    width: '100%',
    aspectRatio: '2/3',
    objectFit: 'cover',
    borderRadius: '8px'
  },
  relatedInfo: {
    padding: '0.5rem 0'
  },
  relatedName: {
    margin: '0 0 0.25rem',
    fontSize: '0.875rem',
    fontWeight: '500',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  relatedMeta: {
    margin: 0,
    fontSize: '0.75rem',
    color: '#b3b3b3'
  }
};

// Add spin animation
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
`;
document.head.appendChild(styleSheet);

export default PlayerPage;