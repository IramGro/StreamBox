// STREAMBOX - Settings Page (Premium)

import React, { useState, useEffect } from 'react';
import { storage } from '../services/storage';
import { useTVMode } from '../hooks/useTVMode';
import { AppSettings, UISettings, PlayerSettings, ProviderSettings, PrivacySettings } from '../models';
import {
  SettingsIcon, MovieIcon, ProvidersIcon,
  LockIcon, InfoIcon, DownloadIcon, UploadIcon,
  RefreshIcon, MonitorIcon, SmartphoneIcon,
  TvIcon, GamepadIcon, SaveIcon, TrashIcon,
  GithubIcon, BugIcon, MonitorIcon as DesktopIcon,
  SmartphoneIcon as MobileIcon, TvIcon as SmartTvIcon,
  GamepadIcon as ControllerIcon
} from '../components/ui/Icons';
import '../styles/catalog.css';

const DEFAULT_SETTINGS: AppSettings = {
  ui: {
    theme: 'dark',
    accentColor: '#e50914',
    fontSize: 'medium',
    reduceMotion: false,
    highContrast: false,
    tvMode: false,
    compactMode: false,
    showAdultContent: false,
    language: 'es',
    region: 'ES'
  },
  player: {
    autoPlay: true,
    autoPlayNext: true,
    skipIntro: false,
    skipCredits: false,
    defaultVolume: 0.8,
    defaultPlaybackRate: 1,
    preferredQuality: 'auto',
    preferredAudioLanguage: 'es',
    preferredSubtitleLanguage: 'es',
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
    showBuffering: true,
    doubleTapSeek: 10,
    swipeSeek: true
  },
  providers: {
    autoUpdate: false,
    updateInterval: 24,
    concurrentConnections: 3,
    timeout: 30,
    retryAttempts: 3,
    userAgent: 'STREAMBOX/1.0'
  },
  privacy: {
    analytics: false,
    crashReporting: false,
    historyRetentionDays: 90,
    progressRetentionDays: 365,
    allowExternalMetadata: true
  },
  version: '1.0.0',
  lastMigration: Date.now()
};

export function SettingsPage() {
  const { isTVMode, toggleTVMode } = useTVMode();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<'ui' | 'player' | 'providers' | 'privacy' | 'about'>('ui');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const savedSettings = await storage.settings.get();
      if (savedSettings) {
        setSettings({ ...DEFAULT_SETTINGS, ...savedSettings });
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await storage.settings.save(settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      console.error('Failed to save settings:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm('¿Restablecer todos los ajustes a valores por defecto?')) return;
    setSettings(DEFAULT_SETTINGS);
    await storage.settings.save(DEFAULT_SETTINGS);
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `streambox-settings-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        setSettings({ ...DEFAULT_SETTINGS, ...imported });
        await storage.settings.save({ ...DEFAULT_SETTINGS, ...imported });
      } catch (err) {
        console.error('Failed to import settings:', err);
        alert('Error importando ajustes: archivo inválido');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updateSetting = (section: keyof AppSettings, value: Record<string, any>) => {
    setSettings(prev => ({
      ...prev,
      [section]: { ...(prev[section] as Record<string, any>), ...value }
    }));
  };

  const tabs = [
    { id: 'ui', label: 'Interfaz', icon: <SettingsIcon size={20} /> },
    { id: 'player', label: 'Reproductor', icon: <MovieIcon size={20} /> },
    { id: 'providers', label: 'Proveedores', icon: <ProvidersIcon size={20} /> },
    { id: 'privacy', label: 'Privacidad', icon: <LockIcon size={20} /> },
    { id: 'about', label: 'Acerca de', icon: <InfoIcon size={20} /> }
  ];

  if (isTVMode) {
    return <SettingsTVMode {...{ settings, activeTab, setActiveTab, tabs, updating: saving }} />;
  }

  return (
    <div className="settings-page">
      <header className="settings-header">
        <h1 className="settings-title">Ajustes</h1>
      </header>

      {saved && (
        <div className="settings-toast settings-toast--saved">
          ✅ Ajustes guardados
        </div>
      )}

      {isTVMode ? (
        <SettingsTVMode {...{ settings, activeTab, setActiveTab, tabs, saving, toggleTVMode }} />
      ) : (
        <>
          {/* Sidebar tabs */}
          <nav className="settings-tab-bar" role="tablist" aria-label="Categorías de ajustes">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`settings-tab-btn${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id as any)}
              >
                <span className="settings-tab-icon">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Content panels */}
          <div className="settings-panel-container" role="tabpanel">
            {activeTab === 'ui' && <UISettingsPanel settings={settings.ui} onChange={v => updateSetting('ui', v)} />}
            {activeTab === 'player' && <PlayerSettingsPanel settings={settings.player} onChange={v => updateSetting('player', v)} />}
            {activeTab === 'providers' && <ProviderSettingsPanel settings={settings.providers} onChange={v => updateSetting('providers', v)} />}
            {activeTab === 'privacy' && <PrivacySettingsPanel settings={settings.privacy} onChange={v => updateSetting('privacy', v)} />}
            {activeTab === 'about' && <AboutPanel />}
          </div>
        </>
      )}

      {/* Action buttons */}
      <div className="settings-actions">
        <button type="button" className="btn-ghost" onClick={handleExport}>
          <UploadIcon size={16} /> Exportar
        </button>
        <input
          type="file"
          accept=".json"
          className="settings-file-input"
          onChange={handleImport}
          id="import-settings"
        />
        <label htmlFor="import-settings" className="btn-ghost">
          <DownloadIcon size={16} /> Importar
        </label>
        <button type="button" className="btn-ghost settings-btn--danger" onClick={handleReset}>
          <RefreshIcon size={16} /> Restablecer
        </button>
        <button type="button" className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Guardando...' : <><SaveIcon size={16} /> Guardar cambios</>}
        </button>
      </div>
    </div>
  );
}

