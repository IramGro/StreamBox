// STREAMBOX - Settings Page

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

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>Ajustes</h1>
      </header>

      {saved && <div style={styles.savedToast}>✅ Ajustes guardados</div>}

      <div style={styles.layout}>
        {/* Sidebar tabs */}
        <nav style={styles.tabBar} role="tablist" aria-label="Categorías de ajustes">
          {tabs.map(tab => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              style={{
                ...styles.tabButton,
                ...(activeTab === tab.id ? styles.tabButtonActive : {})
              }}
              onClick={() => setActiveTab(tab.id as any)}
            >
              <span style={styles.tabIcon}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* Content panels */}
        <div style={styles.panelContainer} role="tabpanel">
          {activeTab === 'ui' && <UISettingsPanel settings={settings.ui} onChange={v => updateSetting('ui', v)} />}
          {activeTab === 'player' && <PlayerSettingsPanel settings={settings.player} onChange={v => updateSetting('player', v)} />}
          {activeTab === 'providers' && <ProviderSettingsPanel settings={settings.providers} onChange={v => updateSetting('providers', v)} />}
          {activeTab === 'privacy' && <PrivacySettingsPanel settings={settings.privacy} onChange={v => updateSetting('privacy', v)} />}
          {activeTab === 'about' && <AboutPanel />}
        </div>
      </div>

      {/* Action buttons */}
      <div style={styles.actions}>
        <button style={styles.secondaryButton} onClick={handleExport}>
          <UploadIcon size={16} /> Exportar
        </button>
        <input
          type="file"
          accept=".json"
          style={styles.fileInput}
          onChange={handleImport}
          id="import-settings"
        />
        <label htmlFor="import-settings" style={styles.secondaryButton}>
          <DownloadIcon size={16} /> Importar
        </label>
        <button style={styles.dangerButton} onClick={handleReset}>
          <RefreshIcon size={16} /> Restablecer
        </button>
        <button style={{ ...styles.primaryButton, ...(saving ? styles.buttonDisabled : {}) }} onClick={handleSave} disabled={saving}>
          {saving ? 'Guardando...' : <><SaveIcon size={16} /> Guardar cambios</>}
        </button>
      </div>
    </div>
  );
}

