import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Landing } from './pages/Landing';
import { TvScreen } from './pages/TvScreen';
import { Controller } from './pages/Controller';
import { TvRemote } from './pages/TvRemote';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/tv" element={<TvScreen />} />
        <Route path="/remote/:code" element={<TvRemote />} />
        <Route path="/join/:code" element={<Controller />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