function SettingsTVMode({ settings, activeTab, setActiveTab, tabs, saving, toggleTVMode }: any) {
  return (
    <div className="settings-page settings-tv-mode">
      <header className="settings-header">
        <h1 className="settings-title">Ajustes</h1>
      </header>

      {tabs.map((tab: any) => (
        <section key={tab.id} className="settings-section">
          <h2 className="settings-section-title">{tab.label}</h2>
          <p className="settings-section-sub">
            Selecciona esta categoría para ver sus opciones (modo TV).
          </p>
        </section>
      ))}

      <div className="settings-actions settings-tv-actions">
        <button type="button" className="btn-ghost" onClick={toggleTVMode}>
          Volver al modo normal
        </button>
      </div>
    </div>
  );
}

function UISettingsPanel({ settings, onChange }: { settings: UISettings; onChange: (v: Partial<UISettings>) => void }) {
  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h2 className="settings-section-title">Apariencia</h2>

        <div className="settings-field-group">
          <label className="settings-label">Tema</label>
          <select className="settings-select" value={settings.theme} onChange={e => onChange({ theme: e.target.value as any })}>
            <option value="dark">Oscuro</option>
            <option value="light">Claro</option>
            <option value="system">Sistema</option>
          </select>
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Color de acento</label>
          <input
            type="color"
            className="settings-color-input"
            value={settings.accentColor}
            onChange={e => onChange({ accentColor: e.target.value })}
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Tamaño de fuente</label>
          <select className="settings-select" value={settings.fontSize} onChange={e => onChange({ fontSize: e.target.value as any })}>
            <option value="small">Pequeño</option>
            <option value="medium">Mediano</option>
            <option value="large">Grande</option>
          </select>
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Modo TV</h2>

        <SettingsToggleRow
          label="Modo TV"
          description="Optimizado para control remoto y pantalla grande"
          checked={settings.tvMode}
          onChange={checked => onChange({ tvMode: checked })}
        />
        <SettingsToggleRow
          label="Modo compacto"
          description="Reduce espaciado para más contenido en pantalla"
          checked={settings.compactMode}
          onChange={checked => onChange({ compactMode: checked })}
        />
        <SettingsToggleRow
          label="Reducir movimiento"
          description="Desactiva animaciones para accesibilidad"
          checked={settings.reduceMotion}
          onChange={checked => onChange({ reduceMotion: checked })}
        />
        <SettingsToggleRow
          label="Alto contraste"
          description="Mejora legibilidad para baja visión"
          checked={settings.highContrast}
          onChange={checked => onChange({ highContrast: checked })}
        />
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Región e idioma</h2>

        <div className="settings-field-group">
          <label className="settings-label">Idioma</label>
          <select className="settings-select" value={settings.language} onChange={e => onChange({ language: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="pt">Português</option>
            <option value="fr">Français</option>
            <option value="it">Italiano</option>
            <option value="de">Deutsch</option>
          </select>
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Región</label>
          <select className="settings-select" value={settings.region} onChange={e => onChange({ region: e.target.value })}>
            <option value="ES">España</option>
            <option value="MX">México</option>
            <option value="AR">Argentina</option>
            <option value="CO">Colombia</option>
            <option value="CL">Chile</option>
            <option value="PE">Perú</option>
            <option value="VE">Venezuela</option>
            <option value="US">Estados Unidos</option>
          </select>
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Contenido</h2>

        <SettingsToggleRow
          label="Mostrar contenido para adultos"
          description="Requiere PIN para acceder a categorías adultas"
          checked={settings.showAdultContent}
          onChange={checked => onChange({ showAdultContent: checked })}
        />
      </section>
    </div>
  );
}

function PlayerSettingsPanel({ settings, onChange }: { settings: PlayerSettings; onChange: (v: Partial<PlayerSettings>) => void }) {
  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h2 className="settings-section-title">Reproducción automática</h2>

        <SettingsToggleRow
          label="Reproducción automática"
          description="Inicia reproducción al abrir contenido"
          checked={settings.autoPlay}
          onChange={checked => onChange({ autoPlay: checked })}
        />
        <SettingsToggleRow
          label="Siguiente episodio automático"
          description="Reproduce el siguiente episodio al finalizar"
          checked={settings.autoPlayNext}
          onChange={checked => onChange({ autoPlayNext: checked })}
        />
        <SettingsToggleRow
          label="Saltar intro"
          description="Detecta y salta intro de series (experimental)"
          checked={settings.skipIntro}
          onChange={checked => onChange({ skipIntro: checked })}
        />
        <SettingsToggleRow
          label="Saltar créditos"
          description="Detecta y salta créditos finales (experimental)"
          checked={settings.skipCredits}
          onChange={checked => onChange({ skipCredits: checked })}
        />
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Controles</h2>

        <div className="settings-field-group">
          <label className="settings-label">Volumen por defecto: {Math.round(settings.defaultVolume * 100)}%</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={settings.defaultVolume}
            onChange={e => onChange({ defaultVolume: parseFloat(e.target.value) })}
            className="settings-slider"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Velocidad por defecto: {settings.defaultPlaybackRate}x</label>
          <select className="settings-select" value={settings.defaultPlaybackRate} onChange={e => onChange({ defaultPlaybackRate: parseFloat(e.target.value) })}>
            <option value={0.5}>0.5x</option>
            <option value={0.75}>0.75x</option>
            <option value={1}>1x (Normal)</option>
            <option value={1.25}>1.25x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2x</option>
          </select>
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Calidad preferida</label>
          <select className="settings-select" value={settings.preferredQuality} onChange={e => onChange({ preferredQuality: e.target.value })}>
            <option value="auto">Automática</option>
            <option value="1080">1080p</option>
            <option value="720">720p</option>
            <option value="480">480p</option>
          </select>
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Tiempo de ocultar controles (ms)</label>
          <input
            type="number"
            min="1000"
            max="10000"
            step="500"
            value={settings.controlsTimeout}
            onChange={e => onChange({ controlsTimeout: parseInt(e.target.value) })}
            className="settings-number-input"
          />
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Idiomas preferidos</h2>

        <div className="settings-field-group">
          <label className="settings-label">Audio</label>
          <select className="settings-select" value={settings.preferredAudioLanguage} onChange={e => onChange({ preferredAudioLanguage: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="auto">Original</option>
          </select>
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Subtítulos</label>
          <select className="settings-select" value={settings.preferredSubtitleLanguage} onChange={e => onChange({ preferredSubtitleLanguage: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="off">Desactivados</option>
          </select>
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Configuración de subtítulos</h2>

        <SettingsToggleRow
          label="Subtítulos activados por defecto"
          checked={settings.subtitleSettings.enabled}
          onChange={checked => onChange({ subtitleSettings: { ...settings.subtitleSettings, enabled: checked } })}
        />

        <div className="settings-field-group">
          <label className="settings-label">Tamaño: {settings.subtitleSettings.fontSize}px</label>
          <input
            type="range"
            min="12"
            max="32"
            step="1"
            value={settings.subtitleSettings.fontSize}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, fontSize: parseInt(e.target.value) } })}
            className="settings-slider"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Color</label>
          <input
            type="color"
            className="settings-color-input"
            value={settings.subtitleSettings.color}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, color: e.target.value } })}
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Fondo</label>
          <input
            type="color"
            className="settings-color-input"
            value={settings.subtitleSettings.backgroundColor}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, backgroundColor: e.target.value } })}
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Opacidad fondo: {Math.round(settings.subtitleSettings.backgroundOpacity * 100)}%</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={settings.subtitleSettings.backgroundOpacity}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, backgroundOpacity: parseFloat(e.target.value) } })}
            className="settings-slider"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Estilo de borde</label>
          <select className="settings-select" value={settings.subtitleSettings.edgeStyle} onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, edgeStyle: e.target.value as any } })}>
            <option value="none">Ninguno</option>
            <option value="raised">Relieve</option>
            <option value="depressed">Hundido</option>
            <option value="uniform">Uniforme</option>
            <option value="drop-shadow">Sombra</option>
          </select>
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Gestos y atajos</h2>

        <div className="settings-field-group">
          <label className="settings-label">Doble toque para saltar: {settings.doubleTapSeek}s</label>
          <input
            type="number"
            min="5"
            max="60"
            step="5"
            value={settings.doubleTapSeek}
            onChange={e => onChange({ doubleTapSeek: parseInt(e.target.value) })}
            className="settings-number-input"
          />
        </div>

        <SettingsToggleRow
          label="Deslizar para buscar (swipe seek)"
          description="Desliza horizontalmente en el video para adelantar/retroceder"
          checked={settings.swipeSeek}
          onChange={checked => onChange({ swipeSeek: checked })}
        />
        <SettingsToggleRow
          label="Mostrar indicador de buffer"
          checked={settings.showBuffering}
          onChange={checked => onChange({ showBuffering: checked })}
        />
      </section>
    </div>
  );
}

