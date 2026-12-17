// STREAMBOX - Settings Page (Clean & Functional)

import React, { useState } from 'react';
import { storage } from '../services/storage';
import { getParentalConfig, saveParentalConfig, ParentalConfig } from '../services/parental';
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
  const isTizenTV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
  const [activeTab, setActiveTab] = useState<'general' | 'data' | 'about'>('general');
  const [autoPlayer, setAutoPlayer] = useState<ExternalPlayerId>(() => getSavedAutoPlayer());
  const [parental, setParental] = useState<ParentalConfig>(() => getParentalConfig());
  const [toast, setToast] = useState<string | null>(null);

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
