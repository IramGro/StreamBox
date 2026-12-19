// STREAMBOX - Video Player Component

import React, { 
  useRef, 
  useEffect, 
  useState, 
  useCallback, 
  useMemo 
} from 'react';
import { HlsJsEngineFactory } from './engine/PlayerEngine';
import type { 
  PlayerConfig, 
  PlayerState, 
  StreamSource, 
  QualityOption,
  AudioTrack,
  SubtitleTrack,
  UIContentItem,
  PlayerEvent
} from '../models';
import { useTVMode } from '../hooks/useTVMode';
import { storage } from '../services/storage';
import {
  PlayIcon,
  PauseIcon,
  Replay10Icon,
  Forward10Icon,
  VolumeHighIcon,
  VolumeLowIcon,
  VolumeMuteIcon,
  FullscreenIcon,
  FullscreenExitIcon,
  PipIcon,
  SubtitlesIcon,
  AudioTrackIcon,
  CloseIcon,
  ArrowLeftIcon,
} from '../components/ui/Icons';

interface PlayerProps {
  source: StreamSource;
  content: UIContentItem;
  config?: Partial<PlayerConfig>;
  autoPlay?: boolean;
  startTime?: number;
  onEnded?: () => void;
  onError?: (error: Error) => void;
  onProgress?: (currentTime: number, duration: number) => void;
  onBack?: () => void;
  isMiniPreview?: boolean;
}