function ProviderSettingsPanel({ settings, onChange }: { settings: ProviderSettings; onChange: (v: Partial<ProviderSettings>) => void }) {
  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h2 className="settings-section-title">Sincronización</h2>

        <SettingsToggleRow
          label="Actualización automática"
          description="Sincroniza proveedores periódicamente en segundo plano"
          checked={settings.autoUpdate}
          onChange={checked => onChange({ autoUpdate: checked })}
        />

        <div className="settings-field-group">
          <label className="settings-label">Intervalo de actualización: {settings.updateInterval}h</label>
          <input
            type="range"
            min="1"
            max="168"
            step="1"
            value={settings.updateInterval}
            onChange={e => onChange({ updateInterval: parseInt(e.target.value) })}
            className="settings-slider"
          />
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Conexiones</h2>

        <div className="settings-field-group">
          <label className="settings-label">Conexiones simultáneas: {settings.concurrentConnections}</label>
          <input
            type="range"
            min="1"
            max="10"
            step="1"
            value={settings.concurrentConnections}
            onChange={e => onChange({ concurrentConnections: parseInt(e.target.value) })}
            className="settings-slider"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Tiempo de espera (s): {settings.timeout}</label>
          <input
            type="range"
            min="5"
            max="120"
            step="5"
            value={settings.timeout}
            onChange={e => onChange({ timeout: parseInt(e.target.value) })}
            className="settings-slider"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Reintentos: {settings.retryAttempts}</label>
          <input
            type="range"
            min="0"
            max="10"
            step="1"
            value={settings.retryAttempts}
            onChange={e => onChange({ retryAttempts: parseInt(e.target.value) })}
            className="settings-slider"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">User Agent</label>
          <input
            type="text"
            className="settings-input"
            value={settings.userAgent}
            onChange={e => onChange({ userAgent: e.target.value })}
          />
        </div>
      </section>
    </div>
  );
}