function UISettingsPanel({ settings, onChange }: { settings: UISettings; onChange: (v: Partial<UISettings>) => void }) {
  return (
    <div style={styles.panel}>
      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Apariencia</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Tema</label>
          <select style={styles.select} value={settings.theme} onChange={e => onChange({ theme: e.target.value as any })}>
            <option value="dark">Oscuro</option>
            <option value="light">Claro</option>
            <option value="system">Sistema</option>
          </select>
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Color de acento</label>
          <input 
            type="color" 
            style={styles.colorInput} 
            value={settings.accentColor} 
            onChange={e => onChange({ accentColor: e.target.value })} 
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Tamaño de fuente</label>
          <select style={styles.select} value={settings.fontSize} onChange={e => onChange({ fontSize: e.target.value as any })}>
            <option value="small">Pequeño</option>
            <option value="medium">Mediano</option>
            <option value="large">Grande</option>
          </select>
        </div>
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Modo TV</h2>
        
        <ToggleRow
          label="Modo TV"
          description="Optimizado para control remoto y pantalla grande"
          checked={settings.tvMode}
          onChange={checked => onChange({ tvMode: checked })}
        />
        
        <ToggleRow
          label="Modo compacto"
          description="Reduce espaciado para más contenido en pantalla"
          checked={settings.compactMode}
          onChange={checked => onChange({ compactMode: checked })}
        />
        
        <ToggleRow
          label="Reducir movimiento"
          description="Desactiva animaciones para accesibilidad"
          checked={settings.reduceMotion}
          onChange={checked => onChange({ reduceMotion: checked })}
        />
        
        <ToggleRow
          label="Alto contraste"
          description="Mejora legibilidad para baja visión"
          checked={settings.highContrast}
          onChange={checked => onChange({ highContrast: checked })}
        />
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Región e idioma</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Idioma</label>
          <select style={styles.select} value={settings.language} onChange={e => onChange({ language: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="pt">Português</option>
            <option value="fr">Français</option>
            <option value="it">Italiano</option>
            <option value="de">Deutsch</option>
          </select>
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Región</label>
          <select style={styles.select} value={settings.region} onChange={e => onChange({ region: e.target.value })}>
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

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Contenido</h2>
        
        <ToggleRow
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
    <div style={styles.panel}>
      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Reproducción automática</h2>
        
        <ToggleRow
          label="Reproducción automática"
          description="Inicia reproducción al abrir contenido"
          checked={settings.autoPlay}
          onChange={checked => onChange({ autoPlay: checked })}
        />
        
        <ToggleRow
          label="Siguiente episodio automático"
          description="Reproduce el siguiente episodio al finalizar"
          checked={settings.autoPlayNext}
          onChange={checked => onChange({ autoPlayNext: checked })}
        />
        
        <ToggleRow
          label="Saltar intro"
          description="Detecta y salta intro de series (experimental)"
          checked={settings.skipIntro}
          onChange={checked => onChange({ skipIntro: checked })}
        />
        
        <ToggleRow
          label="Saltar créditos"
          description="Detecta y salta créditos finales (experimental)"
          checked={settings.skipCredits}
          onChange={checked => onChange({ skipCredits: checked })}
        />
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Controles</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Volumen por defecto: {Math.round(settings.defaultVolume * 100)}%</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={settings.defaultVolume}
            onChange={e => onChange({ defaultVolume: parseFloat(e.target.value) })}
            style={styles.slider}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Velocidad por defecto: {settings.defaultPlaybackRate}x</label>
          <select style={styles.select} value={settings.defaultPlaybackRate} onChange={e => onChange({ defaultPlaybackRate: parseFloat(e.target.value) })}>
            <option value={0.5}>0.5x</option>
            <option value={0.75}>0.75x</option>
            <option value={1}>1x (Normal)</option>
            <option value={1.25}>1.25x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2x</option>
          </select>
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Calidad preferida</label>
          <select style={styles.select} value={settings.preferredQuality} onChange={e => onChange({ preferredQuality: e.target.value })}>
            <option value="auto">Automática</option>
            <option value="1080">1080p</option>
            <option value="720">720p</option>
            <option value="480">480p</option>
          </select>
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Tiempo de ocultar controles (ms)</label>
          <input
            type="number"
            min="1000"
            max="10000"
            step="500"
            value={settings.controlsTimeout}
            onChange={e => onChange({ controlsTimeout: parseInt(e.target.value) })}
            style={styles.numberInput}
          />
        </div>
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Idiomas preferidos</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Audio</label>
          <select style={styles.select} value={settings.preferredAudioLanguage} onChange={e => onChange({ preferredAudioLanguage: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="auto">Original</option>
          </select>
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Subtítulos</label>
          <select style={styles.select} value={settings.preferredSubtitleLanguage} onChange={e => onChange({ preferredSubtitleLanguage: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="off">Desactivados</option>
          </select>
        </div>
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Configuración de subtítulos</h2>
        
        <ToggleRow
          label="Subtítulos activados por defecto"
          checked={settings.subtitleSettings.enabled}
          onChange={checked => onChange({ subtitleSettings: { ...settings.subtitleSettings, enabled: checked } })}
        />
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Tamaño: {settings.subtitleSettings.fontSize}px</label>
          <input
            type="range"
            min="12"
            max="32"
            step="1"
            value={settings.subtitleSettings.fontSize}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, fontSize: parseInt(e.target.value) } })}
            style={styles.slider}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Color</label>
          <input
            type="color"
            style={styles.colorInput}
            value={settings.subtitleSettings.color}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, color: e.target.value } })}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Fondo</label>
          <input
            type="color"
            style={styles.colorInput}
            value={settings.subtitleSettings.backgroundColor}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, backgroundColor: e.target.value } })}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Opacidad fondo: {Math.round(settings.subtitleSettings.backgroundOpacity * 100)}%</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={settings.subtitleSettings.backgroundOpacity}
            onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, backgroundOpacity: parseFloat(e.target.value) } })}
            style={styles.slider}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Estilo de borde</label>
          <select style={styles.select} value={settings.subtitleSettings.edgeStyle} onChange={e => onChange({ subtitleSettings: { ...settings.subtitleSettings, edgeStyle: e.target.value as any } })}>
            <option value="none">Ninguno</option>
            <option value="raised">Relieve</option>
            <option value="depressed">Hundido</option>
            <option value="uniform">Uniforme</option>
            <option value="drop-shadow">Sombra</option>
          </select>
        </div>
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Gestos y atajos</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Doble toque para saltar: {settings.doubleTapSeek}s</label>
          <input
            type="number"
            min="5"
            max="60"
            step="5"
            value={settings.doubleTapSeek}
            onChange={e => onChange({ doubleTapSeek: parseInt(e.target.value) })}
            style={styles.numberInput}
          />
        </div>

        <ToggleRow
          label="Deslizar para buscar (swipe seek)"
          description="Desliza horizontalmente en el video para adelantar/retroceder"
          checked={settings.swipeSeek}
          onChange={checked => onChange({ swipeSeek: checked })}
        />
        
        <ToggleRow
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
    <div style={styles.panel}>
      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Sincronización</h2>
        
        <ToggleRow
          label="Actualización automática"
          description="Sincroniza proveedores periódicamente en segundo plano"
          checked={settings.autoUpdate}
          onChange={checked => onChange({ autoUpdate: checked })}
        />
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Intervalo de actualización: {settings.updateInterval}h</label>
          <input
            type="range"
            min="1"
            max="168"
            step="1"
            value={settings.updateInterval}
            onChange={e => onChange({ updateInterval: parseInt(e.target.value) })}
            style={styles.slider}
          />
        </div>
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Conexiones</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Conexiones simultáneas: {settings.concurrentConnections}</label>
          <input
            type="range"
            min="1"
            max="10"
            step="1"
            value={settings.concurrentConnections}
            onChange={e => onChange({ concurrentConnections: parseInt(e.target.value) })}
            style={styles.slider}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Tiempo de espera (s): {settings.timeout}</label>
          <input
            type="range"
            min="5"
            max="120"
            step="5"
            value={settings.timeout}
            onChange={e => onChange({ timeout: parseInt(e.target.value) })}
            style={styles.slider}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Reintentos: {settings.retryAttempts}</label>
          <input
            type="range"
            min="0"
            max="10"
            step="1"
            value={settings.retryAttempts}
            onChange={e => onChange({ retryAttempts: parseInt(e.target.value) })}
            style={styles.slider}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>User Agent</label>
          <input
            type="text"
            style={styles.input}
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
    <div style={styles.panel}>
      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Datos y análisis</h2>
        
        <ToggleRow
          label="Análisis de uso anónimos"
          description="Ayuda a mejorar la aplicación enviando estadísticas anónimas"
          checked={settings.analytics}
          onChange={checked => onChange({ analytics: checked })}
        />
        
        <ToggleRow
          label="Reportes de fallos"
          description="Envía información de errores para depuración"
          checked={settings.crashReporting}
          onChange={checked => onChange({ crashReporting: checked })}
        />
        
        <ToggleRow
          label="Permitir metadatos externos"
          description="Obtiene portadas, sinopsis, ratings de TMDB/IMDb"
          checked={settings.allowExternalMetadata}
          onChange={checked => onChange({ allowExternalMetadata: checked })}
        />
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Retención de datos</h2>
        
        <div style={styles.fieldGroup}>
          <label style={styles.label}>Historial de búsqueda (días): {settings.historyRetentionDays}</label>
          <input
            type="number"
            min="1"
            max="365"
            step="1"
            value={settings.historyRetentionDays}
            onChange={e => onChange({ historyRetentionDays: parseInt(e.target.value) })}
            style={styles.numberInput}
          />
        </div>

        <div style={styles.fieldGroup}>
          <label style={styles.label}>Progreso de reproducción (días): {settings.progressRetentionDays}</label>
          <input
            type="number"
            min="1"
            max="1095"
            step="1"
            value={settings.progressRetentionDays}
            onChange={e => onChange({ progressRetentionDays: parseInt(e.target.value) })}
            style={styles.numberInput}
          />
        </div>
      </section>

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>Datos locales</h2>
        <p style={styles.description}>
          Todos los datos se almacenan localmente en tu navegador (IndexedDB/localStorage).
          No se envían a servidores externos salvo que actives las opciones arriba.
        </p>
        <button style={styles.secondaryButton} onClick={() => { if(confirm('¿Eliminar TODOS los datos locales?')) storage.maintenance.clearAllData() }}>
          <TrashIcon size={16} /> Eliminar todos los datos locales
        </button>
      </section>
    </div>
  );
}

