// STREAMBOX - Main App Component

import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { HomePage } from './pages/HomePage';
import { LiveTVPage } from './pages/LiveTVPage';
import { MoviesPage } from './pages/MoviesPage';
import { SeriesPage } from './pages/SeriesPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { PlayerPage } from './pages/PlayerPage';
import { SettingsPage } from './pages/SettingsPage';
import { ContinueWatchingPage } from './pages/ContinueWatchingPage';
import { FavoritesWatchlistPage } from './pages/FavoritesWatchlistPage';

function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/live" element={<LiveTVPage />} />
        <Route path="/movies" element={<MoviesPage />} />
        <Route path="/series" element={<SeriesPage />} />
        <Route path="/providers" element={<ProvidersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/continue-watching" element={<ContinueWatchingPage />} />
        <Route path="/favorites" element={<FavoritesWatchlistPage />} />
        <Route path="/player/:type/:id" element={<PlayerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default App;