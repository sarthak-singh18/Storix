import { useState, useEffect } from 'react';
import { NavLink, Routes, Route, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderOpen,
  Network,
  GitBranch,
  FlaskConical,
  ScrollText,
  Settings2,
  BookOpen,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
  Bell,
  LogOut,
  Command,
  ArrowUpRight,
  RefreshCw,
  Menu,
  X,
} from 'lucide-react';
import { ClusterProvider, useCluster } from './ClusterContext';
import { Logo, Badge, Spinner } from './components/UI';
import { logout } from './api';
import type { Session } from './types';
import OverviewPage from './pages/Overview';
import ObjectsPage from './pages/Objects';
import NodesPage from './pages/Nodes';
import ReplicationPage from './pages/Replication';
import Laboratory from './pages/Laboratory';
import Logs from './pages/Logs';
import Settings from './pages/Settings';
const nav = [
  { path: '', label: 'Overview', icon: LayoutDashboard },
  { path: 'objects', label: 'Object explorer', icon: FolderOpen },
  { path: 'nodes', label: 'Storage nodes', icon: Network },
  { path: 'replication', label: 'Replication', icon: GitBranch },
  { path: 'laboratory', label: 'Failure laboratory', icon: FlaskConical },
  { path: 'logs', label: 'Event stream', icon: ScrollText },
];
export default function Dashboard({
  session,
  setSession,
}: {
  session: Session;
  setSession: (s: Session) => void;
}) {
  return (
    <ClusterProvider session={session} onExpired={setSession}>
      <Shell onLogout={setSession} />
    </ClusterProvider>
  );
}
function Shell({ onLogout }: { onLogout: (s: Session) => void }) {
  const { overview, events, loading, error, streamConnected, refresh, run, session } = useCluster();
  const [collapsed, setCollapsed] = useState(false),
    [notifications, setNotifications] = useState(false),
    [profile, setProfile] = useState(false),
    [mobile, setMobile] = useState(false),
    [dark, setDark] = useState(() => localStorage.getItem('storix-theme') === 'dark');
  const location = useLocation();
  const page = location.pathname.split('/')[2] || '';
  const label = nav.find((n) => n.path === page)?.label || 'Cluster settings';
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('storix-theme', dark ? 'dark' : 'light');
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [dark]);
  useEffect(() => {
    setMobile(false);
    setNotifications(false);
    setProfile(false);
  }, [location.pathname]);
  return (
    <div className={`dashboard ${collapsed ? 'collapsed' : ''}`}>
      <aside className={`sidebar ${mobile ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <Logo compact={collapsed} />
          <button
            className="icon-button sidebar-close"
            onClick={() => setMobile(false)}
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>
        <div className="workspace-switch">
          <span className="workspace-icon">
            <Command size={18} />
          </span>
          {!collapsed && (
            <>
              <span>
                <b>Local workspace</b>
                <small>Distributed storage</small>
              </span>
              <ChevronDown size={14} />
            </>
          )}
        </div>
        <span className="nav-label">{collapsed ? '···' : 'WORKSPACE'}</span>
        <nav>
          {nav.map((n) => (
            <NavLink
              end={n.path === ''}
              key={n.path}
              to={`/app${n.path ? '/' + n.path : ''}`}
              title={collapsed ? n.label : undefined}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <n.icon size={18} />
              {!collapsed && (
                <>
                  <span>{n.label}</span>
                  {n.path === 'nodes' && <small>{overview?.totalNodes ?? '—'}</small>}
                  {n.path === 'laboratory' && <span className="nav-lab-dot" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-cluster">
            <span className={`status-dot ${overview?.status === 'HEALTHY' ? '' : 'warning'}`} />
            {!collapsed && (
              <>
                <div>
                  <b>
                    {overview?.status === 'HEALTHY'
                      ? 'Cluster operational'
                      : overview?.status?.toLowerCase() || 'Connecting…'}
                  </b>
                  <small>
                    {overview?.activeNodes ?? '—'} of {overview?.totalNodes ?? '—'} nodes online
                  </small>
                </div>
                <ActivityTiny />
              </>
            )}
          </div>
          <NavLink to="/app/settings" className="nav-item">
            <Settings2 size={18} />
            {!collapsed && 'Cluster settings'}
          </NavLink>
          <Link to="/docs" className="nav-item">
            <BookOpen size={18} />
            {!collapsed && (
              <>
                <span>Documentation</span>
                <ArrowUpRight size={14} />
              </>
            )}
          </Link>
          <button className="collapse-button" onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? (
              <ChevronsRight size={17} />
            ) : (
              <>
                <ChevronsLeft size={17} />
                <span>Collapse sidebar</span>
                <kbd>⌘ [</kbd>
              </>
            )}
          </button>
        </div>
      </aside>
      {mobile && <div className="sidebar-overlay" onClick={() => setMobile(false)} />}
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button sidebar-toggle"
              onClick={() => setMobile(true)}
              aria-label="Open sidebar"
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <b>{label}</b>
          </div>
          <div className="topbar-actions">
            <span className={`stream-indicator ${streamConnected ? '' : 'disconnected'}`}>
              <i />
              {streamConnected ? 'Live updates' : 'Polling'}
            </span>
            <span className="top-divider" />
            <button
              className="icon-button"
              aria-label={dark ? 'Use light theme' : 'Use dark theme'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="dropdown-anchor">
              <button
                className="icon-button notification-button"
                aria-label="Notifications"
                aria-expanded={notifications}
                onClick={() => {
                  setNotifications(!notifications);
                  setProfile(false);
                }}
              >
                <Bell size={18} />
                {events.some((e) => e.severity === 'WARN' || e.severity === 'ERROR') && <i />}
              </button>
              {notifications && (
                <div className="dropdown notification-dropdown">
                  <h3>Cluster notifications</h3>
                  {events.slice(0, 5).map((e) => (
                    <div className="notification" key={e.id}>
                      <Badge state={e.severity} label={e.component} />
                      <p>{e.description}</p>
                      <small>{new Date(e.timestamp).toLocaleTimeString()}</small>
                    </div>
                  ))}
                  {!events.length && <p>No events recorded yet.</p>}
                  <Link to="/app/logs">
                    View event stream
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              )}
            </div>
            <div className="dropdown-anchor">
              <button
                className="avatar"
                aria-label="User profile"
                aria-expanded={profile}
                onClick={() => {
                  setProfile(!profile);
                  setNotifications(false);
                }}
              >
                {session.username.slice(0, 2).toUpperCase()}
              </button>
              {profile && (
                <div className="dropdown profile-dropdown">
                  <b>{session.username}</b>
                  <small>{session.role.toLowerCase()} access</small>
                  <button
                    onClick={() =>
                      run(async () => {
                        onLogout(await logout());
                      })
                    }
                  >
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="dashboard-main">
          {error && (
            <div className="connection-error" role="alert">
              <span>
                {error}
                {overview ? ' · Showing last received snapshot.' : ''}
              </span>
              <button onClick={refresh}>
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          )}
          {loading ? (
            <div className="full-loading">
              <Spinner /> Reading cluster telemetry…
            </div>
          ) : !overview ? (
            <div className="full-loading">
              <Network size={30} />
              <h2>Control plane unavailable</h2>
              <p>Start the backend and storage nodes, then retry.</p>
              <button className="button primary" onClick={refresh}>
                Reconnect
              </button>
            </div>
          ) : (
            <div className="page-content" key={page}>
              <Routes>
                <Route index element={<OverviewPage />} />
                <Route path="objects" element={<ObjectsPage />} />
                <Route path="nodes" element={<NodesPage />} />
                <Route path="replication" element={<ReplicationPage />} />
                <Route path="laboratory" element={<Laboratory />} />
                <Route path="logs" element={<Logs />} />
                <Route path="settings" element={<Settings />} />
                <Route path="*" element={<OverviewPage />} />
              </Routes>
            </div>
          )}
        </main>
        <footer className="dashboard-footer">
          <span>
            <span className="status-dot" /> {overview?.clusterId || 'storix-local'} <i>/</i> Java
            storage engine
          </span>
          <span>
            Last sync {overview ? new Date(overview.serverTime).toLocaleTimeString() : '—'} <i>·</i>{' '}
            v1.0.0
          </span>
        </footer>
      </div>
    </div>
  );
}
function ActivityTiny() {
  return (
    <svg width="34" height="20" viewBox="0 0 34 20" fill="none" aria-hidden="true">
      <path d="M0 13h5l3-6 5 11 5-17 5 12h11" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
