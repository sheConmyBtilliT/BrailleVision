import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken, clearToken, ApiError } from './api.js';

const AuthContext = createContext(null);

/**
 * Holds the signed-in user and their accessibility preferences.
 *
 * Preferences live here rather than in each page because they affect the whole
 * document — text scale and high contrast are applied to the root element, so
 * every screen honours them without having to opt in.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); setLoading(false); return; }
    try {
      const { user } = await api.get('/auth/me');
      setUser(user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  /* Applied to <html> so the whole page scales, including anything portalled
     outside the React root. */
  useEffect(() => {
    const root = document.documentElement;
    const p = user?.preferences;
    root.style.setProperty('--text-scale', p?.textScale ?? 1);
    root.dataset.contrast = p?.highContrast ? 'high' : 'normal';
  }, [user]);

  const login = async (email, password) => {
    const { token, user } = await api.post('/auth/login', { email, password });
    setToken(token);
    setUser(user);
    return user;
  };

  const logout = async () => {
    try { await api.post('/auth/logout'); } catch { /* the token is going anyway */ }
    clearToken();
    setUser(null);
  };

  /**
   * Applies the change in the interface first, then persists it.
   *
   * A controlled checkbox bound straight to server state snaps back to its old
   * value for the length of the round trip, which reads as the control being
   * broken. Applying locally first keeps it responsive; if the save fails the
   * previous value is put back and the error surfaced, so the interface never
   * claims a setting was saved when it was not.
   */
  const updatePreferences = async (patch) => {
    const previous = user?.preferences;
    setUser((u) => (u ? { ...u, preferences: { ...u.preferences, ...patch } } : u));
    try {
      const { preferences } = await api.patch('/me/preferences', patch);
      setUser((u) => (u ? { ...u, preferences } : u));
    } catch (err) {
      setUser((u) => (u ? { ...u, preferences: previous } : u));
      throw err;
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh, updatePreferences }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
