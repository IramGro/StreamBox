// STREAMBOX - Main Entry Point

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { initPWA } from './pwa/init';
import './styles/global.css';
import './styles/components.css';

// Error boundary for graceful error handling
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Application error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          padding: '2rem',
          textAlign: 'center',
          background: '#000',
          color: '#fff'
        }}>
          <h1 style={{ marginBottom: '1rem' }}>Something went wrong</h1>
          <p style={{ marginBottom: '2rem', color: '#b3b3b3' }}>
            {this.state.error?.message || 'An unexpected error occurred'}
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '0.75rem 1.5rem',
              background: '#e50914',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '1rem'
            }}
          >
            Reload Application
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

async function bootstrap() {
  try {
    // Initialize storage first (loads providers from localStorage)
    const { storage } = await import('./services/storage');
    await storage.initialize();

    const isFileProtocol = window.location.protocol === 'file:';
    const isTizenTV = isFileProtocol || Boolean((window as any).tizen);

    if (isTizenTV) {
      document.documentElement.classList.add('tizen-tv');
      try {
        localStorage.setItem('streambox_tv_mode', 'true');
      } catch {
        // ignore
      }
    }

    // Register Samsung Tizen TV remote keys if running as a Tizen TV app
    const tizenInput = (window as any).tizen?.tvinputdevice;
    if (tizenInput?.registerKey) {
      ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaRewind', 'MediaFastForward', 'MediaStop'].forEach((key) => {
        try {
          tizenInput.registerKey(key);
        } catch {
          // ignore unsupported keys
        }
      });
    }

    // Initialize PWA (skip on Tizen file://)
    if (!isFileProtocol) {
      await initPWA();
    }

    // Render app
    const root = ReactDOM.createRoot(
      document.getElementById('root')!
    );

    const Router = isFileProtocol ? HashRouter : BrowserRouter;

    root.render(
      <React.StrictMode>
        <Router>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </Router>
      </React.StrictMode>
    );
  } catch (error) {
    console.error('Failed to bootstrap application:', error);
    document.body.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;padding:2rem;text-align:center;background:#000;color:#fff;">
        <h1>Failed to start STREAMBOX</h1>
        <p>${error instanceof Error ? error.message : 'Unknown error'}</p>
        <button onclick="window.location.reload()" style="margin-top:1rem;padding:0.75rem 1.5rem;background:#e50914;color:#fff;border:none;border-radius:4px;cursor:pointer;">
          Retry
        </button>
      </div>
    `;
  }
}

bootstrap();