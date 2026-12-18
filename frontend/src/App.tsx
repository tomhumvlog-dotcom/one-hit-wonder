import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { api, clearSession } from './api';
import type { User } from './types';
import { AppShell } from './components/AppShell';
import { AuthPage } from './pages/AuthPage';
import { FeedPage } from './pages/FeedPage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { ActivityPage } from './pages/ActivityPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';
import { ShortsPage } from './pages/ShortsPage';
import { PostPage } from './pages/PostPage';
import { DisplayNamePage } from './pages/DisplayNamePage';
import { ModerationResultsPage } from './pages/ModerationResultsPage';

type AuthValue = { user: User | null; setUser: (user: User | null) => void; logout: () => Promise<void> };
const AuthContext = createContext<AuthValue | null>(null);
export const useAuth = () => useContext(AuthContext)!;

function Protected() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/auth" replace />;
  if (user.display_name_completed === false) return <Navigate to="/complete-profile" replace />;
  return <AppShell><Outlet /></AppShell>;
}

function RequireUser() {
  const { user } = useAuth();
  return user ? <Outlet /> : <Navigate to="/auth" replace />;
}

export default function App() {
  const [user, updateUser] = useState<User | null>(() => {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
  });
  const setUser = useCallback((next: User | null) => {
    updateUser(next);
    if (next) localStorage.setItem('user', JSON.stringify(next));
    else localStorage.removeItem('user');
  }, []);
  useEffect(() => {
    if (!user?.id || !localStorage.getItem('access_token')) return;
    let active = true;
    api<User>('/users/me').then((next) => { if (active) setUser(next); }).catch(() => {
      if (active && !localStorage.getItem('access_token')) setUser(null);
    });
    return () => { active = false; };
  }, [user?.id, setUser]);
  const logout = async () => {
    const refresh_token = localStorage.getItem('refresh_token');
    if (refresh_token) await api('/auth/logout', { method: 'POST', body: JSON.stringify({ refresh_token }) }).catch(() => null);
    clearSession(); setUser(null);
  };
  return (
    <AuthContext.Provider value={{ user, setUser, logout }}>
      <Routes>
        <Route path="/moderation-results" element={<ModerationResultsPage />} />
        <Route path="/auth" element={user ? <Navigate to={user.display_name_completed !== false ? '/' : '/complete-profile'} replace /> : <AuthPage />} />
        <Route path="/forgot-password" element={user ? <Navigate to={user.display_name_completed !== false ? '/' : '/complete-profile'} replace /> : <AuthPage initialMode="forgot" />} />
        <Route path="/reset-password" element={user ? <Navigate to={user.display_name_completed !== false ? '/' : '/complete-profile'} replace /> : <AuthPage initialMode="reset" />} />
        <Route element={<RequireUser />}>
          <Route path="/complete-profile" element={user?.display_name_completed === false ? <DisplayNamePage /> : <Navigate to="/" replace />} />
        </Route>
        <Route element={<Protected />}>
          <Route path="/" element={<FeedPage mode="home" />} />
          <Route path="/following" element={<FeedPage mode="following" />} />
          <Route path="/posts" element={<FeedPage mode="all" />} />
          <Route path="/posts/:postId" element={<PostPage />} />
          <Route path="/saved" element={<FeedPage mode="saved" />} />
          <Route path="/shorts" element={<ShortsPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/:username" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthContext.Provider>
  );
}