interface PlayerControlsProps {
  state: PlayerState;
  config: PlayerConfig;
  qualities: QualityOption[];
  audioTracks: AudioTrack[];
  subtitleTracks: SubtitleTrack[];
  currentQuality: QualityOption | null;
  currentAudioTrack: AudioTrack | null;
  currentSubtitleTrack: SubtitleTrack | null;
  isTVMode: boolean;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onMuteToggle: () => void;
  onRateChange: (rate: number) => void;
  onQualityChange: (qualityId: string) => void;
  onAudioTrackChange: (trackId: string) => void;
  onSubtitleTrackChange: (trackId: string) => void;
  onFullscreenToggle: () => void;
  onPIPToggle: () => void;
  onSkipForward: () => void;
  onSkipBackward: () => void;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const DEFAULT_CONFIG: PlayerConfig = {
  autoPlay: true,
  muted: false,
  volume: 0.8,
  playbackRate: 1,
  preferredLanguage: 'es',
  preferredQuality: 'auto',
  subtitleSettings: {
    enabled: false,
    language: 'es',
    fontSize: 18,
    fontFamily: 'system-ui',
    color: '#ffffff',
    backgroundColor: '#000000',
    backgroundOpacity: 0.5,
    edgeStyle: 'drop-shadow',
    edgeColor: '#000000',
    windowColor: '#000000',
    windowOpacity: 0
  },
  controlsTimeout: 3000,
  enablePIP: true,
  enableKeyboard: true,
  enableTouch: true,
  enableRemote: true,
  doubleTapSeek: 10,
  swipeSeek: true
};

export function Player({ 
  source, 
  content, 
  config: userConfig,
  autoPlay = true,
  startTime = 0,
  onEnded,
  onError,
  onProgress,
  onBack,
  isMiniPreview = false
}: PlayerProps) {
  const { isTVMode } = useTVMode();
  const isTizenTV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<any>(null);
  
  const [state, setState] = useState<PlayerState>({
    currentSource: null,
    currentContent: null,
    isPlaying: false,
    isBuffering: true,
    isMuted: false,
    volume: 0.8,
    currentTime: 0,
    duration: 0,
    playbackRate: 1,
    isFullscreen: false,
    isPIP: false,
    currentQuality: null,
    availableQualities: [],
    currentAudioTrack: null,
    availableAudioTracks: [],
    currentSubtitleTrack: null,
    availableSubtitleTracks: [],
    error: null,
    buffered: null,
    seekable: null
  });

  const [showControls, setShowControls] = useState(true);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const controlsTimeoutRef = useRef<number>();

  const config = useMemo(() => ({ ...DEFAULT_CONFIG, ...userConfig }), [userConfig]);
  const [isCompact, setIsCompact] = useState(false);
  const [isNarrow, setIsNarrow] = useState(false);
  const isLive = content.type === 'live';

  // Adapt controls to the actual player width (works with sidebar, mobile, TV)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width || 0;
      setIsCompact(width > 0 && width < 760);
      setIsNarrow(width > 0 && width < 372);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const buttonStyle: React.CSSProperties = {
    ...styles.controlButton,
    ...(isCompact ? styles.controlButtonCompact : {}),
    ...(isNarrow ? styles.controlButtonNarrow : {}),
  };
  const playButtonStyle: React.CSSProperties = {
    ...styles.controlButton,
    ...styles.playButton,
    ...(isCompact ? styles.playButtonCompact : {}),
    ...(isNarrow ? styles.playButtonNarrow : {}),
  };
  const iconSize = isNarrow ? 15 : isCompact ? 18 : 20;
  const volumeIcon = state.isMuted || state.volume === 0
    ? <VolumeMuteIcon size={iconSize} />
    : state.volume < 0.5
      ? <VolumeLowIcon size={iconSize} />
      : <VolumeHighIcon size={iconSize} />;

  const onEndedRef = useRef(onEnded);
  const onErrorRef = useRef(onError);
  const onProgressRef = useRef(onProgress);
  const contentRef = useRef(content);
  const configRef = useRef(config);

  useEffect(() => {
    onEndedRef.current = onEnded;
    onErrorRef.current = onError;
    onProgressRef.current = onProgress;
    contentRef.current = content;
    configRef.current = config;
  }, [onEnded, onError, onProgress, content, config]);

  // Initialize engine
  useEffect(() => {
    let mounted = true;
    
    async function initEngine() {
      try {
        const engine = await HlsJsEngineFactory.createEngine(configRef.current);
        if (!mounted) {
          engine.destroy();
          return;
        }
        
        engineRef.current = engine;
        
        if (videoRef.current) {
          engine.attachVideoElement(videoRef.current);
        }

        // Event listeners
        engine.on('statechange', ({ data }: PlayerEvent) => {
          if (mounted && data.state) {
            const fullscreenActive = !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
            setState({ ...data.state, isFullscreen: fullscreenActive });
          }
        });

        engine.on('timeupdate', ({ data }: PlayerEvent) => {
          if (mounted && onProgressRef.current && data) {
            onProgressRef.current(data.currentTime, data.duration);
          }
        });

        engine.on('ended', () => {
          if (mounted && onEndedRef.current) onEndedRef.current();
        });

        engine.on('error', ({ data }: PlayerEvent) => {
          if (mounted && onErrorRef.current && data?.error) {
            onErrorRef.current(new Error(data.error.message));
          }
        });

        // Load source
        await engine.load(source, contentRef.current);
        
        if (autoPlay) {
          engine.play();
        }
      } catch (err) {
        if (mounted && onErrorRef.current) {
          onErrorRef.current(err instanceof Error ? err : new Error('Player init failed'));
        }
      }
    }

    initEngine();

    return () => {
      mounted = false;
      if (engineRef.current) {
        engineRef.current.destroy();
        engineRef.current = null;
      }
    };
  }, [source.url, autoPlay]);

  // Keep fullscreen state in sync with the browser (Escape, remote, F11...)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
      setState(prev => ({ ...prev, isFullscreen: active }));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange as EventListener);
    };
  }, []);

  const [tvInteractionTick, setTvInteractionTick] = useState(0);

  // Controls visibility timeout (also auto-hide in TV mode after inactivity)
  useEffect(() => {
    const menuOpen = showQualityMenu || showAudioMenu || showSubtitleMenu || showSpeedMenu;
    if (showControls && state.isPlaying && !state.isBuffering && !menuOpen) {
      const delay = isTVMode ? Math.max(config.controlsTimeout, 4500) : config.controlsTimeout;
      controlsTimeoutRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, delay);
    }
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [showControls, state.isPlaying, state.isBuffering, config.controlsTimeout, isTVMode, showQualityMenu, showAudioMenu, showSubtitleMenu, showSpeedMenu, tvInteractionTick]);

  // Auto-resume from saved startTime once media metadata is ready
  const appliedStartTimeRef = useRef<string | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !startTime || startTime <= 10 || content.type === 'live') return;
    if (appliedStartTimeRef.current === content.id) return;

    const applySeek = () => {
      if (appliedStartTimeRef.current === content.id) return;
      if (Number.isFinite(video.duration) && video.duration > 0 && startTime < video.duration - 15) {
        video.currentTime = startTime;
        appliedStartTimeRef.current = content.id;
      }
    };

    if (video.readyState >= 1) {
      applySeek();
    }
    video.addEventListener('loadedmetadata', applySeek);
    video.addEventListener('canplay', applySeek);
    video.addEventListener('playing', applySeek);
    return () => {
      video.removeEventListener('loadedmetadata', applySeek);
      video.removeEventListener('canplay', applySeek);
      video.removeEventListener('playing', applySeek);
    };
  }, [startTime, content.id, content.type, source.url]);

  // Always focus Play/Pause button in TV mode when controls become visible
  useEffect(() => {
    if (isMiniPreview || !isTVMode || !showControls) return;
    const raf = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      const playPauseBtn = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Pausar"], button[aria-label="Reproducir"]'
      );
      playPauseBtn?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isTVMode, showControls]);

  // Keyboard/Remote handlers
  useEffect(() => {
    if (isMiniPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // Samsung Tizen remote media keys
      if (e.keyCode === 10252 || e.key === 'MediaPlayPause') {
        e.preventDefault();
        state.isPlaying ? pause() : play();
        return;
      }
      if (e.keyCode === 415 || e.key === 'MediaPlay') {
        e.preventDefault();
        play();
        return;
      }
      if (e.keyCode === 19 || e.key === 'MediaPause') {
        e.preventDefault();
        pause();
        return;
      }
      if (e.keyCode === 412 || e.key === 'MediaRewind') {
        e.preventDefault();
        skip(-config.doubleTapSeek);
        return;
      }
      if (e.keyCode === 417 || e.key === 'MediaFastForward') {
        e.preventDefault();
        skip(config.doubleTapSeek);
        return;
      }

      // Close open player menus first on Return (10009) / Escape
      if (e.key === 'Escape' || e.keyCode === 10009 || e.key === 'XF86Back') {
        if (showQualityMenu || showAudioMenu || showSubtitleMenu || showSpeedMenu || showSettings) {
          e.preventDefault();
          e.stopPropagation();
          setShowQualityMenu(false);
          setShowAudioMenu(false);
          setShowSubtitleMenu(false);
          setShowSpeedMenu(false);
          setShowSettings(false);
          return;
        }
      }

      // In TV mode, show controls on any D-pad/Enter key and let D-pad navigate buttons.
      // When the progress bar itself is focused, Left/Right smoothly seek (-10s/+10s, or -30s/+30s if held).
      if (isTVMode && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
        setTvInteractionTick((t) => t + 1);
        if (!showControls) {
          e.preventDefault();
          e.stopPropagation();
          setShowControls(true);
          return;
        }
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl?.dataset?.playerSeek === 'true' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          e.preventDefault();
          e.stopPropagation();
          const step = e.repeat ? 30 : config.doubleTapSeek;
          skip(e.key === 'ArrowRight' ? step : -step);
          return;
        }
        return;
      }

      if (!containerRef.current?.contains(document.activeElement)) return;
      
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault();
          state.isPlaying ? pause() : play();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          skip(-config.doubleTapSeek);
          break;
        case 'ArrowRight':
          e.preventDefault();
          skip(config.doubleTapSeek);
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume(Math.min(1, state.volume + 0.1));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume(Math.max(0, state.volume - 0.1));
          break;
        case 'm':
          toggleMute();
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'p':
          togglePIP();
          break;
        case 'Escape':
          if (state.isFullscreen) toggleFullscreen();
          if (showQualityMenu) setShowQualityMenu(false);
          if (showAudioMenu) setShowAudioMenu(false);
          if (showSubtitleMenu) setShowSubtitleMenu(false);
          if (showSpeedMenu) setShowSpeedMenu(false);
          if (showSettings) setShowSettings(false);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMiniPreview, state.isPlaying, state.isFullscreen, state.volume, config.doubleTapSeek, isTVMode, showControls]);

  // Mouse/Touch handlers
  const handleMouseMove = useCallback(() => {
    if (!showControls && state.isPlaying) {
      setShowControls(true);
    }
  }, [showControls, state.isPlaying]);

  const handleMouseLeave = useCallback(() => {
    if (showControls && state.isPlaying && !isTVMode) {
      setShowControls(false);
    }
  }, [showControls, state.isPlaying, isTVMode]);

  // Player actions
  const play = useCallback(() => engineRef.current?.play(), []);
  const pause = useCallback(() => engineRef.current?.pause(), []);
  const skip = useCallback((seconds: number) => {
    const current = videoRef.current?.currentTime ?? 0;
    engineRef.current?.seek(current + seconds);
  }, []);
  
  const seek = useCallback((time: number) => engineRef.current?.seek(time), []);
  const setVolume = useCallback((vol: number) => engineRef.current?.setVolume(vol), []);
  const toggleMute = useCallback(() => engineRef.current?.setMuted(!state.isMuted), [state.isMuted]);
  const setRate = useCallback((rate: number) => engineRef.current?.setPlaybackRate(rate), []);

  const toggleQualityMenu = () => {
    const next = !showQualityMenu;
    setShowQualityMenu(next);
    if (next) { setShowAudioMenu(false); setShowSubtitleMenu(false); setShowSpeedMenu(false); }
  };
  const toggleAudioMenu = () => {
    const next = !showAudioMenu;
    setShowAudioMenu(next);
    if (next) { setShowQualityMenu(false); setShowSubtitleMenu(false); setShowSpeedMenu(false); }
  };
  const toggleSubtitleMenu = () => {
    const next = !showSubtitleMenu;
    setShowSubtitleMenu(next);
    if (next) { setShowQualityMenu(false); setShowAudioMenu(false); setShowSpeedMenu(false); }
  };
  const toggleSpeedMenu = () => {
    const next = !showSpeedMenu;
    setShowSpeedMenu(next);
    if (next) { setShowQualityMenu(false); setShowAudioMenu(false); setShowSubtitleMenu(false); }
  };
  const setQuality = useCallback((id: string) => {
    engineRef.current?.setQuality(id);
    setShowQualityMenu(false);
  }, []);
  
  const setAudioTrack = useCallback((id: string) => {
    engineRef.current?.setAudioTrack(id);
    setShowAudioMenu(false);
  }, []);
  
  const setSubtitleTrack = useCallback((id: string) => {
    engineRef.current?.setSubtitleTrack(id);
    setShowSubtitleMenu(false);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc: any = document;
    const active = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
    try {
      if (!active) {
        const el: any = containerRef.current;
        if (el?.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el?.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else if ((videoRef.current as any)?.webkitEnterFullscreen) {
          (videoRef.current as any).webkitEnterFullscreen();
        } else {
          throw new Error('Pantalla completa no soportada');
        }
      } else if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      }
    } catch (err) {
      console.warn('Fullscreen failed:', err);
    }
  }, []);

  const togglePIP = useCallback(async () => {
    if (state.isPIP) {
      await engineRef.current?.exitPIP();
    } else {
      await engineRef.current?.requestPIP();
    }
  }, [state.isPIP]);

  const formatTime = (seconds: number): string => {
    if (!isFinite(seconds)) return '0:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}` : `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatRate = (rate: number): string => (
    Number.isInteger(rate) ? String(rate) : rate.toFixed(2).replace(/0+$/, '')
  );

  const closeMenus = () => {
    setShowQualityMenu(false);
    setShowAudioMenu(false);
    setShowSubtitleMenu(false);
    setShowSpeedMenu(false);
  };

  // Close any open options menu when clicking elsewhere or pressing Escape
  useEffect(() => {
    if (!showQualityMenu && !showAudioMenu && !showSubtitleMenu && !showSpeedMenu) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-player-menu]')) return;
      closeMenus();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showQualityMenu, showAudioMenu, showSubtitleMenu, showSpeedMenu]);

  const renderAudioOptions = () => (
    state.availableAudioTracks.length === 0 ? (
      <div style={styles.menuMessage}>Sin pistas alternativas</div>
    ) : (
      state.availableAudioTracks.map(t => (
        <button
          key={t.id}
          style={{ ...styles.menuItem, ...(t.id === state.currentAudioTrack?.id ? styles.menuItemActive : {}) }}
          onClick={() => { setAudioTrack(t.id); closeMenus(); }}
          role="menuitemradio"
          aria-checked={t.id === state.currentAudioTrack?.id}
        >
          {t.label} ({t.language})
        </button>
      ))
    )
  );

  const renderSubtitleOptions = () => (
    <>
      <button
        style={{ ...styles.menuItem, ...(!state.currentSubtitleTrack ? styles.menuItemActive : {}) }}
        onClick={() => setSubtitleTrack('')}
        role="menuitemradio"
        aria-checked={!state.currentSubtitleTrack}
      >
        Desactivados
      </button>
      {state.availableSubtitleTracks.length === 0 ? (
        <div style={styles.menuMessage}>No incluye subtítulos</div>
      ) : (
        state.availableSubtitleTracks.map(t => (
          <button
            key={t.id}
            style={{ ...styles.menuItem, ...(t.id === state.currentSubtitleTrack?.id ? styles.menuItemActive : {}) }}
            onClick={() => { setSubtitleTrack(t.id); closeMenus(); }}
            role="menuitemradio"
            aria-checked={t.id === state.currentSubtitleTrack?.id}
          >
            {t.label} ({t.language}){t.isForced ? ' (Forzado)' : ''}
          </button>
        ))
      )}
    </>
  );

  const renderSpeedOptions = (compact = false) => (
    <div style={compact ? styles.speedGrid : undefined}>
      {PLAYBACK_RATES.map(rate => (
        <button
          key={rate}
          style={{
            ...styles.menuItem,
            ...(compact ? styles.menuItemCompact : {}),
            ...(Math.abs(state.playbackRate - rate) < 0.001 ? styles.menuItemActive : {}),
          }}
          onClick={() => { setRate(rate); setShowSpeedMenu(false); }}
          role="menuitemradio"
          aria-checked={Math.abs(state.playbackRate - rate) < 0.001}
        >
          {formatRate(rate)}x
        </button>
      ))}
    </div>
  );

  if (state.error) {
    return (
      <div style={styles.errorContainer}>
        <div style={styles.errorContent}>
          <h3>Error de reproducción</h3>
          <p>{state.error.message}</p>
          <div style={styles.errorActions}>
            <button style={styles.errorButton} onClick={() => window.location.reload()}>
              Recargar página
            </button>
            {onBack && (
              <button
                style={{ ...styles.errorButton, ...styles.errorButtonSecondary }}
                onClick={onBack}
              >
                Volver
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div 
      ref={containerRef}
      style={styles.container}
      className={isTVMode ? 'tv-mode' : ''}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleMouseMove}
      tabIndex={isMiniPreview ? -1 : 0}
      role="region"
      aria-label="Reproductor de video"
    >
      <video
        ref={videoRef}
        style={styles.video}
        playsInline
        disablePictureInPicture={!config.enablePIP}
      />

      {state.isBuffering && (
        <div style={styles.loadingOverlay}>
          <div style={styles.spinner} />
          <span>Cargando...</span>
        </div>
      )}

      {!isMiniPreview && showControls && (
        <>
          {/* Top bar - Info */}
          <div style={{ ...styles.topBar, ...(isCompact ? styles.topBarCompact : {}), ...(isNarrow ? styles.topBarNarrow : {}) }}>
            <div style={styles.topLeft}>
              {onBack && (
                <button
                  style={{ ...styles.backButton, ...(isCompact ? styles.backButtonCompact : {}), ...(isNarrow ? styles.backButtonNarrow : {}) }}
                  onClick={onBack}
                  title="Volver"
                  aria-label="Volver"
                >
                  <ArrowLeftIcon size={isNarrow ? 16 : isCompact ? 18 : 20} />
                </button>
              )}
              {content.poster && !isCompact && (
                <img src={content.poster} alt={content.name} style={styles.topPoster} />
              )}
              <div style={styles.topInfo}>
                <h3 style={{ ...styles.topTitle, ...(isCompact ? styles.topTitleCompact : {}), ...(isNarrow ? styles.topTitleNarrow : {}) }}>{content.name}</h3>
                <p style={styles.topMeta}>
                  {content.type === 'live'
                    ? 'EN VIVO'
                    : content.type === 'movie'
                    ? 'Película'
                    : content.type === 'episode'
                    ? `Episodio${content.seasonNumber ? ` · T${content.seasonNumber}` : ''}${content.episodeNumber ? ` E${content.episodeNumber}` : ''}`
                    : 'Serie'}
                  {!isLive && content.year && ` · ${content.year}`}
                </p>
              </div>
            </div>
            <div style={styles.topRight}>
              {state.error && (
                <span style={styles.errorBadge}>Error: {state.error.message}</span>
              )}
            </div>
          </div>

          {/* Bottom controls */}
          <div style={{ ...styles.bottomBar, ...(isCompact ? styles.bottomBarCompact : {}), ...(isNarrow ? styles.bottomBarNarrow : {}) }}>
            {/* Live streams have no seekable timeline */}
            {isLive ? (
              <div style={styles.liveIndicatorRow}>
                <span style={styles.liveDot} />
                <span style={styles.liveIndicatorText}>EN VIVO</span>
              </div>
            ) : (
              <div
                style={{ ...styles.progressRow, ...(isNarrow ? styles.progressRowNarrow : {}) }}
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
              >
                <span style={styles.timeDisplay}>{formatTime(state.currentTime)}</span>
                <div
                  className="player-progress-hit"
                  style={styles.progressHitArea}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!state.duration || !Number.isFinite(state.duration)) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    seek(state.duration * percent);
                  }}
                >
                  <div style={styles.progressBar}>
                    <div style={{ ...styles.progressBuffered, width: `${getBufferedPercent()}%` }} />
                    <div
                      style={{
                        ...styles.progressPlayed,
                        width: `${state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0}%`,
                      }}
                    />
                    <div
                      style={{
                        ...styles.progressHandle,
                        left: `${state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    data-player-seek="true"
                    min={0}
                    max={state.duration > 0 && Number.isFinite(state.duration) ? state.duration : 0}
                    step={1}
                    value={Number.isFinite(state.currentTime) ? state.currentTime : 0}
                    aria-label="Barra de progreso"
                    style={styles.progressRangeInput}
                    onClick={(e) => e.stopPropagation()}
                    onInput={(e) => {
                      const val = parseFloat((e.target as HTMLInputElement).value);
                      if (Number.isFinite(val)) seek(val);
                    }}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) seek(val);
                    }}
                  />
                </div>
                <span style={styles.timeDisplay}>{formatTime(state.duration)}</span>
              </div>
            )}

            <div style={styles.controlsRow}>
              {/* Playback controls (left) */}
              <div style={{ ...styles.centerControls, ...(isCompact ? styles.centerControlsCompact : {}), ...(isNarrow ? styles.centerControlsNarrow : {}) }}>
                <button 
                  style={buttonStyle}
                  onClick={skip.bind(null, -config.doubleTapSeek)}
                  title={`Retroceder ${config.doubleTapSeek}s`}
                  aria-label={`Retroceder ${config.doubleTapSeek} segundos`}
                >
                  <Replay10Icon size={isNarrow ? 16 : isCompact ? 19 : 21} />
                </button>
                <button 
                  style={playButtonStyle}
                  onClick={state.isPlaying ? pause : play}
                  title={state.isPlaying ? 'Pausar' : 'Reproducir'}
                  aria-label={state.isPlaying ? 'Pausar' : 'Reproducir'}
                >
                  {state.isPlaying ? <PauseIcon size={isNarrow ? 18 : isCompact ? 20 : 24} /> : <PlayIcon size={isNarrow ? 18 : isCompact ? 20 : 24} />}
                </button>
                <button 
                  style={buttonStyle}
                  onClick={skip.bind(null, config.doubleTapSeek)}
                  title={`Adelantar ${config.doubleTapSeek}s`}
                  aria-label={`Adelantar ${config.doubleTapSeek} segundos`}
                >
                  <Forward10Icon size={isNarrow ? 16 : isCompact ? 19 : 21} />
                </button>
              </div>

              {/* Right controls */}
              <div style={{ ...styles.rightControls, ...(isCompact ? styles.rightControlsCompact : {}), ...(isNarrow ? styles.rightControlsNarrow : {}) }}>
                {/* Volume: hidden on Tizen TV (physical remote controls TV volume) */}
                {!isTizenTV && (isCompact ? (
                  <button 
                    style={buttonStyle}
                    onClick={toggleMute}
                    title={state.isMuted ? 'Activar sonido' : 'Silenciar'}
                    aria-label={state.isMuted ? 'Activar sonido' : 'Silenciar'}
                  >
                    {volumeIcon}
                  </button>
                ) : (
                  <div style={styles.volumeControl}>
                    <button 
                      style={buttonStyle}
                      onClick={toggleMute}
                      title={state.isMuted ? 'Activar sonido' : 'Silenciar'}
                      aria-label={state.isMuted ? 'Activar sonido' : 'Silenciar'}
                    >
                      {volumeIcon}
                    </button>
                    <input
                      type="range"
                      style={styles.volumeSlider}
                      min="0"
                      max="1"
                      step="0.05"
                      value={state.volume}
                      onChange={(e) => setVolume(parseFloat(e.target.value))}
                      onMouseEnter={() => setShowControls(true)}
                    />
                  </div>
                ))}

                {/* Quality (only for HLS with several levels) */}
                {state.availableQualities.length > 1 && !isCompact && (
                  <div style={styles.menuWrapper} data-player-menu="true">
                    <button
                      style={buttonStyle}
                      onClick={toggleQualityMenu}
                      aria-expanded={showQualityMenu}
                      aria-haspopup="true"
                      title="Calidad"
                      aria-label="Calidad de video"
                    >
                      {state.currentQuality?.label || 'Auto'}
                    </button>
                    {showQualityMenu && (
                      <div style={styles.menu} role="menu">
                        {state.availableQualities.map(q => (
                          <button
                            key={q.id}
                            style={{ ...styles.menuItem, ...(q.id === state.currentQuality?.id ? styles.menuItemActive : {}) }}
                            onClick={() => setQuality(q.id)}
                            role="menuitemradio"
                            aria-checked={q.id === state.currentQuality?.id}
                          >
                            {q.label} {q.isAuto ? '(Auto)' : ''}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Audio tracks */}
                <div style={styles.menuWrapper} data-player-menu="true">
                  <button
                    style={buttonStyle}
                    onClick={toggleAudioMenu}
                    aria-expanded={showAudioMenu}
                    aria-haspopup="true"
                    title="Pista de audio"
                    aria-label="Pista de audio"
                  >
                    <AudioTrackIcon size={iconSize} />
                  </button>
                  {showAudioMenu && !isCompact && (
                    <div style={styles.menu} role="menu">
                      {renderAudioOptions()}
                    </div>
                  )}
                </div>

                {/* Subtitles */}
                <div style={styles.menuWrapper} data-player-menu="true">
                  <button
                    style={{ ...buttonStyle, ...(state.currentSubtitleTrack ? styles.controlButtonActive : {}) }}
                    onClick={toggleSubtitleMenu}
                    aria-expanded={showSubtitleMenu}
                    aria-haspopup="true"
                    title="Subtítulos"
                    aria-label="Subtítulos"
                  >
                    <SubtitlesIcon size={iconSize} />
                  </button>
                  {showSubtitleMenu && !isCompact && (
                    <div style={styles.menu} role="menu">
                      {renderSubtitleOptions()}
                    </div>
                  )}
                </div>

                {/* Playback speed */}
                <div style={styles.menuWrapper} data-player-menu="true">
                  <button
                    style={{ ...buttonStyle, ...styles.speedButton, ...(isCompact ? styles.speedButtonCompact : {}), ...(isNarrow ? styles.speedButtonNarrow : {}) }}
                    onClick={toggleSpeedMenu}
                    aria-expanded={showSpeedMenu}
                    aria-haspopup="true"
                    title="Velocidad de reproducción"
                    aria-label={`Velocidad de reproducción ${formatRate(state.playbackRate)}x`}
                  >
                    {formatRate(state.playbackRate)}x
                  </button>
                  {showSpeedMenu && !isCompact && (
                    <div style={styles.menu} role="menu">
                      {renderSpeedOptions()}
                    </div>
                  )}
                </div>

                {/* Fullscreen / PIP (hidden on Tizen TV since app is already fullscreen) */}
                {!isTizenTV && (
                  <button 
                    style={buttonStyle}
                    onClick={toggleFullscreen}
                    title={state.isFullscreen ? 'Salir pantalla completa' : 'Pantalla completa'}
                    aria-label={state.isFullscreen ? 'Salir pantalla completa' : 'Pantalla completa'}
                  >
                    {state.isFullscreen ? <FullscreenExitIcon size={iconSize} /> : <FullscreenIcon size={iconSize} />}
                  </button>
                )}
                {!isTizenTV && config.enablePIP && !isCompact && (
                  <button 
                    style={buttonStyle}
                    onClick={togglePIP}
                    title={state.isPIP ? 'Salir de imagen en imagen' : 'Imagen en imagen'}
                    aria-label={state.isPIP ? 'Salir de imagen en imagen' : 'Imagen en imagen'}
                  >
                    <PipIcon size={iconSize} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Compact menus: a small overlay panel so they never clip outside the 16:9 player */}
          {isCompact && (showAudioMenu || showSubtitleMenu || showSpeedMenu) && (
            <div style={styles.mobileMenuBackdrop} onClick={closeMenus}>
              <div style={styles.mobileMenuPanel} data-player-menu="true" onClick={(e) => e.stopPropagation()}>
                <div style={styles.mobileMenuHeader}>
                  <span style={styles.mobileMenuTitle}>
                    {showAudioMenu ? 'Audio' : showSubtitleMenu ? 'Subtítulos' : 'Velocidad'}
                  </span>
                  <button style={styles.mobileMenuClose} onClick={closeMenus} aria-label="Cerrar menú">
                    <CloseIcon size={18} />
                  </button>
                </div>
                <div style={styles.mobileMenuList} role="menu">
                  {showAudioMenu && renderAudioOptions()}
                  {showSubtitleMenu && renderSubtitleOptions()}
                  {showSpeedMenu && renderSpeedOptions(true)}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Tap/Click to toggle controls */}
      <div
        style={styles.tapArea}
        onClick={() => setShowControls(!showControls)}
        onDoubleClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (e.clientX < rect.width / 2) {
            skip(-config.doubleTapSeek);
          } else {
            skip(config.doubleTapSeek);
          }
        }}
      />
    </div>
  );
}

function getBufferedPercent(): number {
  // This would need access to video.buffered - simplified
  return 0;
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: 'relative',
    width: '100%',
    height: '100%',
    minHeight: 0,
    background: '#000',
    borderRadius: '8px',
    overflow: 'hidden',
    touchAction: 'none'
  },
  video: {
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    display: 'block'
  },
  loadingOverlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1rem',
    background: 'rgba(0,0,0,0.8)',
    color: '#fff',
    zIndex: 10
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
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#000',
    zIndex: 20
  },
  errorContent: {
    textAlign: 'center',
    padding: '2rem',
    background: '#141414',
    borderRadius: '12px',
    border: '1px solid #2a2a2a',
    maxWidth: 'calc(100% - 2rem)'
  },
  errorActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.75rem',
    justifyContent: 'center'
  },
  errorButton: {
    marginTop: '1rem',
    padding: '0.75rem 1.5rem',
    background: '#e50914',
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  errorButtonSecondary: {
    background: '#2a2a2a',
    color: '#e5e5e5'
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    padding: '1rem 1rem 1.5rem',
    background: 'linear-gradient(to bottom, rgba(0,0,0,0.8), transparent)',
    zIndex: 5,
    pointerEvents: 'none'
  },
  topBarCompact: {
    padding: '0.6rem 0.75rem 1.25rem'
  },
  topBarNarrow: {
    padding: '0.4rem 0.5rem 1rem'
  },
  topLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.85rem',
    pointerEvents: 'auto'
  },
  backButton: {
    flex: '0 0 auto',
    width: '40px',
    height: '40px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    background: 'rgba(0,0,0,0.45)',
    border: '1px solid rgba(255,255,255,0.25)',
    borderRadius: '50%',
    color: '#fff',
    cursor: 'pointer'
  },
  backButtonCompact: {
    width: '34px',
    height: '34px'
  },
  backButtonNarrow: {
    width: '30px',
    height: '30px'
  },
  topPoster: {
    width: '60px',
    height: '90px',
    objectFit: 'cover',
    borderRadius: '4px'
  },
  topInfo: {
    minWidth: 0
  },
  topTitle: {
    margin: '0 0 0.25rem',
    fontSize: '1.1rem',
    fontWeight: '600',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '300px'
  },
  topTitleCompact: {
    fontSize: '0.95rem',
    maxWidth: 'calc(100vw - 5.5rem)'
  },
  topTitleNarrow: {
    fontSize: '0.85rem',
    maxWidth: 'calc(100vw - 4.75rem)'
  },
  topMeta: {
    margin: 0,
    fontSize: '0.8rem',
    color: '#b3b3b3'
  },
  topRight: {
    display: 'flex',
    gap: '0.5rem',
    pointerEvents: 'auto'
  },
  errorBadge: {
    padding: '0.25rem 0.75rem',
    background: '#e50914',
    color: '#fff',
    borderRadius: '4px',
    fontSize: '0.8rem',
    fontWeight: '500'
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: '1rem',
    background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
    zIndex: 5,
    pointerEvents: 'auto'
  },
  bottomBarCompact: {
    padding: '0.5rem 0.75rem 0.625rem'
  },
  bottomBarNarrow: {
    padding: '0.35rem 0.5rem 0.45rem'
  },
  liveIndicatorRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    marginBottom: '0.45rem'
  },
  liveDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: '#e50914',
    boxShadow: '0 0 8px rgba(229, 9, 20, 0.8)'
  },
  liveIndicatorText: {
    fontSize: '0.72rem',
    fontWeight: 700,
    letterSpacing: '0.08em',
    color: '#e5e5e5'
  },
  progressContainer: {
    marginBottom: '0.5rem'
  },
  progressRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    marginBottom: '0.6rem'
  },
  progressRowNarrow: {
    gap: '0.4rem',
    marginBottom: '0.45rem'
  },
  progressHitArea: {
    position: 'relative',
    flex: 1,
    height: '28px',
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    touchAction: 'none'
  },
  progressBar: {
    position: 'relative',
    width: '100%',
    height: '6px',
    background: 'rgba(255,255,255,0.3)',
    borderRadius: '3px',
    pointerEvents: 'none'
  },
  progressRangeInput: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'pointer',
    zIndex: 3
  },
  progressBuffered: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    background: 'rgba(255,255,255,0.5)',
    borderRadius: '3px'
  },
  progressPlayed: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    background: '#e50914',
    borderRadius: '3px',
    transition: 'width 0.1s linear'
  },
  progressHandle: {
    position: 'absolute',
    top: '50%',
    width: '14px',
    height: '14px',
    transform: 'translate(-50%, -50%)',
    background: '#fff',
    borderRadius: '50%',
    boxShadow: '0 2px 6px rgba(0,0,0,0.45)',
    pointerEvents: 'none'
  },
  timeDisplay: {
    fontSize: '0.75rem',
    color: '#d0d0d0',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    minWidth: '3.25rem',
    textAlign: 'center'
  },
  controlsRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem'
  },
  centerControls: {
    display: 'flex',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: '1rem',
    marginBottom: 0
  },
  centerControlsCompact: {
    gap: '0.5rem'
  },
  centerControlsNarrow: {
    gap: '0.25rem'
  },
  controlButton: {
    background: 'rgba(255,255,255,0.1)',
    border: 'none',
    color: '#fff',
    width: '44px',
    height: '44px',
    borderRadius: '50%',
    fontSize: '1.25rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'background 0.2s, transform 0.1s',
    backdropFilter: 'blur(4px)'
  },
  playButton: {
    background: '#e50914',
    width: '56px',
    height: '56px',
    fontSize: '1.5rem',
    boxShadow: '0 4px 12px rgba(229, 9, 20, 0.4)'
  },
  controlButtonCompact: {
    width: '38px',
    height: '38px',
    fontSize: '1rem'
  },
  controlButtonNarrow: {
    width: '32px',
    height: '32px',
    fontSize: '0.85rem'
  },
  playButtonCompact: {
    width: '46px',
    height: '46px',
    fontSize: '1.2rem'
  },
  playButtonNarrow: {
    width: '40px',
    height: '40px',
    fontSize: '1.05rem'
  },
  rightControls: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    justifySelf: 'end',
    flexWrap: 'nowrap',
    columnGap: '0.5rem',
    rowGap: '0.5rem',
    maxWidth: '100%'
  },
  rightControlsCompact: {
    columnGap: '0.25rem',
    rowGap: '0'
  },
  rightControlsNarrow: {
    columnGap: '0.125rem',
    rowGap: '0'
  },
  volumeControl: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem'
  },
  volumeSlider: {
    width: '80px',
    height: '4px',
    accentColor: '#e50914',
    cursor: 'pointer'
  },
  menuWrapper: {
    position: 'relative'
  },
  menu: {
    position: 'absolute',
    bottom: '100%',
    right: 0,
    marginBottom: '0.5rem',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '8px',
    overflow: 'hidden',
    minWidth: '160px',
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
    zIndex: 20
  },
  menuItem: {
    display: 'block',
    width: '100%',
    padding: '0.75rem 1rem',
    background: 'transparent',
    border: 'none',
    color: '#e5e5e5',
    textAlign: 'left',
    fontSize: '0.9rem',
    cursor: 'pointer',
    transition: 'background 0.15s'
  },
  menuItemActive: {
    background: '#e50914',
    color: '#fff'
  },
  menuMessage: {
    padding: '0.75rem 1rem',
    fontSize: '0.8rem',
    lineHeight: 1.35,
    color: '#9a9a9a',
    maxWidth: '250px'
  },
  controlButtonActive: {
    background: 'rgba(229, 9, 20, 0.3)',
    boxShadow: 'inset 0 0 0 1px #e50914'
  },
  speedButton: {
    width: 'auto',
    minWidth: '48px',
    padding: '0 0.65rem',
    borderRadius: '22px',
    fontSize: '0.95rem',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums'
  },
  speedButtonCompact: {
    minWidth: '40px',
    padding: '0 0.35rem',
    fontSize: '0.8rem'
  },
  speedButtonNarrow: {
    minWidth: '32px',
    padding: '0 0.2rem',
    fontSize: '0.72rem'
  },
  mobileMenuBackdrop: {
    position: 'absolute',
    inset: 0,
    zIndex: 30,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0.75rem',
    background: 'rgba(0,0,0,0.72)'
  },
  mobileMenuPanel: {
    width: '100%',
    maxWidth: '320px',
    maxHeight: '100%',
    display: 'flex',
    flexDirection: 'column',
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: '10px',
    overflow: 'hidden',
    boxShadow: '0 10px 30px rgba(0,0,0,0.6)'
  },
  mobileMenuHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.35rem 0.4rem 0.35rem 0.85rem',
    borderBottom: '1px solid #2c2c2c',
    flex: '0 0 auto'
  },
  mobileMenuTitle: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#fff'
  },
  mobileMenuClose: {
    width: '32px',
    height: '32px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    border: 'none',
    borderRadius: '6px',
    color: '#fff'
  },
  mobileMenuList: {
    flex: '1 1 auto',
    overflowY: 'auto',
    padding: '0.25rem 0'
  },
  speedGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '0.25rem',
    padding: '0.25rem'
  },
  menuItemCompact: {
    padding: '0.55rem 0.25rem',
    textAlign: 'center',
    borderRadius: '6px',
    fontSize: '0.82rem'
  },
  tapArea: {
    position: 'absolute',
    inset: 0,
    zIndex: 1,
    cursor: 'pointer'
  }
};

// Add keyframes
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  
  .tv-mode .controlButton:focus,
  .tv-mode .menuItem:focus,
  .tv-mode video:focus {
    outline: 3px solid #e50914 !important;
    outline-offset: 2px !important;
  }
  
  .volumeSlider::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 14px;
    height: 14px;
    background: #e50914;
    border-radius: 50%;
    cursor: pointer;
  }
  
  .progressBar:hover .progressHandle {
    opacity: 1 !important;
  }
`;
document.head.appendChild(styleSheet);

export default Player;