import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Landing } from './pages/Landing';

// Phones only download the controller bundle, and the TV only the host bundle.
const TvScreen = lazy(() => import('./pages/TvScreen').then((module) => ({ default: module.TvScreen })));
const Controller = lazy(() => import('./pages/Controller').then((module) => ({ default: module.Controller })));
const TvRemote = lazy(() => import('./pages/TvRemote').then((module) => ({ default: module.TvRemote })));

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<main className="route-loading" aria-busy="true" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/tv" element={<TvScreen />} />
          <Route path="/remote/:code" element={<TvRemote />} />
          <Route path="/join/:code" element={<Controller />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
