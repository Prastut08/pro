import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, authFetch, getLocalAuthToken, logOut } from '../lib/firebase.ts';
import type {
  AppUser,
  CustomerProfile,
  DirectMessage,
  FreelancerProfile,
  NotificationItem,
  PortfolioItem,
} from '../types.ts';

interface WsEvent {
  type: string;
  data?: unknown;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: AppUser | null;
  customerProfile: CustomerProfile | null;
  freelancerProfile: FreelancerProfile | null;
  portfolios: PortfolioItem[];
  notifications: NotificationItem[];
  unreadNotifications: number;
  loading: boolean;
  authError: string | null;
  route: string;
  navigate: (path: string) => void;
  refreshAccount: () => Promise<AppUser | null>;
  refreshNotifications: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  signOutUser: () => Promise<void>;
  subscribeWs: (handler: (event: WsEvent) => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [freelancerProfile, setFreelancerProfile] = useState<FreelancerProfile | null>(null);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');

  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<(event: WsEvent) => void>>(new Set());

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!auth.currentUser && !getLocalAuthToken()) {
      setNotifications([]);
      return;
    }
    try {
      const res = await authFetch('/api/notifications');
      if (res.ok) {
        const json = await res.json();
        setNotifications(json.notifications ?? []);
      }
    } catch (err) {
      console.warn('Could not load notifications:', err);
    }
  }, []);

  const refreshAccount = useCallback(async (): Promise<AppUser | null> => {
    if (!auth.currentUser && !getLocalAuthToken()) {
      setUser(null);
      setCustomerProfile(null);
      setFreelancerProfile(null);
      setPortfolios([]);
      setNotifications([]);
      return null;
    }
    try {
      setAuthError(null);
      const res = await authFetch('/api/me');
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ error: 'Failed to load profile' }));
        setAuthError(errBody.error ?? 'Failed to load account.');
        return null;
      }
      const data = await res.json();
      setUser(data.user);
      setCustomerProfile(data.customerProfile ?? null);
      setFreelancerProfile(data.freelancerProfile ?? null);
      setPortfolios(data.portfolios ?? []);
      await refreshNotifications();
      return data.user as AppUser;
    } catch (err) {
      console.error('Failed to sync account:', err);
      setAuthError('Unable to reach the server. Please refresh and try again.');
      return null;
    }
  }, [refreshNotifications]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser || getLocalAuthToken()) {
        await refreshAccount();
      } else {
        setUser(null);
        setCustomerProfile(null);
        setFreelancerProfile(null);
        setPortfolios([]);
        setNotifications([]);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [refreshAccount]);

  // Authenticated WebSocket connection for real-time messaging & notifications.
  // Same-origin (/ws) so it works behind any host and uses wss:// on https.
  useEffect(() => {
    const activeTokenSource = firebaseUser || getLocalAuthToken();
    if (!activeTokenSource) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const clearReconnect = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const resolveWebSocketUrl = (): string => {
      const explicitWs = import.meta.env.VITE_WS_URL as string | undefined;
      if (explicitWs && explicitWs.trim()) {
        const trimmed = explicitWs.trim().replace(/\/+$/, '');
        return trimmed.endsWith('/ws') ? trimmed : `${trimmed}/ws`;
      }
      const apiBase = import.meta.env.VITE_API_URL as string | undefined;
      if (apiBase && apiBase.trim()) {
        const url = new URL(apiBase.trim());
        const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${wsProto}//${url.host}/ws`;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${window.location.host}/ws`;
    };

    const MAX_RECONNECT_ATTEMPTS = 10;

    const connect = async () => {
      if (cancelled) return;
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      const localTok = getLocalAuthToken();
      if (!auth.currentUser && !localTok) return;
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : localTok!;
        const ws = new WebSocket(resolveWebSocketUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          ws.send(JSON.stringify({ type: 'auth', token }));
        };

        ws.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data) as WsEvent;
            if (parsed.type === 'notification:created' && parsed.data) {
              const incoming = parsed.data as NotificationItem;
              setNotifications((prev) =>
                prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev],
              );
            }
            for (const listener of listenersRef.current) {
              listener(parsed);
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = (event) => {
          if (wsRef.current === ws) wsRef.current = null;
          if (cancelled || event.code === 1008 || attempt >= MAX_RECONNECT_ATTEMPTS) return;
          // Bounded exponential backoff with jitter to avoid reconnect loops.
          attempt += 1;
          const base = Math.min(30_000, 1_000 * 2 ** Math.min(attempt - 1, 5));
          const jitter = Math.random() * 1_000;
          reconnectTimer = window.setTimeout(connect, base + jitter);
        };

        ws.onerror = () => {
          // onclose follows; ensure no socket reference leaks.
          if (wsRef.current === ws) wsRef.current = null;
        };
      } catch {
        if (cancelled) return;
        attempt += 1;
        const base = Math.min(30_000, 1_000 * 2 ** Math.min(attempt - 1, 5));
        const jitter = Math.random() * 1_000;
        reconnectTimer = window.setTimeout(connect, base + jitter);
      }
    };

    connect();

    return () => {
      cancelled = true;
      clearReconnect();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [firebaseUser]);

  const subscribeWs = useCallback((handler: (event: WsEvent) => void) => {
    listenersRef.current.add(handler);
    return () => {
      listenersRef.current.delete(handler);
    };
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      const res = await authFetch('/api/notifications/read-all', { method: 'POST' });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      }
    } catch (err) {
      console.warn('Mark read failed:', err);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await logOut();
    setUser(null);
    setCustomerProfile(null);
    setFreelancerProfile(null);
    setPortfolios([]);
    setNotifications([]);
    navigate('/');
  }, [navigate]);

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        customerProfile,
        freelancerProfile,
        portfolios,
        notifications,
        unreadNotifications,
        loading,
        authError,
        route,
        navigate,
        refreshAccount,
        refreshNotifications,
        markAllNotificationsRead,
        signOutUser,
        subscribeWs,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export type { DirectMessage };
