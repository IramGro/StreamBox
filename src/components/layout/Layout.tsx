import React, { useState, useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTVMode } from '../../hooks/useTVMode';
import { useFocusManagement } from '../../hooks/useTVMode';
import { storage } from '../../services/storage';
import {
  HomeIcon, LiveTvIcon, MovieIcon, SeriesIcon,
  ContinueIcon, FavoritesIcon, ProvidersIcon, SettingsIcon,
  CloseIcon, MenuIcon, SearchIcon
} from '../ui/Icons';
import { GlobalSearchModal } from '../search/GlobalSearchModal';
import { ProfileModal } from '../profiles/ProfileModal';
import { getActiveProfile, UserProfile } from '../../services/profiles';
import { getSyncCode, pullSyncFromCloud } from '../../services/syncCloud';
import '../../styles/layout.css';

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
  const isTizenTV = typeof document !== 'undefined' && document.documentElement.classList.contains('tizen-tv');
  const needsMenuOffset = !isPlayerRoute && location.pathname !== '/';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [activeProfile, setActiveProfileState] = useState<UserProfile>(() => getActiveProfile());
  const [providersCount, setProvidersCount] = useState(0);

  useEffect(() => {
    storage.providers.getAll().then(p => setProvidersCount(p.length));
    const onProfileChange = () => setActiveProfileState(getActiveProfile());
    window.addEventListener('streambox:profiles-change', onProfileChange);

    // Silent background cloud pull on app launch and whenever returning to the app
    const runAutoPull = () => {
      const code = getSyncCode();
      if (!code) return;
      pullSyncFromCloud(code)
        .then(() => storage.providers.getAll().then(p => setProvidersCount(p.length)))
        .catch(() => {
          // non-fatal if offline or no cloud snapshot yet
        });
    };

    runAutoPull();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runAutoPull();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('streambox:profiles-change', onProfileChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const { focusDirectional } = useFocusManagement();

  // On Tizen TV, keep textboxes readOnly while arrowing over them so the heavy TV keyboard
  // only opens when the user explicitly presses OK/Enter on the textbox.
  useEffect(() => {
    if (!isTizenTV) return;
    const isTextInput = (el: EventTarget | null): el is HTMLInputElement => {
      if (!(el instanceof HTMLInputElement)) return false;
      return ['text', 'search', 'url', 'password', 'email', ''].includes(el.type);
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isTextInput(e.target) && !e.target.dataset.tvUnlocked) {
        e.target.readOnly = true;
      }
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isTextInput(e.target)) {
        delete e.target.dataset.tvUnlocked;
        e.target.readOnly = true;
      }
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [isTizenTV]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setSearchOpen((open) => !open);
      return;
    }
    if (e.key === 'Escape') {
      setSidebarOpen(false);
      setSearchOpen(false);
    }
    // Samsung Tizen TV remote Back button (keyCode 10009 / XF86Back)
    if (e.keyCode === 10009 || e.key === 'XF86Back') {
      e.preventDefault();
      if (searchOpen) {
        setSearchOpen(false);
        return;
      }
      if (sidebarOpen) {
        setSidebarOpen(false);
        return;
      }
      window.history.back();
      return;
    }

    if (isTVMode && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Backspace', 'Escape'].includes(e.key)) {
      const activeEl = document.activeElement as HTMLInputElement | null;
      const activeTag = activeEl?.tagName;
      if (e.key === 'Escape' && searchOpen) {
        e.preventDefault();
        setSearchOpen(false);
        return;
      }
      // Allow typing/moving cursor inside text inputs, except ArrowDown/ArrowUp or ArrowRight at end of text
      if (activeTag === 'TEXTAREA' && e.key !== 'Escape') return;
      if (activeTag === 'INPUT' && activeEl) {
        // When focused on the player seek bar, let Player.tsx handle Left/Right seeking
        if (activeEl.dataset.playerSeek === 'true' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          return;
        }
        // On Tizen TV: if textbox is locked (readOnly), Enter unlocks it & opens the TV keyboard; arrows navigate away
        if (isTizenTV && activeEl.readOnly) {
          if (e.key === 'Enter') {
            e.preventDefault();
            activeEl.dataset.tvUnlocked = '1';
            activeEl.readOnly = false;
            activeEl.focus();
            activeEl.click();
            return;
          }
          // Let arrows move focus freely out of locked input
        } else {
          if (e.key === 'Backspace') return;
          const pos = activeEl.selectionStart ?? 0;
          const len = activeEl.value?.length ?? 0;
          if (e.key === 'ArrowLeft' && pos > 0) return;
          if (e.key === 'ArrowRight' && pos < len) return;
        }
      }
      if (activeTag === 'SELECT' && e.key === 'Enter') return;
      e.preventDefault();
      // If a modal is open, trap D-pad focus inside the modal so it never jumps to elements behind it
      const openModal = document.querySelector<HTMLElement>('.modal, .global-search-modal');
      const scope = openModal || (document.querySelector('.app-shell') as HTMLElement) || document.body;
      switch (e.key) {
        case 'ArrowUp':
          focusDirectional(scope, 'up');
          break;
        case 'ArrowDown':
          focusDirectional(scope, 'down');
          break;
        case 'ArrowLeft':
          focusDirectional(scope, 'left');
          break;
        case 'ArrowRight':
          focusDirectional(scope, 'right');
          break;
        case 'Enter':
          (document.activeElement as HTMLElement)?.click();
          break;
        case 'Backspace':
          window.history.back();
          break;
      }
    }
  };

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTVMode, focusDirectional, searchOpen, sidebarOpen]);

  return (
    <div
      className={`app-shell${isTVMode ? ' tv-mode' : ''}${isPlayerRoute ? ' app-shell--immersive' : ''}`}
    >
      <header className="app-topbar" role="banner">
        <Link to="/" className="app-brand" aria-label="STREAMBOX, ir al inicio" tabIndex={isTizenTV ? -1 : undefined}>
          <span className="app-brand-mark" aria-hidden="true">S</span>
          <span className="app-brand-name">STREAMBOX</span>
        </Link>

        <nav className="app-topbar-nav" aria-label="Navegación principal">
          {navigation.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `app-topbar-link${isActive ? ' is-active' : ''}`}
            >
              <span>{item.label}</span>
              {item.path === '/providers' && providersCount > 0 && (
                <span className="app-topbar-dot" aria-hidden="true" />
              )}
            </NavLink>
          ))}
        </nav>

        <div className="app-topbar-actions">
          <button
            type="button"
            className="app-topbar-icon-btn"
            onClick={() => setSearchOpen(true)}
            aria-label="Buscar en todo el catálogo"
            title="Buscar (Ctrl+K)"
          >
            <SearchIcon size={18} />
          </button>
          <button
            type="button"
            className="app-topbar-profile-btn"
            onClick={() => setProfileOpen(true)}
            aria-label={`Perfil: ${activeProfile.name}`}
            title={`Cambiar perfil (${activeProfile.name})`}
          >
            <span className="app-topbar-avatar" style={{ background: activeProfile.color }}>
              {activeProfile.avatar}
            </span>
            <span className="app-topbar-profile-name">{activeProfile.name}</span>
          </button>
        </div>
      </header>

      <aside
        className={`app-sidebar${sidebarOpen ? ' is-open' : ''}`}
        role="navigation"
        aria-label="Navegación principal"
      >
        <div className="app-sidebar-header">
          <Link to="/" className="app-brand" aria-label="STREAMBOX, ir al inicio" tabIndex={isTizenTV ? -1 : undefined}>
            <span className="app-brand-mark" aria-hidden="true">S</span>
            <span className="app-brand-text">
              <span className="app-brand-name">STREAMBOX</span>
              <span className="app-brand-tagline">Tu cine, donde sea</span>
            </span>
          </Link>
          <button
            type="button"
            className="app-sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <button
          type="button"
          className="app-sidebar-search"
          onClick={() => {
            setSidebarOpen(false);
            setProfileOpen(true);
          }}
        >
          <span className="app-topbar-avatar" style={{ background: activeProfile.color, width: 24, height: 24, fontSize: '0.72rem' }}>
            {activeProfile.avatar}
          </span>
          <span>Perfil: {activeProfile.name}</span>
        </button>

        <button
          type="button"
          className="app-sidebar-search"
          onClick={() => {
            setSidebarOpen(false);
            setSearchOpen(true);
          }}
        >
          <SearchIcon size={16} />
          <span>Buscar todo...</span>
          <kbd>Ctrl K</kbd>
        </button>

        <nav className="app-nav">
          <p className="app-nav-label">Explorar</p>
          <ul className="app-nav-list">
            {navigation.map(item => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) => `app-nav-link${isActive ? ' is-active' : ''}`}
                  onClick={() => setSidebarOpen(false)}
                >
                  <span className="app-nav-icon">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.path === '/providers' && providersCount > 0 && (
                    <span className="app-nav-badge">{providersCount}</span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="app-sidebar-footer">
          {!isTizenTV && (
            <button type="button" className="app-tv-toggle" onClick={toggleTVMode}>
              <span className="app-tv-toggle-icon">
                {isTVMode ? <SettingsIcon size={18} /> : <LiveTvIcon size={18} />}
              </span>
              <span className="app-tv-toggle-text">
                <span className="app-tv-toggle-title">
                  {isTVMode ? 'Modo escritorio' : 'Modo TV'}
                </span>
                <span className="app-tv-toggle-hint">
                  {isTVMode ? 'Volver a la vista normal' : 'Navega con el control remoto'}
                </span>
              </span>
            </button>
          )}
          <div className="app-version">
            <span className="app-version-dot" aria-hidden="true" />
            v1.0.0
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="app-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <main className={`app-main${needsMenuOffset ? ' app-main--with-menu' : ''}`} role="main">
        {!isPlayerRoute && (
          <header className="app-mobile-header" role="banner">
            <div className="app-mobile-header-top">
              <button
                type="button"
                className="app-mobile-menu-icon"
                onClick={() => setSidebarOpen(true)}
                aria-label="Abrir menú"
                aria-expanded={sidebarOpen}
              >
                <MenuIcon size={22} />
              </button>

              <Link to="/" className="app-mobile-logo" aria-label="STREAMBOX">
                STREAMBOX
              </Link>

              <button
                type="button"
                className="app-mobile-profile-btn"
                onClick={() => setProfileOpen(true)}
                aria-label={`Perfil: ${activeProfile.name}`}
                style={{ background: activeProfile.color }}
              >
                {activeProfile.avatar}
              </button>
            </div>

            <nav className="app-mobile-subtabs" aria-label="Secciones">
              <NavLink to="/" end className={({ isActive }) => `app-mobile-subtab${isActive ? ' is-active' : ''}`}>
                Todo
              </NavLink>
              <NavLink to="/series" className={({ isActive }) => `app-mobile-subtab${isActive ? ' is-active' : ''}`}>
                Series
              </NavLink>
              <NavLink to="/movies" className={({ isActive }) => `app-mobile-subtab${isActive ? ' is-active' : ''}`}>
                Películas
              </NavLink>
              <NavLink to="/live" className={({ isActive }) => `app-mobile-subtab${isActive ? ' is-active' : ''}`}>
                TV en vivo
              </NavLink>
              <NavLink to="/favorites" className={({ isActive }) => `app-mobile-subtab${isActive ? ' is-active' : ''}`}>
                Mi lista
              </NavLink>
            </nav>
          </header>
        )}

        {children}
      </main>

      {!isPlayerRoute && !isTVMode && (
        <nav className="app-tabbar app-tabbar--floating" aria-label="Navegación rápida">
          <NavLink to="/" end className={({ isActive }) => `app-tabbar-item${isActive ? ' is-active' : ''}`} aria-label="Inicio">
            <HomeIcon size={22} />
          </NavLink>
          <button type="button" className="app-tabbar-item" onClick={() => setSearchOpen(true)} aria-label="Buscar">
            <SearchIcon size={22} />
          </button>
          <NavLink to="/favorites" className={({ isActive }) => `app-tabbar-item${isActive ? ' is-active' : ''}`} aria-label="Mi lista">
            <FavoritesIcon size={22} />
          </NavLink>
          <NavLink to="/live" className={({ isActive }) => `app-tabbar-item${isActive ? ' is-active' : ''}`} aria-label="TV en vivo">
            <LiveTvIcon size={22} />
          </NavLink>
        </nav>
      )}

      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
}

export default Layout;