function PrivacySettingsPanel({ settings, onChange }: { settings: PrivacySettings; onChange: (v: Partial<PrivacySettings>) => void }) {
  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h2 className="settings-section-title">Datos y análisis</h2>

        <SettingsToggleRow
          label="Análisis de uso anónimos"
          description="Ayuda a mejorar la aplicación enviando estadísticas anónimas"
          checked={settings.analytics}
          onChange={checked => onChange({ analytics: checked })}
        />
        <SettingsToggleRow
          label="Reportes de fallos"
          description="Envía información de errores para depuración"
          checked={settings.crashReporting}
          onChange={checked => onChange({ crashReporting: checked })}
        />
        <SettingsToggleRow
          label="Permitir metadatos externos"
          description="Obtiene portadas, sinopsis, ratings de TMDB/IMDb"
          checked={settings.allowExternalMetadata}
          onChange={checked => onChange({ allowExternalMetadata: checked })}
        />
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Retención de datos</h2>

        <div className="settings-field-group">
          <label className="settings-label">Historial de búsqueda (días): {settings.historyRetentionDays}</label>
          <input
            type="number"
            min="1"
            max="365"
            step="1"
            value={settings.historyRetentionDays}
            onChange={e => onChange({ historyRetentionDays: parseInt(e.target.value) })}
            className="settings-number-input"
          />
        </div>

        <div className="settings-field-group">
          <label className="settings-label">Progreso de reproducción (días): {settings.progressRetentionDays}</label>
          <input
            type="number"
            min="1"
            max="1095"
            step="1"
            value={settings.progressRetentionDays}
            onChange={e => onChange({ progressRetentionDays: parseInt(e.target.value) })}
            className="settings-number-input"
          />
        </div>
      </section>

      <section className="settings-section">
        <h2 className="settings-section-title">Datos locales</h2>
        <p className="settings-description">
          Todos los datos se almacenan localmente en tu navegador (IndexedDB/localStorage).
          No se envían a servidores externos salvo que actives las opciones arriba.
        </p>
        <button
          type="button"
          className="btn-ghost settings-btn--danger"
          onClick={() => { if (confirm('¿Eliminar TODOS los datos locales?')) storage.maintenance.clearAllData(); }}
        >
          <TrashIcon size={16} /> Eliminar todos los datos locales
        </button>
      </section>
    </div>
  );
}