function AboutPanel() {
  return (
    <div style={styles.panel}>
      <div style={styles.aboutCard}>
        <div style={styles.aboutLogo}><TvIcon size={48} /></div>
        <h2 style={styles.aboutTitle}>STREAMBOX</h2>
        <p style={styles.aboutVersion}>Versión 1.0.0</p>
        <p style={styles.aboutDescription}>
          Plataforma multimedia PWA para IPTV, películas y series.
          Compatible con listas M3U/M3U8 y Xtream Codes.
        </p>
        
        <div style={styles.aboutLinks}>
          <a href="https://github.com" target="_blank" rel="noopener" style={styles.aboutLink}>
            <GithubIcon size={16} /> GitHub
          </a>
          <a href="https://github.com" target="_blank" rel="noopener" style={styles.aboutLink}>
            <BugIcon size={16} /> Reportar error
          </a>
          <a href="https://github.com" target="_blank" rel="noopener" style={styles.aboutLink}>
            <InfoIcon size={16} /> Licencia MIT
          </a>
        </div>

        <div style={styles.aboutCredits}>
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

        <div style={styles.aboutCredits}>
          <h3>Compatibilidad</h3>
          <ul>
            <li><MonitorIcon size={16} /> Escritorio (Chrome, Firefox, Safari, Edge)</li>
            <li><SmartphoneIcon size={16} /> Móvil (iOS Safari, Chrome Android)</li>
            <li><TvIcon size={16} /> Smart TV (Samsung Tizen, LG webOS, Android TV)</li>
            <li><GamepadIcon size={16} /> Gamepad / Control remoto</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({ label, description, checked, onChange }: { 
  label: string; 
  description?: string; 
  checked: boolean; 
  onChange: (checked: boolean) => void; 
}) {
  return (
    <label style={styles.toggleRow}>
      <div style={styles.toggleInfo}>
        <span style={styles.toggleLabel}>{label}</span>
        {description && <span style={styles.toggleDesc}>{description}</span>}
      </div>
      <input
        type="checkbox"
        style={styles.toggleInput}
        checked={checked}
        onChange={e => onChange(e.target.checked)}
      />
    </label>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: '1.5rem',
    maxWidth: '900px',
    margin: '0 auto',
    background: '#000',
    color: '#fff',
    minHeight: '100vh'
  },
  header: {
    marginBottom: '1.5rem'
  },
  title: {
    fontSize: '1.75rem',
    fontWeight: '700',
    margin: 0
  },
  savedToast: {
    position: 'fixed',
    top: '1rem',
    right: '1rem',
    background: '#4ade80',
    color: '#000',
    padding: '0.75rem 1.5rem',
    borderRadius: '8px',
    fontWeight: '600',
    zIndex: 1000,
    animation: 'slideIn 0.3s ease'
  },
  layout: {
    display: 'flex',
    gap: '1.5rem',
    marginBottom: '1.5rem'
  },
  tabBar: {
    width: '200px',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem'
  },
  tabButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    padding: '0.875rem 1rem',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '8px',
    color: '#b3b3b3',
    fontSize: '0.95rem',
    fontWeight: '500',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all 0.2s'
  },
  tabButtonActive: {
    background: '#e50914',
    border: '1px solid #e50914',
    color: '#fff'
  },
  tabIcon: {
    fontSize: '1.1rem'
  },
  panelContainer: {
    flex: 1,
    minWidth: 0
  },
  panel: {
    background: '#141414',
    borderRadius: '12px',
    padding: '1.5rem',
    border: '1px solid #2a2a2a'
  },
  section: {
    marginBottom: '2rem',
    paddingBottom: '1.5rem',
    borderBottom: '1px solid #2a2a2a'
  },
  sectionTitle: {
    fontSize: '1.1rem',
    fontWeight: '600',
    margin: '0 0 1rem',
    color: '#e5e5e5'
  },
  fieldGroup: {
    marginBottom: '1rem'
  },
  label: {
    display: 'block',
    fontSize: '0.875rem',
    fontWeight: '500',
    marginBottom: '0.5rem',
    color: '#e5e5e5'
  },
  select: {
    width: '100%',
    maxWidth: '300px',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '6px',
    padding: '0.625rem 1rem',
    color: '#fff',
    fontSize: '0.9rem'
  },
  input: {
    width: '100%',
    maxWidth: '400px',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '6px',
    padding: '0.625rem 1rem',
    color: '#fff',
    fontSize: '0.9rem'
  },
  numberInput: {
    width: '100%',
    maxWidth: '120px',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '6px',
    padding: '0.625rem 1rem',
    color: '#fff',
    fontSize: '0.9rem'
  },
  slider: {
    width: '100%',
    maxWidth: '300px',
    accentColor: '#e50914'
  },
  colorInput: {
    width: '60px',
    height: '40px',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    padding: 0
  },
  toggleRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.75rem 0',
    cursor: 'pointer'
  },
  toggleInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem'
  },
  toggleLabel: {
    fontSize: '0.95rem',
    fontWeight: '500'
  },
  toggleDesc: {
    fontSize: '0.8rem',
    color: '#b3b3b3'
  },
  toggleInput: {
    width: '44px',
    height: '24px',
    accentColor: '#e50914',
    cursor: 'pointer'
  },
  actions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '1rem',
    paddingTop: '1.5rem',
    borderTop: '1px solid #2a2a2a',
    flexWrap: 'wrap'
  },
  primaryButton: {
    padding: '0.75rem 1.5rem',
    background: '#e50914',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '0.95rem'
  },
  buttonDisabled: {
    opacity: 0.6,
    cursor: 'not-allowed'
  },
  secondaryButton: {
    padding: '0.75rem 1.5rem',
    background: 'transparent',
    color: '#b3b3b3',
    border: '1px solid #333',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.95rem'
  },
  dangerButton: {
    padding: '0.75rem 1.5rem',
    background: 'transparent',
    color: '#f87171',
    border: '1px solid #f87171',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.95rem'
  },
  fileInput: {
    display: 'none'
  },
  aboutCard: {
    background: '#141414',
    borderRadius: '12px',
    padding: '2rem',
    border: '1px solid #2a2a2a',
    textAlign: 'center'
  },
  aboutLogo: {
    fontSize: '4rem',
    marginBottom: '1rem'
  },
  aboutTitle: {
    fontSize: '2rem',
    fontWeight: '700',
    margin: '0 0 0.5rem',
    background: 'linear-gradient(90deg, #e50914, #ff4444)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent'
  },
  aboutVersion: {
    color: '#b3b3b3',
    margin: '0 0 1.5rem'
  },
  aboutDescription: {
    color: '#e5e5e5',
    margin: '0 0 2rem',
    maxWidth: '500px',
    marginLeft: 'auto',
    marginRight: 'auto'
  },
  aboutLinks: {
    display: 'flex',
    justifyContent: 'center',
    gap: '1.5rem',
    marginBottom: '2rem'
  },
  aboutLink: {
    color: '#e50914',
    textDecoration: 'none',
    fontWeight: '500'
  },
  aboutCredits: {
    textAlign: 'left',
    maxWidth: '400px',
    margin: '1.5rem auto 0',
    paddingTop: '1.5rem',
    borderTop: '1px solid #2a2a2a'
  },
  description: {
    color: '#b3b3b3',
    fontSize: '0.9rem',
    lineHeight: 1.6,
    marginBottom: '1rem'
  }
};

// Add animation
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes slideIn {
    from { opacity: 0; transform: translateX(20px); }
    to { opacity: 1; transform: translateX(0); }
  }
`;
document.head.appendChild(styleSheet);

export default SettingsPage;