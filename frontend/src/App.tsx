
import { useCallback, useEffect, useState } from 'react';

import AccountSettings from './AccountSettings';
import ActivateAccount from './ActivateAccount';
import AdminPanel from './AdminPanel';
import Login from './Login';
import Register from './Register';
import TaskCalendar from './TaskCalendar';

import { apiRequest, ApiError, isIOS } from './api';

type User = {
  id: string;
  first_name: string;
  email: string;
  is_active: boolean;
  is_admin: boolean;
};

type AuthScreen = 'login' | 'register' | 'activate';
type AppScreen = 'calendar' | 'admin' | 'account';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authScreen, setAuthScreen] =
    useState<AuthScreen>('login');
  const [appScreen, setAppScreen] =
    useState<AppScreen>('calendar');
  const [error, setError] = useState('');
  const [accountDeleted, setAccountDeleted] = useState(false);

  const path = window.location.pathname;

  const handleSessionExpired = useCallback(() => {
    setUser(null);
    setAuthScreen('login');
    setAppScreen('calendar');
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const currentUser =
        await apiRequest<User>('/auth/me');

      setUser(currentUser);
      setError('');

      if (!currentUser.is_admin) {
        setAppScreen(screen => screen === 'admin' ? 'calendar' : screen);
      }
    } catch (err) {
      setUser(null);
      setAppScreen('calendar');

      if (!(err instanceof ApiError && err.status === 401)) {
        setError('Nie udało się sprawdzić sesji.');
      }
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    if (path === '/activate' || path === '/activate/') {
      setCheckingSession(false);
      return;
    }

    void checkSession();
  }, [checkSession, path]);

  const handleLoginSuccess = async () => {
    setAccountDeleted(false);
    setCheckingSession(true);
    setAppScreen('calendar');
    await checkSession();
  };

  const handleLogout = async () => {
    try {
      await apiRequest<void>('/auth/logout', {
        method: 'POST'
      });

      setUser(null);
      setAuthScreen('login');
      setAppScreen('calendar');
      setError('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }

      setError('Nie udało się wylogować. Spróbuj ponownie.');
    }
  };

  if (path === '/activate' || path === '/activate/') {
    return <ActivateAccount />;
  }

  if (checkingSession) {
    return (
      <div className="shell">
        <p>Sprawdzanie sesji...</p>
      </div>
    );
  }

  if (!user) {
    const openActivation = isIOS
      ? () => {
        setError('');
        setAuthScreen('activate');
      }
      : undefined;

    if (authScreen === 'activate') {
      return <ActivateAccount onBackToLogin={() => setAuthScreen('login')} />;
    }

    return (
      <>
        {accountDeleted && (
          <div className="shell">
            <div className="admin-success" role="status">Twoje konto zostało usunięte.</div>
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        {authScreen === 'register' ? (
          <Register
            onActivateClick={openActivation}
            onLoginClick={() => {
              setError('');
              setAuthScreen('login');
            }}
          />
        ) : (
          <Login
            onActivateClick={openActivation}
            onLoginSuccess={handleLoginSuccess}
            onRegisterClick={() => {
              setError('');
              setAuthScreen('register');
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className={appScreen === 'calendar' ? 'calendar-session' : undefined}>
      <div
        className="shell session-toolbar"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap'
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center'
          }}
        >
          <button
            type="button"
            onClick={() => setAppScreen('calendar')}
            disabled={appScreen === 'calendar'}
          >
            Kalendarz
          </button>

          {user.is_admin && (
            <button
              type="button"
              onClick={() => setAppScreen('admin')}
              disabled={appScreen === 'admin'}
            >
              Panel administratora
            </button>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12
          }}
        >
          <button
            className="session-account"
            type="button"
            onClick={() => setAppScreen('account')}
            disabled={appScreen === 'account'}
          >
            Konto: {user.first_name}
          </button>

          <button
            type="button"
            onClick={handleLogout}
          >
            Wyloguj
          </button>
        </div>
      </div>

      {error && (
        <div className="shell">
          <div className="error" role="alert">
            {error}
          </div>
        </div>
      )}

      {appScreen === 'account' ? (
        <AccountSettings
          email={user.email}
          isAdmin={user.is_admin}
          onAccountDeleted={() => {
            handleSessionExpired();
            setError('');
            setAccountDeleted(true);
          }}
          onSessionExpired={handleSessionExpired}
        />
      ) : appScreen === 'admin' && user.is_admin ? (
        <AdminPanel
          currentUserId={user.id}
          onSessionExpired={handleSessionExpired}
        />
      ) : (
        <TaskCalendar
          onSessionExpired={handleSessionExpired}
        />
      )}
    </div>
  );
}
