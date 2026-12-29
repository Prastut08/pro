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

  // Authenticated WebSocket connection for real-time messaging & notifications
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

    const connect = async () => {
      const localTok = getLocalAuthToken();
      if (cancelled || (!auth.currentUser && !localTok)) return;
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : localTok!;
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
        wsRef.current = ws;

        ws.onopen = () => {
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

        ws.onclose = () => {
          if (!cancelled) {
            reconnectTimer = window.setTimeout(connect, 4000);
          }
        };
      } catch {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 6000);
        }
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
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
