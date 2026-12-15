import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const AuthContext = createContext(null);

async function call(path, options = {}) {
  const response = await fetch(`/api/auth${path}`, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  let data = null;

  try {
    data = await response.json();
  } catch {
    throw new Error('Geen geldig API-antwoord. Controleer de backend.');
  }

  if (!response.ok) throw new Error(data?.message || 'Er ging iets mis.');

  return data;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setUser(await call('/me'));
    } catch {
      setUser(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email, password) => {
    const data = await call('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(data);
  };

  const register = async (full_name, email, password) => {
    const data = await call('/register', {
      method: 'POST',
      body: JSON.stringify({ full_name, email, password }),
    });
    setUser(data);
  };

  const logout = async () => {
    await call('/logout', { method: 'POST', body: '{}' });
    setUser(null);
  };

  const myBookings = () => call('/bookings');

  return (
    <AuthContext.Provider
      value={{ user, ready, login, register, logout, myBookings }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default function useAuth() {
  return useContext(AuthContext);
}