import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { UserRole } from '../lib/domain.ts';

async function loadFirebaseAuth() {
  const [{ onAuthStateChanged, signInWithPopup, signOut }, { auth, googleAuthProvider }] =
    await Promise.all([import('firebase/auth'), import('../lib/firebase-client.ts')]);
  return { onAuthStateChanged, signInWithPopup, signOut, auth, googleAuthProvider };
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  avatarUrl?: string | null;
  emailVerified: boolean;
  engineerSlug?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  setSession: (token: string, user: AuthUser) => void;
  refreshUser: () => Promise<void>;
  signInWithGoogle: () => Promise<AuthUser>;
  logout: () => Promise<void>;
  apiFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_STORAGE_KEY = 'se_session_token';

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/privacy mode restrictions
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [loading, setLoading] = useState<boolean>(true);

  const apiFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [token]
  );

  const refreshUser = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { user: AuthUser };
        setUser(data.user);
      } else if (res.status === 401) {
        writeStoredToken(null);
        setToken(null);
        setUser(null);
      }
    } catch {
      // Keep current session state on transient network errors
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;
    const savedToken = readStoredToken();

    const restoreSaved = async () => {
      if (!savedToken) return;
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as { user: AuthUser };
          setToken(savedToken);
          setUser(data.user);
        } else if (res.status === 401) {
          writeStoredToken(null);
          setToken(null);
          setUser(null);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const init = async () => {
      await restoreSaved();
      if (!active) return;
      setLoading(false);
      // Load Firebase Auth asynchronously so it stays out of the critical entry bundle.
      try {
        const { onAuthStateChanged, auth } = await loadFirebaseAuth();
        if (!active) return;
        unsub = onAuthStateChanged(auth, async (fbUser) => {
          if (!active || !fbUser) return;
          try {
            const idToken = await fbUser.getIdToken();
            const res = await fetch('/api/auth/firebase', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            });
            if (res.ok && active) {
              const data = (await res.json()) as { user: AuthUser };
              writeStoredToken(idToken);
              setToken(idToken);
              setUser(data.user);
            }
          } catch {
            // Ignore sync failure
          }
        });
      } catch {
        // Ignore Firebase client init errors in offline/dev environments
      }
    };

    void init();
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  const setSession = useCallback((nextToken: string, nextUser: AuthUser) => {
    writeStoredToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setLoading(false);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthUser> => {
    const { signInWithPopup, auth, googleAuthProvider } = await loadFirebaseAuth();
    const result = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await result.user.getIdToken();
    const res = await fetch('/api/auth/firebase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const data = (await res.json()) as { user?: AuthUser; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Google sign-in failed.');
    }
    writeStoredToken(idToken);
    setToken(idToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    writeStoredToken(null);
    setToken(null);
    setUser(null);
    try {
      const { signOut, auth } = await loadFirebaseAuth();
      await signOut(auth);
    } catch {
      // Ignore if not signed into Firebase
    }
  }, []);

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      setSession,
      refreshUser,
      signInWithGoogle,
      logout,
      apiFetch,
    }),
    [user, token, loading, setSession, refreshUser, signInWithGoogle, logout, apiFetch]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
