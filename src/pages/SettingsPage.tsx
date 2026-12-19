// STREAMBOX - Settings Page (Clean & Functional)

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { storage } from '../services/storage';
import { createXtreamSync } from '../services/xtream/sync';
import { Provider } from '../models';
import { getParentalConfig, saveParentalConfig, ParentalConfig } from '../services/parental';
import {
  getSyncCode,
  setSyncCode,
  generateSyncCode,
  getQrPairingUrl,
  pushSyncToCloud,
  pullSyncFromCloud,
  scheduleCloudPush,
} from '../services/syncCloud';
import { getTmdbApiKey, setTmdbApiKey } from '../services/tmdb';
import { useTVMode } from '../hooks/useTVMode';
import {
  SettingsIcon,
  LockIcon,
  InfoIcon,
  TvIcon,
  TrashIcon,
  GithubIcon,
  MonitorIcon as DesktopIcon,
  SmartphoneIcon as MobileIcon,
  TvIcon as SmartTvIcon,
  GamepadIcon as ControllerIcon,
} from '../components/ui/Icons';
import '../styles/catalog.css';

type ExternalPlayerId = '' | 'vlc' | 'outplayer' | 'infuse';
const IOS_AUTO_PLAYER_KEY = 'streambox_ios_auto_player';
const UPNEXT_SECONDS_KEY = 'streambox_upnext_seconds';

