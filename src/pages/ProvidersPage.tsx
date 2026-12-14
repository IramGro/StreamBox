import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { storage } from '../services/storage';
import { createXtreamSync } from '../services/xtream/sync';
import { Provider } from '../models';
import { ProvidersIcon } from '../components/ui/Icons';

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
      const providerData: Partial<Provider> = {
        id: editingProvider?.id || `provider_${Date.now()}`,
        name: formData.name,
        type: formData.type,
        config: {
          name: formData.name,
          url: formData.url,
          baseUrl: formData.type === 'xtream' ? formData.url : undefined,
          username: formData.username,
          password: formData.password,
          epgUrl: formData.epgUrl
        },
        status: 'pending' as const,
        addedAt: editingProvider?.addedAt || Date.now(),
        lastSync: editingProvider?.lastSync,
        lastError: undefined,
        catalogStats: { liveChannels: 0, movies: 0, series: 0, episodes: 0, categories: 0 },
        preferences: { hideAdultContent: false, autoUpdate: false },
        isEnabled: true
      };

      await storage.providers.save(providerData as Provider);
      await loadProviders();
      closeModal();
    } catch (err) {
      setError('Error guardando proveedor');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este proveedor?')) return;
    try {
      await storage.providers.remove(id);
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
    setFormData(prev => ({ ...prev, type: e.target.value as 'm3u' | 'xtream' }));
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
      <div style={styles.container}>
        <div style={styles.loading}>Cargando proveedores...</div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>Proveedores</h1>
        <button style={styles.addButton} onClick={() => openModal()}>
          + Agregar proveedor
        </button>
      </header>

      {error && <div style={styles.error}>{error}</div>}

      {providers.length === 0 ? (
        <div style={styles.emptyState}>
          <div style={styles.emptyIcon}><ProvidersIcon size={64} /></div>
          <h2 style={styles.emptyTitle}>Sin proveedores configurados</h2>
          <p style={styles.emptyText}>
            Agrega un proveedor M3U/M3U8 o Xtream Codes para empezar a ver contenido.
          </p>
          <button style={styles.addButton} onClick={() => openModal()}>
            + Agregar primer proveedor
          </button>
        </div>
      ) : (
        <div style={styles.grid}>
          {providers.map(provider => (
            <div key={provider.id} style={styles.card}>
              <div style={styles.cardHeader}>
                <div>
                  <h3 style={styles.cardTitle}>{provider.name}</h3>
                  <span style={{
                    ...styles.badge,
                    background: provider.type === 'xtream' ? '#6b46c1' : '#2d7d2d'
                  }}>
                    {provider.type.toUpperCase()}
                  </span>
                </div>
                <div style={styles.cardActions}>
                  {provider.type === 'xtream' && (
                    <button 
                      style={{ ...styles.iconButton, color: '#4ade80' }} 
                      onClick={() => handleSync(provider)} 
                      title="Sincronizar contenido"
                      disabled={!!syncingProvider}
                    >
                      ⟳
                    </button>
                  )}
                  <button style={styles.iconButton} onClick={() => openModal(provider)} title="Editar">
                    ✎
                  </button>
                  <button style={{...styles.iconButton, color: '#e50914'}} onClick={() => handleDelete(provider.id)} title="Eliminar">
                    ×
                  </button>
                </div>
              </div>
              <div style={styles.cardInfo}>
                <p style={styles.infoRow}><strong>URL:</strong> {provider.config?.url || provider.config?.baseUrl || 'N/A'}</p>
                {provider.config?.username && <p style={styles.infoRow}><strong>Usuario:</strong> {provider.config.username}</p>}
                {provider.config?.epgUrl && <p style={styles.infoRow}><strong>EPG:</strong> {provider.config.epgUrl}</p>}
                <p style={styles.infoRow}><strong>Estado:</strong> 
                  <span style={{ color: provider.isEnabled ? '#4ade80' : '#f87171' }}>
                    {provider.isEnabled ? 'Activo' : 'Inactivo'}
                  </span>
                </p>
                <p style={styles.infoRow}><strong>Agregado:</strong> {new Date(provider.addedAt).toLocaleDateString('es-ES')}</p>
                {provider.lastSync && <p style={styles.infoRow}><strong>Última sync:</strong> {new Date(provider.lastSync).toLocaleDateString('es-ES')}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sync Progress Modal */}
      {syncingProvider && (
        <div style={styles.modalOverlay} onClick={() => !syncProgress?.errors?.length && closeSyncModal()}>
          <div style={styles.modal} onClick={e => e.stopPropagation()}>
            <header style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>Sincronizando: {syncingProvider.name}</h2>
              <button style={styles.closeButton} onClick={closeSyncModal} disabled={!syncProgress?.errors?.length}>×</button>
            </header>
            
            <div style={styles.syncProgress}>
              <div style={styles.syncStage}>
                <span>{syncProgress?.stage}</span>
                <span style={styles.syncStep}>{syncProgress?.current}/{syncProgress?.total}</span>
              </div>
              
              <div style={styles.syncBar}>
                <div style={{ ...styles.syncFill, width: `${((syncProgress?.current || 0) / (syncProgress?.total || 1)) * 100}%` }} />
              </div>

              <div style={styles.syncStats}>
                <div style={styles.syncStat}>
                  <span style={styles.syncStatValue}>{syncProgress?.contentAdded || 0}</span>
                  <span style={styles.syncStatLabel}>Nuevos</span>
                </div>
                <div style={styles.syncStat}>
                  <span style={styles.syncStatValue}>{syncProgress?.contentUpdated || 0}</span>
                  <span style={styles.syncStatLabel}>Actualizados</span>
                </div>
                <div style={styles.syncStat}>
                  <span style={styles.syncStatValue}>{syncProgress?.errors?.length || 0}</span>
                  <span style={styles.syncStatLabel}>Errores</span>
                </div>
              </div>

              {syncProgress?.errors && syncProgress.errors.length > 0 && (
                <div style={styles.syncErrors}>
                  <h4 style={styles.syncErrorsTitle}>Errores:</h4>
                  <ul>
                    {syncProgress.errors.map((err, i) => (
                      <li key={i} style={styles.syncErrorItem}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {syncResult && (
                <div style={styles.syncResult}>
                  <h4 style={styles.syncResultTitle}>✅ Sincronización completada</h4>
                  <div style={styles.syncResultStats}>
                    <p>Contenido agregado: <strong>{syncResult.content?.added || 0}</strong></p>
                    <p>Contenido actualizado: <strong>{syncResult.content?.updated || 0}</strong></p>
                    <p>Categorías agregadas: <strong>{syncResult.categories?.added || 0}</strong></p>
                    <p>Programas EPG: <strong>{syncResult.epg?.programs || 0}</strong></p>
                  </div>
                  <button style={styles.submitButton} onClick={closeSyncModal}>Cerrar</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div style={styles.modalOverlay} onClick={closeModal}>
          <div style={styles.modal} onClick={e => e.stopPropagation()}>
            <header style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>
                {editingProvider ? 'Editar proveedor' : 'Agregar proveedor'}
              </h2>
              <button style={styles.closeButton} onClick={closeModal}>×</button>
            </header>
            
            <form onSubmit={handleSubmit} style={styles.form}>
              <div style={styles.field}>
                <label style={styles.label}>Nombre *</label>
                <input
                  type="text"
                  style={styles.input}
                  value={formData.name}
                  onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  required
                  placeholder="Ej: Mi IPTV, Xtream Server, etc."
                />
              </div>

              <div style={styles.field}>
                <label style={styles.label}>Tipo *</label>
                <select
                  style={styles.select}
                  value={formData.type}
                  onChange={handleTypeChange}
                >
                  <option value="m3u">M3U</option>
                  <option value="m3u8">M3U8</option>
                  <option value="xtream">Xtream Codes</option>
                  <option value="url">URL directa</option>
                </select>
              </div>

              <div style={styles.field}>
                <label style={styles.label}>URL *</label>
                <input
                  type="url"
                  style={styles.input}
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
                  <div style={styles.field}>
                    <label style={styles.label}>Usuario *</label>
                    <input
                      type="text"
                      style={styles.input}
                      value={formData.username}
                      onChange={e => setFormData(prev => ({ ...prev, username: e.target.value }))}
                      required
                      placeholder="usuario"
                    />
                  </div>
                  <div style={styles.field}>
                    <label style={styles.label}>Contraseña *</label>
                    <input
                      type="password"
                      style={styles.input}
                      value={formData.password}
                      onChange={e => setFormData(prev => ({ ...prev, password: e.target.value }))}
                      required
                      placeholder="contraseña"
                    />
                  </div>
                </>
              )}

              <div style={styles.field}>
                <label style={styles.label}>URL EPG (opcional)</label>
                <input
                  type="url"
                  style={styles.input}
                  value={formData.epgUrl}
                  onChange={e => setFormData(prev => ({ ...prev, epgUrl: e.target.value }))}
                  placeholder="https://ejemplo.com/epg.xml.gz"
                />
              </div>

              <div style={styles.formActions}>
                <button type="button" style={styles.cancelButton} onClick={closeModal}>
                  Cancelar
                </button>
                <button type="submit" style={styles.submitButton}>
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

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: '1.5rem',
    maxWidth: '1200px',
    margin: '0 auto',
    minHeight: '100vh',
    background: '#000',
    color: '#fff'
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '2rem',
    flexWrap: 'wrap',
    gap: '1rem'
  },
  title: {
    fontSize: '1.75rem',
    fontWeight: '700',
    margin: 0
  },
  addButton: {
    background: '#e50914',
    color: '#fff',
    border: 'none',
    padding: '0.75rem 1.5rem',
    borderRadius: '4px',
    fontSize: '1rem',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'background 0.2s'
  },
  error: {
    background: '#e50914',
    color: '#fff',
    padding: '0.75rem 1rem',
    borderRadius: '4px',
    marginBottom: '1rem'
  },
  emptyState: {
    textAlign: 'center',
    padding: '4rem 2rem',
    background: '#141414',
    borderRadius: '8px'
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
    margin: '0 0 2rem',
    maxWidth: '400px',
    marginLeft: 'auto',
    marginRight: 'auto'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
    gap: '1.5rem'
  },
  card: {
    background: '#141414',
    borderRadius: '8px',
    padding: '1.5rem',
    border: '1px solid #2a2a2a',
    transition: 'border-color 0.2s, transform 0.2s'
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '1rem',
    gap: '1rem'
  },
  cardTitle: {
    margin: '0 0 0.5rem',
    fontSize: '1.1rem'
  },
  badge: {
    display: 'inline-block',
    padding: '0.25rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.7rem',
    fontWeight: '600',
    textTransform: 'uppercase'
  },
  cardActions: {
    display: 'flex',
    gap: '0.5rem'
  },
  iconButton: {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    fontSize: '1.1rem',
    padding: '0.25rem',
    borderRadius: '4px',
    color: '#b3b3b3'
  },
  cardInfo: {
    fontSize: '0.875rem',
    color: '#b3b3b3',
    lineHeight: '1.8'
  },
  infoRow: {
    margin: 0,
    wordBreak: 'break-all'
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.8)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '1rem'
  },
  modal: {
    background: '#141414',
    borderRadius: '12px',
    padding: '1.5rem',
    width: '100%',
    maxWidth: '500px',
    maxHeight: '90vh',
    overflow: 'auto',
    border: '1px solid #2a2a2a'
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '1.5rem',
    paddingBottom: '1rem',
    borderBottom: '1px solid #2a2a2a'
  },
  modalTitle: {
    margin: 0,
    fontSize: '1.25rem'
  },
  closeButton: {
    background: 'transparent',
    border: 'none',
    color: '#b3b3b3',
    fontSize: '1.5rem',
    cursor: 'pointer',
    lineHeight: 1
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem'
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem'
  },
  label: {
    fontSize: '0.875rem',
    fontWeight: '500',
    color: '#e5e5e5'
  },
  input: {
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '4px',
    padding: '0.75rem',
    color: '#fff',
    fontSize: '1rem',
    outline: 'none'
  },
  select: {
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '4px',
    padding: '0.75rem',
    color: '#fff',
    fontSize: '1rem',
    outline: 'none'
  },
  formActions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '1rem',
    marginTop: '0.5rem'
  },
  cancelButton: {
    background: 'transparent',
    border: '1px solid #333',
    color: '#b3b3b3',
    padding: '0.75rem 1.5rem',
    borderRadius: '4px',
    cursor: 'pointer'
  },
  submitButton: {
    background: '#e50914',
    color: '#fff',
    border: 'none',
    padding: '0.75rem 1.5rem',
    borderRadius: '4px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  loading: {
    textAlign: 'center',
    padding: '3rem',
    color: '#b3b3b3'
  },
  // Sync progress styles
  syncProgress: {
    padding: '1rem 0'
  },
  syncStage: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '1rem',
    fontSize: '1rem',
    fontWeight: '500'
  },
  syncStep: {
    color: '#b3b3b3',
    fontWeight: '400'
  },
  syncBar: {
    height: '8px',
    background: '#2a2a2a',
    borderRadius: '4px',
    overflow: 'hidden',
    marginBottom: '1.5rem'
  },
  syncFill: {
    height: '100%',
    background: 'linear-gradient(90deg, #e50914, #ff4444)',
    borderRadius: '4px',
    transition: 'width 0.3s ease'
  },
  syncStats: {
    display: 'flex',
    justifyContent: 'space-around',
    marginBottom: '1.5rem',
    padding: '1rem',
    background: '#1e1e1e',
    borderRadius: '8px'
  },
  syncStat: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.25rem'
  },
  syncStatValue: {
    fontSize: '1.5rem',
    fontWeight: '700',
    color: '#e50914'
  },
  syncStatLabel: {
    fontSize: '0.75rem',
    color: '#b3b3b3'
  },
  syncErrors: {
    marginBottom: '1.5rem',
    padding: '1rem',
    background: '#2a1a1a',
    borderRadius: '8px',
    border: '1px solid #442222'
  },
  syncErrorsTitle: {
    margin: '0 0 0.5rem',
    color: '#f87171'
  },
  syncErrorItem: {
    color: '#fca5a5',
    fontSize: '0.85rem',
    margin: '0.25rem 0',
    paddingLeft: '1rem'
  },
  syncResult: {
    padding: '1rem',
    background: '#1a2a1a',
    borderRadius: '8px',
    border: '1px solid #224422'
  },
  syncResultTitle: {
    margin: '0 0 1rem',
    color: '#4ade80'
  },
  syncResultStats: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '0.5rem',
    marginBottom: '1rem',
    fontSize: '0.9rem'
  }
};

export default ProvidersPage;