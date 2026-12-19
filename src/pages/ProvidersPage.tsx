// STREAMBOX - Providers Page (Premium)

import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { createXtreamSync } from '../services/xtream/sync';
import { scheduleCloudPush } from '../services/syncCloud';
import { Provider } from '../models';
import { ProvidersIcon } from '../components/ui/Icons';
import '../styles/catalog.css';

interface ProviderFormData {
  name: string;
  type: 'm3u' | 'm3u8' | 'xtream' | 'url';
  url: string;
  username?: string;
  password?: string;
  epgUrl?: string;
}

interface SyncProgress {
  stage: string;
  current: number;
  total: number;
  contentAdded: number;
  contentUpdated: number;
  errors: string[];
}

export function ProvidersPage() {
  const navigate = useNavigate();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingProvider, setEditingProvider] = useState<Provider | null>(null);
  const [formData, setFormData] = useState<ProviderFormData>({
    name: '',
    type: 'm3u',
    url: '',
    username: '',
    password: '',
    epgUrl: ''
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Sync state
  const [syncingProvider, setSyncingProvider] = useState<Provider | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [syncResult, setSyncResult] = useState<any>(null);

  useEffect(() => {
    loadProviders();
  }, []);

  useEffect(() => {
    if (!showModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.keyCode === 10009 || e.key === 'XF86Back') {
        e.preventDefault();
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showModal]);

  const loadProviders = async () => {
    try {
      const data = await storage.providers.getAll();
      setProviders(data);
    } catch (err) {
      setError('Error cargando proveedores');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      const cleanUrl = formData.url.trim().replace(/\\/g, '/').replace(/\/+$/, '');
      const providerData: Partial<Provider> = {
        id: editingProvider?.id || `provider_${Date.now()}`,
        name: formData.name.trim(),
        type: formData.type,
        config: {
          name: formData.name.trim(),
          url: cleanUrl,
          baseUrl: formData.type === 'xtream' ? cleanUrl : undefined,
          username: formData.username?.trim(),
          password: formData.password?.trim(),
          epgUrl: formData.epgUrl?.trim()
        },
        status: 'pending' as const,
        addedAt: editingProvider?.addedAt || Date.now(),
        lastSync: editingProvider?.lastSync,
        lastError: undefined,
        catalogStats: { liveChannels: 0, movies: 0, series: 0, episodes: 0, categories: 0 },
        preferences: { hideAdultContent: false, autoUpdate: false },
        isEnabled: true
      };

      const isNewProvider = !editingProvider;
      await storage.providers.save(providerData as Provider);
      scheduleCloudPush();
      await loadProviders();
      closeModal();

      // Auto-sync catalog immediately when adding a new Xtream provider
      if (isNewProvider && providerData.type === 'xtream') {
        void handleSync(providerData as Provider);
      }
    } catch (err) {
      setError('Error guardando proveedor');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este proveedor?')) return;
    try {
      await storage.providers.remove(id);
      scheduleCloudPush();
      await loadProviders();
    } catch (err) {
      setError('Error eliminando proveedor');
    }
  };

  const openModal = (provider?: Provider) => {
    if (provider) {
      setEditingProvider(provider);
      setFormData({
        name: provider.name,
        type: provider.type,
        url: provider.config?.url || provider.config?.baseUrl || '',
        username: provider.config?.username || '',
        password: provider.config?.password || '',
        epgUrl: provider.config?.epgUrl || ''
      });
    } else {
      setEditingProvider(null);
      setFormData({ name: '', type: 'm3u', url: '', username: '', password: '', epgUrl: '' });
    }
    setShowModal(true);
    setError('');
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingProvider(null);
    setFormData({ name: '', type: 'm3u', url: '', username: '', password: '', epgUrl: '' });
  };

  const handleTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setFormData(prev => ({ ...prev, type: e.target.value as 'm3u' | 'm3u8' | 'xtream' | 'url' }));
  };

  const handleSync = async (provider: Provider) => {
    if (provider.type !== 'xtream') {
      setError('Solo proveedores Xtream Codes soportan sincronización automática');
      return;
    }

    setSyncingProvider(provider);
    setSyncProgress({ stage: 'Iniciando...', current: 0, total: 4, contentAdded: 0, contentUpdated: 0, errors: [] });
    setSyncResult(null);
    setError('');

    try {
      const syncService = createXtreamSync(provider);
      let lastTotal = 4;

      const result = await syncService.syncAll((stage, current, total, stats) => {
        lastTotal = total;
        setSyncProgress(prev => prev ? {
          ...prev,
          stage,
          current,
          total,
          contentAdded: stats?.added ?? prev.contentAdded,
          contentUpdated: stats?.updated ?? prev.contentUpdated,
          errors: stats?.errors ?? prev.errors,
        } : null);
      });

      setSyncResult(result);
      setSyncProgress(prev => prev ? {
        ...prev,
        stage: 'Completado',
        current: lastTotal,
        contentAdded: result.content.added,
        contentUpdated: result.content.updated,
        errors: result.content.errors,
      } : null);

      // Reload providers to update stats
      await loadProviders();

    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de sincronización';
      setSyncProgress(prev => prev ? { ...prev, stage: 'Error', errors: [...(prev.errors || []), msg] } : null);
      setError(`Error sincronizando ${provider.name}: ${msg}`);
    } finally {
      // Keep modal open to show result
    }
  };

  const closeSyncModal = () => {
    setSyncingProvider(null);
    setSyncProgress(null);
    setSyncResult(null);
  };

  if (loading) {
    return (
      <div className="catalog-page">
        <div className="catalog-skeleton">
          <div className="skeleton catalog-skeleton-hero" />
          <div className="skeleton catalog-skeleton-toolbar" />
          <div className="catalog-skeleton-grid">
            {Array.from({ length: 6 }).map((_, index) => (
              <div className="skeleton catalog-skeleton-card" key={index} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-page providers-page">
      <div className="catalog-body">
        <header className="catalog-toolbar providers-toolbar" role="toolbar">
          <div className="catalog-toolbar-main">
            <h1 className="catalog-title providers-title">Proveedores</h1>
            <button
              type="button"
              className="catalog-btn catalog-btn--primary providers-add-btn"
              onClick={() => openModal()}
            >
              + Agregar proveedor
            </button>
          </div>

          {error && (
            <div className="catalog-error-banner" role="alert">
              {error}
            </div>
          )}
        </header>

        {providers.length === 0 ? (
          <div className="catalog-empty">
            <div className="catalog-empty-icon">
              <ProvidersIcon size={40} />
            </div>
            <h2>Sin proveedores configurados</h2>
            <p>
              Agrega un proveedor M3U/M3U8 o Xtream Codes para empezar a ver contenido.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="catalog-btn catalog-btn--primary"
                onClick={() => openModal()}
              >
                + Agregar primer proveedor
              </button>
              <Link to="/settings?tab=sync" className="catalog-btn catalog-btn--ghost">
                Vincular con QR
              </Link>
            </div>
          </div>
        ) : (
          <div className="providers-grid">
            {providers.map((provider) => (
              <ProviderCard
                key={provider.id}
                provider={provider}
                onDelete={() => handleDelete(provider.id)}
                onEdit={() => openModal(provider)}
                onSync={() => handleSync(provider)}
                isSyncing={syncingProvider?.id === provider.id}
              />
            ))}
          </div>
        )}
      </div>

      {/* Sync Progress Modal */}
      {syncingProvider && (
        <div className="modal-overlay" onClick={() => !syncProgress?.errors?.length && closeSyncModal()}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h2 className="modal-title">Sincronizando: {syncingProvider.name}</h2>
              <button
                type="button"
                className="close-btn"
                onClick={closeSyncModal}
                disabled={!syncProgress?.errors?.length}
              >
                ×
              </button>
            </header>

            <div className="sync-content">
              <div className="sync-stage">
                <span className="sync-stage-text">{syncProgress?.stage}</span>
                <span className="sync-step">{syncProgress?.current}/{syncProgress?.total}</span>
              </div>

              <div className="sync-bar">
                <div
                  className="sync-fill"
                  style={{ width: `${((syncProgress?.current || 0) / (syncProgress?.total || 1)) * 100}%` }}
                />
              </div>

              <div className="sync-stats">
                <div className="sync-stat">
                  <span className="sync-stat-value">{syncProgress?.contentAdded || 0}</span>
                  <span className="sync-stat-label">Nuevos</span>
                </div>
                <div className="sync-stat">
                  <span className="sync-stat-value">{syncProgress?.contentUpdated || 0}</span>
                  <span className="sync-stat-label">Actualizados</span>
                </div>
                <div className="sync-stat">
                  <span className="sync-stat-value">{syncProgress?.errors?.length || 0}</span>
                  <span className="sync-stat-label">Errores</span>
                </div>
              </div>

              {syncProgress?.errors && syncProgress.errors.length > 0 && (
                <div className="sync-errors">
                  <h4 className="sync-errors-title">Errores:</h4>
                  <ul>
                    {syncProgress.errors.map((err, i) => (
                      <li key={i} className="sync-error-item">{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {syncResult && (
                <div className="sync-result">
                  <h4 className="sync-result-title">✅ Sincronización completada</h4>
                  <div className="sync-result-stats">
                    <p>Contenido agregado: <strong>{syncResult.content?.added || 0}</strong></p>
                    <p>Contenido actualizado: <strong>{syncResult.content?.updated || 0}</strong></p>
                    <p>Categorías agregadas: <strong>{syncResult.categories?.added || 0}</strong></p>
                    <p>Programas EPG: <strong>{syncResult.epg?.programs || 0}</strong></p>
                  </div>
                  <button type="button" className="catalog-btn catalog-btn--ghost" onClick={closeSyncModal}>
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h2 className="modal-title">
                {editingProvider ? 'Editar proveedor' : 'Agregar proveedor'}
              </h2>
              <button type="button" className="close-btn" onClick={closeModal}>
                ×
              </button>
            </header>

            <form onSubmit={handleSubmit} className="provider-form">
              <div className="form-field">
                <label className="form-label">Nombre *</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.name}
                  onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  required
                  placeholder="Ej: Mi IPTV, Xtream Server, etc."
                />
              </div>

              <div className="form-field">
                <label className="form-label">Tipo *</label>
                <div className="provider-type-pills" role="group" aria-label="Tipo de proveedor">
                  {(
                    [
                      { value: 'xtream', label: 'Xtream Codes' },
                      { value: 'm3u', label: 'M3U' },
                      { value: 'm3u8', label: 'M3U8' },
                      { value: 'url', label: 'URL directa' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`catalog-chip${formData.type === opt.value ? ' is-active' : ''}`}
                      aria-pressed={formData.type === opt.value}
                      onClick={() => setFormData(prev => ({ ...prev, type: opt.value }))}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">URL *</label>
                <input
                  type="url"
                  className="form-input"
                  value={formData.url}
                  onChange={e => setFormData(prev => ({ ...prev, url: e.target.value }))}
                  required
                  placeholder={formData.type === 'xtream'
                    ? 'https://tu-servidor.com:puerto'
                    : formData.type === 'url'
                      ? 'https://ejemplo.com/video.m3u8'
                      : 'https://ejemplo.com/lista.m3u8'}
                />
              </div>

              {(formData.type === 'xtream' || formData.type === 'url') && (
                <>
                  <div className="form-field">
                    <label className="form-label">Usuario *</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.username}
                      onChange={e => setFormData(prev => ({ ...prev, username: e.target.value }))}
                      required
                      placeholder="usuario"
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Contraseña *</label>
                    <input
                      type="password"
                      className="form-input"
                      value={formData.password}
                      onChange={e => setFormData(prev => ({ ...prev, password: e.target.value }))}
                      required
                      placeholder="contraseña"
                    />
                  </div>
                </>
              )}

              <div className="form-field">
                <label className="form-label">URL EPG (opcional)</label>
                <input
                  type="url"
                  className="form-input"
                  value={formData.epgUrl}
                  onChange={e => setFormData(prev => ({ ...prev, epgUrl: e.target.value }))}
                  placeholder="https://ejemplo.com/epg.xml.gz"
                />
              </div>

              <div className="form-actions">
                <button type="button" className="btn-ghost" onClick={closeModal}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary">
                  {editingProvider ? 'Guardar cambios' : 'Agregar proveedor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function ProviderCard({
  provider,
  onDelete,
  onEdit,
  onSync,
  isSyncing
}: {
  provider: Provider;
  onDelete: () => void;
  onEdit: () => void;
  onSync: () => void;
  isSyncing: boolean;
}) {
  const typeColor = provider.type === 'xtream' ? '#6b46c1' : provider.type === 'm3u8' ? '#2d7d2d' : '#e50914';

  return (
    <article className="provider-card" role="listitem">
      <div className="provider-card-inner">
        <div className="provider-header">
          <div className="provider-info">
            <h3 className="provider-title">{provider.name}</h3>
            <span className={`provider-badge provider-badge--${provider.type}`}>
              {provider.type.toUpperCase()}
            </span>
          </div>
          <div className="provider-actions">
            {provider.type === 'xtream' && (
              <button
                type="button"
                className="sync-btn"
                onClick={() => onSync()}
                disabled={isSyncing}
                title="Sincronizar contenido"
              >
                {isSyncing ? '⟳' : '⟳'}
              </button>
            )}
            <button type="button" className="icon-btn" onClick={() => onEdit()} title="Editar">
              ✎
            </button>
            <button type="button" className="icon-btn icon-btn--danger" onClick={() => onDelete()} title="Eliminar">
              ×
            </button>
          </div>
        </div>

        <div className="provider-info-details">
          <p className="provider-detail">
            <span className="provider-detail-label">URL:</span>
            {provider.config?.url || provider.config?.baseUrl || 'N/A'}
          </p>
          {provider.config?.username && (
            <p className="provider-detail">
              <span className="provider-detail-label">Usuario:</span> {provider.config.username}
            </p>
          )}
          {provider.config?.epgUrl && (
            <p className="provider-detail">
              <span className="provider-detail-label">EPG:</span> {provider.config.epgUrl}
            </p>
          )}
          <p className="provider-detail">
            <span className="provider-detail-label">Estado:</span>
            <span className={`provider-status ${provider.isEnabled ? 'status-active' : 'status-inactive'}`}>
              {provider.isEnabled ? 'Activo' : 'Inactivo'}
            </span>
          </p>
          <p className="provider-detail">
            <span className="provider-detail-label">Agregado:</span>
            {new Date(provider.addedAt).toLocaleDateString('es-ES')}
          </p>
          {provider.lastSync && (
            <p className="provider-detail">
              <span className="provider-detail-label">Última sync:</span>
              {new Date(provider.lastSync).toLocaleDateString('es-ES')}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

export default ProvidersPage;