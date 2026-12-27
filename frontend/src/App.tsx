import { useEffect, useState, lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { getSession } from './api';
import type { Session } from './types';
import Landing from './pages/Landing';
import Login from './pages/Login';
import { Spinner } from './components/UI';
const Dashboard = lazy(() => import('./Dashboard'));
const Docs = lazy(() => import('./pages/Docs'));
export default function App() {
  const [session, setSession] = useState<Session | null>(null),
    [checked, setChecked] = useState(false);
  useEffect(() => {
    getSession()
      .then(setSession)
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);
  return (
    <Suspense
      fallback={
        <div className="full-loading">
          <Spinner /> Loading Storix…
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/docs" element={<Docs />} />
        <Route
          path="/app/*"
          element={
            !checked ? (
              <div className="full-loading">
                <Spinner /> Connecting to control plane…
              </div>
            ) : session?.authenticated ? (
              <Dashboard session={session} setSession={setSession} />
            ) : (
              <Login
                onLogin={setSession}
                showLocalCredentials={session?.localDevelopment === true}
              />
            )
          }
        />
        <Route path="*" element={<Landing />} />
      </Routes>
    </Suspense>
  );
}