function AboutPanel() {
  return (
    <div className="settings-panel">
      <div className="settings-about-card">
        <div className="settings-about-logo"><TvIcon size={48} /></div>
        <h2 className="settings-about-title">STREAMBOX</h2>
        <p className="settings-about-version">Versión 1.0.0</p>
        <p className="settings-about-description">
          Plataforma multimedia PWA para IPTV, películas y series.
          Compatible con listas M3U/M3U8 y Xtream Codes.
        </p>

        <div className="settings-about-links">
          <a href="https://github.com" target="_blank" rel="noopener" className="settings-about-link">
            <GithubIcon size={16} /> GitHub
          </a>
          <a href="https://github.com" target="_blank" rel="noopener" className="settings-about-link">
            <BugIcon size={16} /> Reportar error
          </a>
          <a href="https://github.com" target="_blank" rel="noopener" className="settings-about-link">
            <InfoIcon size={16} /> Licencia MIT
          </a>
        </div>

        <div className="settings-about-credits">
          <h3>Tecnologías</h3>
          <ul>
            <li>React 18 + TypeScript + Vite</li>
            <li>HLS.js para streaming adaptativo</li>
            <li>Fuse.js para búsqueda difusa</li>
            <li>Workbox para PWA offline</li>
            <li>Zustand para estado global</li>
            <li>IndexedDB para almacenamiento local</li>
          </ul>
        </div>

        <div className="settings-about-credits">
          <h3>Compatibilidad</h3>
          <ul>
            <li><DesktopIcon size={16} /> Escritorio (Chrome, Firefox, Safari, Edge)</li>
            <li><MobileIcon size={16} /> Móvil (iOS Safari, Chrome Android)</li>
            <li><SmartTvIcon size={16} /> Smart TV (Samsung Tizen, LG webOS, Android TV)</li>
            <li><ControllerIcon size={16} /> Gamepad / Control remoto</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function SettingsToggleRow({ label, description, checked, onChange }: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="settings-toggle-row">
      <div className="settings-toggle-info">
        <span className="settings-toggle-label">{label}</span>
        {description && <span className="settings-toggle-desc">{description}</span>}
      </div>
      <input
        type="checkbox"
        className="settings-toggle-input"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
      />
    </label>
  );
}

export default SettingsPage;