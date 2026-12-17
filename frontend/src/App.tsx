import { t } from './language';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

import AccountSettings from './AccountSettings';
import ActivateAccount from './ActivateAccount';
import Recover from './Recover';
import ThemeButton from './ThemeButton';
import Login from './Login';
import Register from './Register';

import { apiRequest, ApiError, isIOS } from './api';

const TaskCalendar = lazy(() => import('./TaskCalendar'));
const AdminPanel = lazy(() => import('./AdminPanel'));

type User = {
  id: string;
  first_name: string;
  email: string;
  is_active: boolean;
  is_admin: boolean;
};

type AuthScreen = 'login' | 'register' | 'activate' | 'recover';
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

  const path = window.location.pathname.replace(/\/$/, '');
  const standalone = path === '/activate' || path === '/reset' || path === '/demo';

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
        setError(t("Could not verify your session."));
      }
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    if (!standalone) void checkSession();
  }, [checkSession, standalone]);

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

      setError(t("Could not sign out. Please try again."));
    }
  };

  if (path === '/demo') {
    return (
      <div className="calendar-session">
        <div className="shell session-toolbar demo-toolbar">
          <span>{t("Demo · Changes disappear when you leave or refresh.")}</span>
          <div><ThemeButton /><a href="/">{t("Exit demo")}</a></div>
        </div>
        <Suspense fallback={<p role="status">{t("Loading…")}</p>}>
          <TaskCalendar demo onSessionExpired={handleSessionExpired} />
        </Suspense>
      </div>
    );
  }

  if (standalone) {
    return <ActivateAccount reset={path === '/reset'} />;
  }

  if (checkingSession) {
    return (
      <div className="shell">
        <p>{t("Checking session…")}</p>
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

    if (authScreen === 'recover') {
      return <Recover onBack={() => setAuthScreen('login')} />;
    }

    if (authScreen === 'activate') {
      return <ActivateAccount onBackToLogin={() => setAuthScreen('login')} />;
    }

    return (
      <>
        {accountDeleted && (
          <div className="shell">
            <div className="admin-success" role="status">{t("Your account has been deleted.")}</div>
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        {authScreen === 'register' ? (
          <Register
            onRecover={() => setAuthScreen('recover')}
            onActivateClick={openActivation}
            onLoginClick={() => {
              setError('');
              setAuthScreen('login');
            }}
          />
        ) : (
          <Login
            onRecover={() => setAuthScreen('recover')}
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
      <div className="shell session-toolbar">
        <div>
          {appScreen !== 'calendar' && (
            <button type="button" onClick={() => setAppScreen('calendar')}>{t("Calendar")}</button>
          )}

          {user.is_admin && (
            <button
              type="button"
              onClick={() => setAppScreen('admin')}
              disabled={appScreen === 'admin'}
            >
              {t("Admin panel")}
            </button>
          )}
        </div>

        <div>
          <ThemeButton />
          <button
            className="session-account"
            type="button"
            onClick={() => setAppScreen('account')}
            disabled={appScreen === 'account'}
          >
            {t("Account settings")}
          </button>

          <button
            type="button"
            onClick={handleLogout}
          >
            {t("Sign out")}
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

      <Suspense fallback={<p className="shell" role="status">{t("Loading…")}</p>}>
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
      </Suspense>
    </div>
  );
}