function getSavedUpNextSeconds(): number {
  try {
    const raw = localStorage.getItem(UPNEXT_SECONDS_KEY);
    if (raw !== null) {
      const n = parseInt(raw, 10);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  } catch {
    // ignore
  }
  return 60;
}

function getSavedAutoPlayer(): ExternalPlayerId {
  try {
    const val = localStorage.getItem(IOS_AUTO_PLAYER_KEY);
    if (val === 'vlc' || val === 'outplayer' || val === 'infuse') return val;
  } catch {
    // ignore storage errors
  }
  return '';
}

export function SettingsPage() {
  const { isTVMode, toggleTVMode } = useTVMode();
  const [searchParams] = useSearchParams();
  const isTizenTV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
  const [activeTab, setActiveTab] = useState<'general' | 'sync' | 'data' | 'about'>('general');
  const [autoPlayer, setAutoPlayer] = useState<ExternalPlayerId>(() => getSavedAutoPlayer());
  const [upNextSeconds, setUpNextSeconds] = useState<number>(() => getSavedUpNextSeconds());
  const [parental, setParental] = useState<ParentalConfig>(() => getParentalConfig());
  const [syncCode, setSyncCodeState] = useState<string>(() => getSyncCode() || generateSyncCode());
  const [syncBusy, setSyncBusy] = useState(false);
  const [tmdbKey, setTmdbKeyState] = useState<string>(() => getTmdbApiKey());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const pairCode = searchParams.get('pair');
    const tab = searchParams.get('tab');
    if (pairCode) {
      const clean = setSyncCode(pairCode);
      setSyncCodeState(clean);
      setActiveTab('sync');
      // Auto-pull and sync catalog when arriving via QR link
      void runCloudPullAndSyncCatalog(clean);
    } else if (tab === 'sync') {
      setActiveTab('sync');
    }
  }, [searchParams]);

  const handleCloudPush = async () => {
    setSyncBusy(true);
    try {
      await pushSyncToCloud(syncCode);
      showToast('Datos subidos a la nube');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al subir a la nube');
    } finally {
      setSyncBusy(false);
    }
  };

  const syncImportedProvidersCatalog = async () => {
    try {
      const allProviders = (await storage.providers.getAll()) as Provider[];
      const xtreamProviders = allProviders.filter((p) => p.type === 'xtream' && p.isEnabled !== false);
      if (xtreamProviders.length === 0) return;

      showToast('Descargando catálogo automáticamente...');
      let totalAdded = 0;
      for (const provider of xtreamProviders) {
        try {
          const syncService = createXtreamSync(provider);
          const result = await syncService.syncAll();
          totalAdded += result.content.added + result.content.updated;
        } catch {
          // continue with next provider
        }
      }
      if (totalAdded > 0) {
        showToast(`Catálogo descargado (${totalAdded} elementos)`);
      }
    } catch {
      // ignore background sync errors
    }
  };

  const runCloudPullAndSyncCatalog = async (codeToPull: string) => {
    setSyncBusy(true);
    try {
      const res = await pullSyncFromCloud(codeToPull);
      showToast(`Sincronizado: ${res.providers} prov., ${res.favorites} fav.`);
      if (res.providers > 0) {
        await syncImportedProvidersCatalog();
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al descargar de la nube');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleCloudPull = async () => {
    await runCloudPullAndSyncCatalog(syncCode);
  };

  const handleToggleParental = (checked: boolean) => {
    if (!checked && parental.pin) {
      const entered = window.prompt('Ingresa tu PIN de 4 dígitos para desactivar el control parental:');
      if (entered !== parental.pin) {
        alert('PIN incorrecto');
        return;
      }
    }
    const next: ParentalConfig = { ...parental, hideAdult: checked };
    setParental(next);
    saveParentalConfig(next);
    showToast(checked ? 'Contenido para adultos oculto' : 'Control parental desactivado');
  };

  const handleSetPin = () => {
    if (parental.pin) {
      const current = window.prompt('Ingresa tu PIN actual:');
      if (current !== parental.pin) {
        alert('PIN actual incorrecto');
        return;
      }
    }
    const newPin = window.prompt('Ingresa un nuevo PIN de 4 dígitos (déjalo vacío para quitarlo):');
    if (newPin === null) return;
    const clean = newPin.trim();
    if (clean && !/^\d{4}$/.test(clean)) {
      alert('El PIN debe ser de exactamente 4 números.');
      return;
    }
    const next: ParentalConfig = {
      hideAdult: clean ? true : parental.hideAdult,
      pin: clean,
    };
    setParental(next);
    saveParentalConfig(next);
    showToast(clean ? 'PIN parental guardado' : 'PIN parental eliminado');
  };

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 2500);
  };

  const handleAutoPlayerChange = (playerId: ExternalPlayerId) => {
    setAutoPlayer(playerId);
    try {
      if (playerId) localStorage.setItem(IOS_AUTO_PLAYER_KEY, playerId);
      else localStorage.removeItem(IOS_AUTO_PLAYER_KEY);
      showToast('Preferencia guardada');
    } catch {
      // ignore
    }
  };

  const handleClearProgress = async () => {
    if (!confirm('¿Limpiar todo el historial de "Continuar viendo"?')) return;
    try {
      const all = await storage.progress.getAll();
      for (const item of all) {
        await storage.progress.remove(item.id);
      }
      scheduleCloudPush();
      showToast('Historial de reproducción eliminado');
    } catch (err) {
      console.error('Error clearing progress:', err);
    }
  };

  const handleClearFavorites = async () => {
    if (!confirm('¿Eliminar todos tus Favoritos y tu Lista para ver?')) return;
    try {
      const [favs, watch] = await Promise.all([
        storage.favorites.getAll(),
        storage.watchlist.getAll(),
      ]);
      for (const f of favs) await storage.favorites.remove(f.contentId);
      for (const w of watch) await storage.watchlist.remove(w.contentId);
      scheduleCloudPush();
      showToast('Favoritos y lista eliminados');
    } catch (err) {
      console.error('Error clearing favorites:', err);
    }
  };

  const handleClearAllData = async () => {
    if (!confirm('¿Eliminar TODOS los datos locales (proveedores, catálogo, favoritos y progreso)?')) return;
    try {
      await storage.maintenance.clearAllData();
      localStorage.removeItem(IOS_AUTO_PLAYER_KEY);
      setAutoPlayer('');
      showToast('Datos locales eliminados');
    } catch (err) {
      console.error('Error clearing all data:', err);
    }
  };

  const tabs = [
    { id: 'general' as const, label: 'General', icon: <SettingsIcon size={20} /> },
    { id: 'sync' as const, label: 'Sincronizar / QR', icon: <TvIcon size={20} /> },
    { id: 'data' as const, label: 'Datos locales', icon: <LockIcon size={20} /> },
    { id: 'about' as const, label: 'Acerca de', icon: <InfoIcon size={20} /> },
  ];

  return (
    <div className="catalog-page providers-page">
      <div className="catalog-body">
        <header className="settings-header">
          <h1 className="settings-title">Ajustes</h1>
        </header>

        {toast && (
          <div className="settings-toast settings-toast--saved" role="status">
            ✓ {toast}
          </div>
        )}

        <div className="settings-layout">
          <nav className="settings-tab-bar" role="tablist" aria-label="Categorías de ajustes">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`settings-tab-btn${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span className="settings-tab-icon">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="settings-panel-container" role="tabpanel">
            {activeTab === 'general' && (
              <div className="settings-panel">
                {!isTizenTV && (
                  <section className="settings-section">
                    <h2 className="settings-section-title">Interfaz</h2>
                    <label className="settings-toggle-row">
                      <div className="settings-toggle-info">
                        <span className="settings-toggle-label">Modo TV</span>
                        <span className="settings-toggle-desc">
                          Activa navegación optimizada para control remoto y pantalla grande
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        className="settings-toggle-input"
                        checked={isTVMode}
                        onChange={() => {
                          toggleTVMode();
                          showToast(isTVMode ? 'Modo TV desactivado' : 'Modo TV activado');
                        }}
                      />
                    </label>
                  </section>
                )}

                {!isTizenTV && (
                  <section className="settings-section">
                    <h2 className="settings-section-title">Reproductor en iPhone / iPad</h2>
                    <p className="settings-description">
                      Elige si quieres abrir automáticamente los videos en una app externa compatible con MKV, múltiples audios y subtítulos.
                    </p>
                    <div className="settings-field-group">
                      <label className="settings-label" htmlFor="ios-auto-player">
                        App externa por defecto
                      </label>
                      <select
                        id="ios-auto-player"
                        className="settings-select"
                        value={autoPlayer}
                        onChange={(e) => handleAutoPlayerChange(e.target.value as ExternalPlayerId)}
                      >
                        <option value="">Preguntar (usar reproductor web)</option>
                        <option value="vlc">Abrir siempre en VLC</option>
                        <option value="outplayer">Abrir siempre en Outplayer</option>
                        <option value="infuse">Abrir siempre en Infuse</option>
                      </select>
                    </div>
                  </section>
                )}

                <section className="settings-section">
                  <h2 className="settings-section-title">Siguiente episodio (créditos)</h2>
                  <p className="settings-description">
                    Elige cuántos segundos antes de terminar un capítulo quieres que aparezca el botón flotante de "Siguiente episodio".
                  </p>
                  <div className="provider-type-pills" role="group" aria-label="Tiempo para botón de siguiente episodio">
                    {[
                      { value: 0, label: 'Desactivado' },
                      { value: 30, label: '30 seg' },
                      { value: 45, label: '45 seg' },
                      { value: 60, label: '1 min' },
                      { value: 90, label: '1:30 min' },
                      { value: 120, label: '2 min' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`catalog-chip${upNextSeconds === opt.value ? ' is-active' : ''}`}
                        aria-pressed={upNextSeconds === opt.value}
                        onClick={() => {
                          setUpNextSeconds(opt.value);
                          try {
                            localStorage.setItem(UPNEXT_SECONDS_KEY, String(opt.value));
                          } catch {
                            // ignore
                          }
                          showToast('Preferencia guardada');
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="settings-section">
                  <h2 className="settings-section-title">Control parental</h2>
                  <label className="settings-toggle-row">
                    <div className="settings-toggle-info">
                      <span className="settings-toggle-label">Ocultar contenido para adultos</span>
                      <span className="settings-toggle-desc">
                        Filtra categorías y títulos +18 en Películas, Series, TV en vivo y Búsqueda
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      className="settings-toggle-input"
                      checked={parental.hideAdult}
                      onChange={(e) => handleToggleParental(e.target.checked)}
                    />
                  </label>
                  <div style={{ marginTop: '10px' }}>
                    <button type="button" className="btn-ghost" onClick={handleSetPin}>
                      <LockIcon size={16} /> {parental.pin ? 'Cambiar o quitar PIN (4 dígitos)' : 'Configurar PIN de 4 dígitos'}
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <h2 className="settings-section-title">Metadatos TMDB (opcional)</h2>
                  <p className="settings-description">
                    Agrega tu API key gratuita de TMDB (themoviedb.org) para enriquecer sinopsis en español, calificaciones y pósters HD.
                  </p>
                  <div className="settings-field-group">
                    <label className="settings-label" htmlFor="tmdb-api-key">API Key de TMDB</label>
                    <input
                      id="tmdb-api-key"
                      type="text"
                      className="settings-input"
                      value={tmdbKey}
                      onChange={(e) => {
                        setTmdbKeyState(e.target.value);
                        setTmdbApiKey(e.target.value);
                      }}
                      placeholder="Ej: a1b2c3d4e5f6..."
                    />
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'sync' && (
              <div className="settings-panel">
                <section className="settings-section">
                  <h2 className="settings-section-title">Vincular dispositivos con código QR</h2>
                  <p className="settings-description">
                    Escanea este código QR con tu iPhone para enviar tus proveedores, favoritos, perfiles y progreso a tu Samsung TV sin escribir con el control remoto.
                  </p>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'center', marginBottom: '20px' }}>
                    <img
                      src={getQrPairingUrl(syncCode)}
                      alt={`QR de vinculación ${syncCode}`}
                      style={{ width: 180, height: 180, borderRadius: 14, border: '1px solid rgba(255,255,255,0.12)', background: '#141418' }}
                    />
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <label className="settings-label" htmlFor="sync-code-input">Código de vinculación</label>
                      <input
                        id="sync-code-input"
                        type="text"
                        className="settings-input"
                        value={syncCode}
                        onChange={(e) => setSyncCodeState(setSyncCode(e.target.value))}
                        placeholder="SBX-XXXXXX"
                        style={{ marginBottom: '12px', fontWeight: 700, letterSpacing: '0.1em' }}
                      />
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        <button type="button" className="btn-primary" disabled={syncBusy} onClick={handleCloudPush}>
                          {syncBusy ? 'Sincronizando...' : 'Subir a la nube'}
                        </button>
                        <button type="button" className="btn-ghost" disabled={syncBusy} onClick={handleCloudPull}>
                          Descargar en este dispositivo
                        </button>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => {
                            const next = generateSyncCode();
                            setSyncCodeState(next);
                            showToast('Nuevo código generado');
                          }}
                        >
                          Nuevo código
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'data' && (
              <div className="settings-panel">
                <section className="settings-section">
                  <h2 className="settings-section-title">Almacenamiento local</h2>
                  <p className="settings-description">
                    Todos tus proveedores, catálogo, favoritos y progreso se guardan únicamente en tu dispositivo (IndexedDB y localStorage).
                  </p>

                  <div className="settings-actions" style={{ justifyContent: 'flex-start', borderTop: 0, paddingTop: 0, marginTop: 0 }}>
                    <button type="button" className="btn-ghost" onClick={handleClearProgress}>
                      <TrashIcon size={16} /> Limpiar "Continuar viendo"
                    </button>
                    <button type="button" className="btn-ghost" onClick={handleClearFavorites}>
                      <TrashIcon size={16} /> Limpiar Favoritos y Lista
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <h2 className="settings-section-title">Zona de peligro</h2>
                  <p className="settings-description">
                    Elimina todos los proveedores configurados, el catálogo sincronizado, favoritos y progreso guardado.
                  </p>
                  <button
                    type="button"
                    className="btn-ghost settings-btn--danger"
                    onClick={handleClearAllData}
                  >
                    <TrashIcon size={16} /> Eliminar todos los datos locales
                  </button>
                </section>
              </div>
            )}

            {activeTab === 'about' && (
              <div className="settings-panel">
                <div className="settings-about-card">
                  <div className="settings-about-logo">
                    <TvIcon size={48} />
                  </div>
                  <h2 className="settings-about-title">STREAMBOX</h2>
                  <p className="settings-about-version">Versión 1.0.0</p>
                  <p className="settings-about-description">
                    Plataforma multimedia PWA para IPTV, películas y series. Compatible con listas M3U/M3U8 y Xtream Codes.
                  </p>

                  <div className="settings-about-links">
                    <a
                      href="https://github.com/IramGro/StreamBox"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="settings-about-link"
                    >
                      <GithubIcon size={16} /> Repositorio en GitHub
                    </a>
                  </div>

                  <div className="settings-about-credits">
                    <h3>Compatibilidad</h3>
                    <ul>
                      <li><DesktopIcon size={16} /> Escritorio (Chrome, Firefox, Safari, Edge)</li>
                      <li><MobileIcon size={16} /> Móvil (iOS Safari + VLC/Outplayer/Infuse, Android)</li>
                      <li><SmartTvIcon size={16} /> Smart TV / Modo TV</li>
                      <li><ControllerIcon size={16} /> Control remoto / Teclado</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
