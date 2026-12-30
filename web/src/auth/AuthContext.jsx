import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, isAbortError, subscribeUnauthorized } from '../lib/api.js';

const AuthContext = createContext(null);

const ANONYMOUS = {
  status: 'anonymous',
  user: null,
  worker: null,
  error: null,
  notice: null,
};

function sessionStateFrom(data) {
  if (data?.user) {
    return {
      status: 'authenticated',
      user: data.user,
      worker: null,
      error: null,
      notice: null,
    };
  }
  if (data?.worker) {
    return {
      status: 'worker',
      user: null,
      worker: data.worker,
      error: null,
      notice: null,
    };
  }
  return ANONYMOUS;
}

function sessionErrorState(error) {
  if (error.status === 401) {
    return ANONYMOUS;
  }
  return {
    status: 'error',
    user: null,
    worker: null,
    error: error.message,
    notice: null,
  };
}

export function AuthProvider({ children }) {
  const [state, setState] = useState({
    status: 'loading',
    user: null,
    worker: null,
    error: null,
    notice: null,
  });

  const fetchSession = useCallback(async () => {
    try {
      const data = await apiRequest('/auth/me', { auth: false });
      setState(sessionStateFrom(data));
    } catch (error) {
      if (!isAbortError(error)) {
        setState(sessionErrorState(error));
      }
    }
  }, []);

  const refresh = useCallback(() => {
    setState((previous) => ({
      ...previous,
      status: 'loading',
      error: null,
    }));
    return fetchSession();
  }, [fetchSession]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiRequest('/auth/me', { auth: false, signal: controller.signal })
      .then((data) => {
        if (active) {
          setState(sessionStateFrom(data));
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setState(sessionErrorState(error));
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(
    () =>
      subscribeUnauthorized(() => {
        setState((previous) => {
          if (previous.status !== 'authenticated') {
            return previous;
          }
          return {
            ...ANONYMOUS,
            notice: 'Tu sesión venció. Inicia sesión de nuevo para continuar.',
          };
        });
      }),
    [],
  );

  const login = useCallback(async (username, password) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { username, password },
      auth: false,
    });
    setState({
      status: 'authenticated',
      user: data.user,
      worker: null,
      error: null,
      notice: null,
    });
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', auth: false });
    } finally {
      setState(ANONYMOUS);
    }
  }, []);

  const clearNotice = useCallback(() => {
    setState((previous) => (previous.notice ? { ...previous, notice: null } : previous));
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      isManager: state.status === 'authenticated',
      refresh,
      login,
      logout,
      clearNotice,
    }),
    [state, refresh, login, logout, clearNotice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }
  return context;
}
