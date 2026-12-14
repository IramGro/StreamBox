import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTVMode } from '../../hooks/useTVMode';
import { useFocusManagement } from '../../hooks/useTVMode';
import { storage } from '../../services/storage';
import { 
  HomeIcon, LiveTvIcon, MovieIcon, SeriesIcon, 
  ContinueIcon, FavoritesIcon, ProvidersIcon, SettingsIcon,
  CloseIcon, MenuIcon
} from '../ui/Icons';

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
}

const navigation: NavItem[] = [
  { path: '/', label: 'Inicio', icon: <HomeIcon size={20} /> },
  { path: '/live', label: 'TV en vivo', icon: <LiveTvIcon size={20} /> },
  { path: '/movies', label: 'Películas', icon: <MovieIcon size={20} /> },
  { path: '/series', label: 'Series', icon: <SeriesIcon size={20} /> },
  { path: '/continue-watching', label: 'Continuar', icon: <ContinueIcon size={20} /> },
  { path: '/favorites', label: 'Mi lista', icon: <FavoritesIcon size={20} /> },
  { path: '/providers', label: 'Proveedores', icon: <ProvidersIcon size={20} /> },
  { path: '/settings', label: 'Ajustes', icon: <SettingsIcon size={20} /> },
];

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { isTVMode, toggleTVMode } = useTVMode();
  const location = useLocation();
  const isPlayerRoute = location.pathname.startsWith('/player/');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [providersCount, setProvidersCount] = useState(0);

  useEffect(() => {
    storage.providers.getAll().then(p => setProvidersCount(p.length));
  }, []);

  const { focusDirectional } = useFocusManagement();
  
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setSidebarOpen(false);
    if (isTVMode && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Backspace', 'Escape'].includes(e.key)) {
      e.preventDefault();
      const main = document.querySelector('main');
      if (main) {
        switch (e.key) {
          case 'ArrowUp':
            focusDirectional(main, 'up');
            break;
          case 'ArrowDown':
            focusDirectional(main, 'down');
            break;
          case 'ArrowLeft':
            focusDirectional(main, 'left');
            break;
          case 'ArrowRight':
            focusDirectional(main, 'right');
            break;
          case 'Enter':
            (document.activeElement as HTMLElement)?.click();
            break;
          case 'Backspace':
            window.history.back();
            break;
        }
      }
    }
  };

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTVMode, focusDirectional]);

  return (
    <div style={styles.container} className={isTVMode ? 'tv-mode' : ''}>
      {/* Sidebar */}
      <aside style={{ ...styles.sidebar, ...(sidebarOpen ? styles.sidebarOpen : {}) }} role="navigation" aria-label="Navegación principal">
        <div style={styles.sidebarHeader}>
          <h1 style={styles.logo}>STREAMBOX</h1>
          <button 
            style={styles.closeSidebarBtn}
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú"
          >
            <CloseIcon size={20} />
          </button>
        </div>
        
        <nav style={styles.nav}>
          <ul style={styles.navList}>
            {navigation.map(item => (
              <li key={item.path} style={styles.navItem}>
                <NavLink
                  to={item.path}
                  style={({ isActive }) => ({
                    ...styles.navLink,
                    ...(isActive ? styles.navLinkActive : {}),
                    ...(isTVMode && isActive ? styles.navLinkTVFocus : {})
                  })}
                  onClick={() => setSidebarOpen(false)}
                >
                  <span style={styles.navIcon}>{item.icon}</span>
                  <span>{item.label}</span>
                  {item.path === '/providers' && providersCount > 0 && (
                    <span style={styles.badge}>{providersCount}</span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div style={styles.sidebarFooter}>
          <button style={styles.tvModeToggle} onClick={toggleTVMode}>
            <span style={styles.tvModeIcon}>
              {isTVMode ? <SettingsIcon size={20} /> : <LiveTvIcon size={20} />}
            </span>
            <span>{isTVMode ? 'Modo escritorio' : 'Modo TV'}</span>
          </button>
          <div style={styles.version}>v1.0.0</div>
        </div>
      </aside>

      {/* Sidebar overlay for mobile */}
      {sidebarOpen && (
        <div 
          style={styles.overlay} 
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main content */}
      <main style={styles.main} role="main">
        {/* Mobile menu button (hidden on the immersive player screen) */}
        {!isPlayerRoute && (
          <button 
            style={styles.menuBtn}
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={sidebarOpen}
          >
            <MenuIcon size={22} />
          </button>
        )}

        {children}
      </main>

      {/* TV Mode indicator */}
      {isTVMode && (
        <div style={styles.tvIndicator} aria-live="polite">
          Modo TV activado - Usa flechas para navegar
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    minHeight: '100vh',
    background: '#000',
    color: '#fff'
  },
  sidebar: {
    width: '260px',
    background: '#0d0d0d',
    borderRight: '1px solid #2a2a2a',
    display: 'flex',
    flexDirection: 'column',
    position: 'fixed',
    top: 0,
    left: 0,
    bottom: 0,
    zIndex: 100,
    transform: 'translateX(-100%)',
    transition: 'transform 0.3s ease',
    overflowY: 'auto'
  },
  sidebarOpen: {
    transform: 'translateX(0)'
  },
  sidebarHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1.5rem',
    borderBottom: '1px solid #2a2a2a'
  },
  logo: {
    fontSize: '1.5rem',
    fontWeight: '700',
    margin: 0,
    background: 'linear-gradient(90deg, #e50914, #ff4444)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent'
  },
  closeSidebarBtn: {
    background: 'transparent',
    border: 'none',
    color: '#b3b3b3',
    fontSize: '1.5rem',
    cursor: 'pointer',
    padding: '0.25rem',
    lineHeight: 1
  },
  nav: {
    flex: 1,
    padding: '1rem 0'
  },
  navList: {
    listStyle: 'none',
    margin: 0,
    padding: 0
  },
  navItem: {
    margin: '0.25rem 1rem'
  },
  navLink: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    padding: '0.875rem 1rem',
    color: '#e5e5e5',
    textDecoration: 'none',
    borderRadius: '8px',
    fontSize: '1rem',
    fontWeight: '500',
    transition: 'background 0.2s, color 0.2s'
  },
  navLinkActive: {
    background: '#e50914',
    color: '#fff'
  },
  navLinkTVFocus: {
    outline: '3px solid #e50914',
    outlineOffset: '-3px'
  },
  navIcon: {
    fontSize: '1.25rem',
    width: '28px',
    textAlign: 'center',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  tvModeIcon: {
    width: '24px',
    height: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  badge: {
    marginLeft: 'auto',
    background: 'rgba(255,255,255,0.2)',
    padding: '0.125rem 0.5rem',
    borderRadius: '12px',
    fontSize: '0.75rem',
    fontWeight: '600'
  },
  sidebarFooter: {
    padding: '1.5rem',
    borderTop: '1px solid #2a2a2a'
  },
  tvModeToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    width: '100%',
    padding: '0.75rem 1rem',
    background: '#1e1e1e',
    border: '1px solid #333',
    borderRadius: '8px',
    color: '#e5e5e5',
    fontSize: '0.9rem',
    cursor: 'pointer',
    textAlign: 'left'
  },
  version: {
    marginTop: '1rem',
    textAlign: 'center',
    fontSize: '0.75rem',
    color: '#666'
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.5)',
    zIndex: 99,
    display: 'none'
  },
  main: {
    flex: 1,
    marginLeft: 0,
    minWidth: 0,
    transition: 'margin-left 0.3s ease'
  },
  menuBtn: {
    position: 'fixed',
    top: '1rem',
    left: '1rem',
    zIndex: 101,
    background: '#e50914',
    border: 'none',
    color: '#fff',
    width: '44px',
    height: '44px',
    borderRadius: '8px',
    fontSize: '1.5rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
  },
  tvIndicator: {
    position: 'fixed',
    bottom: '1rem',
    left: '50%',
    transform: 'translateX(-50%)',
    background: 'rgba(229, 9, 20, 0.9)',
    color: '#fff',
    padding: '0.5rem 1.5rem',
    borderRadius: '20px',
    fontSize: '0.875rem',
    fontWeight: '500',
    zIndex: 1000,
    animation: 'slideUp 0.3s ease'
  }
};

// Add CSS animation
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes slideUp {
    from { opacity: 0; transform: translateX(-50%) translateY(10px); }
    to { opacity: 1; transform: translateX(-50%) translateY(0); }
  }
  
  @media (min-width: 768px) {
    .main { margin-left: 260px; }
    .menuBtn { display: none; }
    .sidebar { transform: translateX(0); }
    .overlay { display: none !important; }
  }
  
  @media (max-width: 767px) {
    .sidebar { width: 280px; }
  }
  
  .tv-mode *:focus {
    outline: 3px solid #e50914 !important;
    outline-offset: 2px !important;
  }
  
  .tv-mode .navLink:focus {
    background: #e50914;
    color: #fff;
  }
`;
document.head.appendChild(styleSheet);

export default Layout;