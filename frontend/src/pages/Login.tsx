import { useState, type FormEvent } from 'react';
import { ArrowRight, ShieldCheck, Network } from 'lucide-react';
import { Link } from 'react-router-dom';
import { login } from '../api';
import type { Session } from '../types';
import { Logo, Spinner } from '../components/UI';
export default function Login({
  onLogin,
  showLocalCredentials = false,
}: {
  onLogin: (session: Session) => void;
  showLocalCredentials?: boolean;
}) {
  const [username, setUsername] = useState('admin'),
    [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await login(username, password));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <div className="login-story">
        <Logo />
        <div>
          <span className="eyebrow">THE RESILIENT STORAGE LAYER</span>
          <h1>
            A little failure.
            <br />A lot of <em>resilience.</em>
          </h1>
          <p>Your objects, replicated across independent nodes. Your cluster, made visible.</p>
          <Network size={150} strokeWidth={0.6} />
        </div>
        <small>Built with Java. Designed for the unexpected.</small>
      </div>
      <main className="login-main">
        <Link className="back-link" to="/">
          ← Back to Storix
        </Link>
        <div className="login-form">
          <span className="small-icon">
            <ShieldCheck size={24} />
          </span>
          <span className="eyebrow">CONTROL PLANE</span>
          <h1>Welcome to your cluster.</h1>
          <p>Sign in to see what’s happening under the hood.</p>
          <form onSubmit={submit}>
            <label>
              Username
              <input
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                autoComplete="current-password"
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy ? (
                <Spinner />
              ) : (
                <>
                  Open control plane
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>
          {showLocalCredentials && (
            <div className="local-note">
              <span className="status-dot" /> Local development credentials
              <p>
                <code>admin</code> / <code>storix-local-admin</code>
                <br />
                Read-only: <code>viewer</code> / <code>storix-local-viewer</code>
              </p>
              <small>Override these using environment variables before deployment.</small>
            </div>
          )}
        </div>
        <small className="login-footer">Storix · Store Anything. Survive Everything.</small>
      </main>
    </div>
  );
}
