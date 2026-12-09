// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ChevronRight,
  ClipboardCheck,
  Database,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type {
  BridgeHealth,
  ExplainabilityData,
  FullMemoryRecord,
  LogEvent,
  MemoryRecordSummary,
  MemoryStats,
  PendingApproval,
  SecurityAuditData,
} from './types.js';
import { normalizeBenchmark, type BenchmarkResult } from './lib/benchmark.js';
import { formatClock, workspaceNameFromMemoryDir } from './lib/format.js';
import { ErrorState } from './components/shared/ErrorState.js';

import { OverviewScreen } from './components/OverviewScreen.js';
import { LiveFeedScreen } from './components/LiveFeedScreen.js';
import { RecordBrowserScreen } from './components/RecordBrowserScreen.js';
import { ExplainabilityScreen } from './components/ExplainabilityScreen.js';
import { ApprovalQueueScreen } from './components/ApprovalQueueScreen.js';
import { SecurityAuditScreen } from './components/SecurityAuditScreen.js';
import { BenchmarkScreen } from './components/BenchmarkScreen.js';

/** Shown in the sidebar footer. Keep in step with dashboard/frontend/package.json. */
const CONSOLE_VERSION = '1.1.5';
const THEME_KEY = 'agent-memory-theme';
const SIDEBAR_KEY = 'agent-memory-sidebar-open';
const MAX_EVENTS = 200;

/* ── Navigation model ────────────────────────────────────────────────── */
type ScreenKey =
  'overview' | 'feed' | 'records' | 'explain' | 'approvals' | 'security' | 'benchmarks';
type Theme = 'dark' | 'light';

interface ScreenDef {
  key: ScreenKey;
  label: string;
  group: 'Monitor' | 'Investigate' | 'Govern';
  icon: ReactNode;
}

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const SCREENS: ScreenDef[] = [
  { key: 'overview', label: 'Overview', group: 'Monitor', icon: <LayoutDashboard {...ICON} /> },
  { key: 'feed', label: 'Live activity', group: 'Monitor', icon: <Activity {...ICON} /> },
  { key: 'records', label: 'Memory records', group: 'Investigate', icon: <Database {...ICON} /> },
  {
    key: 'explain',
    label: 'Retrieval diagnostics',
    group: 'Investigate',
    icon: <Search {...ICON} />,
  },
  {
    key: 'approvals',
    label: 'Proposal audit',
    group: 'Govern',
    icon: <ClipboardCheck {...ICON} />,
  },
  { key: 'security', label: 'Security', group: 'Govern', icon: <ShieldCheck {...ICON} /> },
  { key: 'benchmarks', label: 'Evaluation', group: 'Govern', icon: <BarChart3 {...ICON} /> },
];

const GROUPS: ScreenDef['group'][] = ['Monitor', 'Investigate', 'Govern'];

function readStoredTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

function readStoredSidebar(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved !== null) return saved === 'true';
  } catch {
    /* storage unavailable */
  }
  return true;
}

export default function App(): ReactNode {
  return (
    <BrowserRouter>
      <DashboardShell />
    </BrowserRouter>
  );
}

function DashboardShell(): ReactNode {
  const navigate = useNavigate();
  const location = useLocation();

  const [theme, setTheme] = useState<Theme>(readStoredTheme);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(readStoredSidebar);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [stats, setStats] = useState<MemoryStats | null>(null);
  const [records, setRecords] = useState<MemoryRecordSummary[]>([]);
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [health, setHealth] = useState<BridgeHealth | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const activeKey = (location.pathname.replace(/^\//, '').split('/')[0] || 'overview') as ScreenKey;
  const activeScreen = SCREENS.find((s) => s.key === activeKey) ?? SCREENS[0]!;

  /* ── Preferences ── */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage unavailable */
    }
  }, [theme]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, String(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  // Ctrl/Cmd+B toggles the sidebar. Escape closes the mobile navigation.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.title = `${activeScreen.label} — Memory Console`;
  }, [activeScreen.label]);

  /* ── Bridge fetchers (paths, methods and fallbacks are unchanged) ── */
  const fetchStats = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/stats');
      if (res.ok) {
        setStats((await res.json()) as MemoryStats);
        setLastSync(new Date());
        return true;
      }
    } catch (e) {
      console.warn('Failed to fetch stats from bridge:', e);
    }
    return false;
  }, []);

  const fetchRecords = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/records?limit=100');
      if (res.ok) {
        setRecords((await res.json()) as MemoryRecordSummary[]);
        setLastSync(new Date());
        return true;
      }
    } catch (e) {
      console.warn('Failed to fetch records from bridge:', e);
    }
    return false;
  }, []);

  const fetchApprovals = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch('/api/approvals');
      if (res.ok) {
        setApprovals((await res.json()) as PendingApproval[]);
        return;
      }
      const fallback = await fetch('/api/pending-approvals');
      if (fallback.ok) setApprovals((await fallback.json()) as PendingApproval[]);
    } catch (e) {
      console.warn('Failed to fetch approvals from bridge:', e);
    }
  }, []);

  const fetchHealth = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        setHealth((await res.json()) as BridgeHealth);
        return true;
      }
    } catch (e) {
      console.warn('Failed to fetch bridge health:', e);
    }
    setHealth(null);
    return false;
  }, []);

  const loadAll = useCallback(async (): Promise<boolean> => {
    const [statsOk, recordsOk, , healthOk] = await Promise.all([
      fetchStats(),
      fetchRecords(),
      fetchApprovals(),
      fetchHealth(),
    ]);
    return statsOk || recordsOk || healthOk;
  }, [fetchStats, fetchRecords, fetchApprovals, fetchHealth]);

  /* Initial load */
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setFetchError(null);
    void loadAll()
      .then((ok) => {
        if (!cancelled && !ok) setFetchError('Could not reach the local bridge server.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  /* Live event stream. Duplicates (replayed history after a reconnect) are dropped. */
  const seenEvents = useRef<Set<string>>(new Set());
  useEffect(() => {
    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void fetchStats();
        void fetchRecords();
        void fetchApprovals();
      }, 400);
    };

    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource('/api/events');
      eventSource.onopen = () => {
        setIsStreaming(true);
        setFetchError(null);
      };
      eventSource.onmessage = (e: MessageEvent<string>) => {
        if (seenEvents.current.has(e.data)) return;
        try {
          const parsed = JSON.parse(e.data) as LogEvent;
          seenEvents.current.add(e.data);
          if (seenEvents.current.size > MAX_EVENTS * 4) {
            const [oldest] = seenEvents.current;
            if (oldest !== undefined) seenEvents.current.delete(oldest);
          }
          setEvents((prev) => [...prev, parsed].slice(-MAX_EVENTS));
          if (parsed.event?.includes('record') || parsed.event?.includes('verify')) {
            scheduleRefresh();
          }
        } catch {
          // ignore non-JSON ping or keepalive messages
        }
      };
      eventSource.onerror = () => setIsStreaming(false);
    } catch {
      setIsStreaming(false);
    }

    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      eventSource?.close();
    };
  }, [fetchStats, fetchRecords, fetchApprovals]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const ok = await loadAll();
      setFetchError(ok ? null : 'Could not reach the local bridge server.');
    } finally {
      setIsRefreshing(false);
    }
  }, [loadAll]);

  /* ── Screen-level handlers ── */
  const handleFetchRecordDetail = useCallback(
    async (id: string): Promise<FullMemoryRecord | null> => {
      try {
        const res = await fetch(`/api/records/${id}`);
        if (res.ok) return (await res.json()) as FullMemoryRecord;
      } catch (e) {
        console.warn('Failed to fetch record detail:', e);
      }
      return null;
    },
    [],
  );

  const handleDecision = useCallback(
    async (id: string, decision: 'approve' | 'deny', notes?: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/approvals/${id}/decision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decision, operatorNotes: notes }),
        });
        if (res.ok) {
          await fetchApprovals();
          await fetchStats();
          return true;
        }
      } catch (e) {
        console.warn('Failed to submit decision:', e);
      }
      return false;
    },
    [fetchApprovals, fetchStats],
  );

  const handleFetchExplainability = useCallback(
    async (query?: string): Promise<ExplainabilityData | null> => {
      try {
        const url = query
          ? `/api/explainability?query=${encodeURIComponent(query)}`
          : '/api/explainability';
        const res = await fetch(url);
        if (res.ok) return (await res.json()) as ExplainabilityData;
      } catch (e) {
        console.warn('Failed to fetch explainability data:', e);
      }
      return null;
    },
    [],
  );

  const handleFetchAudit = useCallback(async (): Promise<SecurityAuditData | null> => {
    try {
      const res = await fetch('/api/security-audit');
      if (res.ok) return (await res.json()) as SecurityAuditData;
    } catch (e) {
      console.warn('Failed to fetch audit data:', e);
    }
    return null;
  }, []);

  /**
   * Looks for benchmark evidence in both bridge endpoints, newest format first:
   *  1. GET /api/benchmarks/latest  (benchmarks-latest.json)
   *  2. GET /api/benchmark          (benchmark-results.json, written by `npm run benchmark:run`)
   */
  const handleFetchBenchmarks = useCallback(async (): Promise<BenchmarkResult> => {
    let reachable = false;
    let malformed = false;
    for (const url of ['/api/benchmarks/latest', '/api/benchmark']) {
      try {
        const res = await fetch(url);
        reachable = true;
        if (res.ok) {
          const view = normalizeBenchmark(await res.json());
          if (view) return { view, reason: null };
          malformed = true;
        } else if (res.status === 500) {
          malformed = true;
        }
      } catch (e) {
        console.warn(`Failed to fetch ${url}:`, e);
      }
    }
    if (!reachable) return { view: null, reason: 'unreachable' };
    return { view: null, reason: malformed ? 'malformed' : 'not-generated' };
  }, []);

  const goTo = useCallback((screen: string) => navigate(`/${screen}`), [navigate]);
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const countFor = (key: ScreenKey): { value: number; tone: string } | null => {
    if (key === 'approvals' && approvals.length > 0)
      return { value: approvals.length, tone: 'is-warning' };
    if (key === 'security' && (stats?.quarantinedCount ?? 0) > 0) {
      return { value: stats?.quarantinedCount ?? 0, tone: 'is-danger' };
    }
    return null;
  };

  const workspaceName = workspaceNameFromMemoryDir(health?.memoryDir);
  const bridgeOnline = health !== null;
  const connection =
    !bridgeOnline && !isLoading
      ? { tone: 'is-bad', label: 'Bridge unreachable', detail: 'The local bridge did not respond.' }
      : isStreaming
        ? {
            tone: 'is-ok',
            label: 'Connected',
            detail: 'Bridge online, live event stream connected.',
          }
        : {
            tone: 'is-warn',
            label: 'Reconnecting',
            detail: 'Bridge online, live event stream reconnecting.',
          };

  const appClass = ['app', sidebarOpen ? '' : 'is-collapsed', mobileNavOpen ? 'nav-open' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={appClass}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <aside className="sidebar" aria-label="Primary">
        <div className="sidebar-head">
          <img className="brand-mark" src="/comemor-logo.png" alt="" width={28} height={28} />
          <div className="brand-text">
            <span className="brand-name">CoMemor</span>
            <span className="brand-sub">Memory Console</span>
          </div>
        </div>

        <div className="workspace-block" title={health?.memoryDir ?? undefined}>
          <div className="workspace-label">Workspace</div>
          <div className="workspace-name">
            {workspaceName ?? (isLoading ? 'Detecting…' : 'Not detected')}
          </div>
        </div>

        <nav className="nav" aria-label="Dashboard sections">
          {GROUPS.map((group) => (
            <div key={group} className="nav-group">
              <div className="nav-group-label">{group}</div>
              {SCREENS.filter((s) => s.group === group).map((item) => {
                const count = countFor(item.key);
                return (
                  <NavLink
                    key={item.key}
                    id={`nav-${item.key}`}
                    to={`/${item.key}`}
                    title={item.label}
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    <span className="nav-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="nav-label">{item.label}</span>
                    {count && (
                      <span className={`nav-count ${count.tone}`}>
                        {count.value}
                        <span className="sr-only"> pending</span>
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <span className="sidebar-version mono">v{CONSOLE_VERSION}</span>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm desktop-only"
            onClick={toggleSidebar}
            title={sidebarOpen ? 'Collapse sidebar (Ctrl+B)' : 'Expand sidebar (Ctrl+B)'}
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {sidebarOpen ? (
              <PanelLeftClose size={16} strokeWidth={1.75} />
            ) : (
              <PanelLeftOpen size={16} strokeWidth={1.75} />
            )}
          </button>
        </div>
      </aside>

      <div className="nav-overlay" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-icon mobile-only"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Open navigation"
              aria-expanded={mobileNavOpen}
            >
              <Menu size={18} strokeWidth={1.75} />
            </button>
            <nav className="crumbs" aria-label="Breadcrumb">
              <span className="crumb-dim">{activeScreen.group}</span>
              <span className="crumb-sep" aria-hidden="true">
                <ChevronRight size={14} />
              </span>
              <span className="crumb-current" aria-current="page">
                {activeScreen.label}
              </span>
            </nav>
          </div>

          <div className="topbar-right">
            <span className="conn" title={connection.detail} role="status">
              <span className={`status-dot ${connection.tone}`} aria-hidden="true" />
              {connection.label}
              {health?.url && (
                <span className="mono conn-text-long muted">
                  {health.url.replace('http://', '')}
                </span>
              )}
            </span>
            {lastSync && (
              <span className="sync-time" title="Last successful data sync from the bridge">
                Synced {formatClock(lastSync)}
              </span>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              title="Reload stats, records, approvals and bridge health"
              aria-label="Refresh data"
            >
              <RefreshCw
                size={14}
                strokeWidth={1.75}
                className={isRefreshing ? 'spin' : undefined}
              />
              <span className="desktop-only">Refresh</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? (
                <Sun size={16} strokeWidth={1.75} />
              ) : (
                <Moon size={16} strokeWidth={1.75} />
              )}
            </button>
          </div>
        </header>

        <main id="main" className="content" tabIndex={-1}>
          {fetchError && (
            <ErrorState
              title="Connection problem"
              description={`${fetchError} Start the dashboard with the CoMemor CLI, then retry.`}
              onRetry={() => void handleRefresh()}
              retrying={isRefreshing}
            />
          )}

          <Routes>
            <Route path="/" element={<Navigate to="/overview" replace />} />
            <Route
              path="/overview"
              element={
                <OverviewScreen
                  stats={stats}
                  records={records}
                  events={events}
                  pendingApprovals={approvals.length}
                  health={health}
                  isStreaming={isStreaming}
                  isLoading={isLoading}
                  onNavigate={goTo}
                />
              }
            />
            <Route
              path="/feed"
              element={
                <LiveFeedScreen
                  events={events}
                  isStreaming={isStreaming}
                  onClear={() => setEvents([])}
                />
              }
            />
            <Route
              path="/records"
              element={
                <RecordBrowserScreen
                  records={records}
                  totalCount={stats?.totalRecords}
                  isLoading={isLoading}
                  onFetchDetail={handleFetchRecordDetail}
                />
              }
            />
            <Route
              path="/explain"
              element={
                <ExplainabilityScreen
                  onFetchExplainability={handleFetchExplainability}
                  onFetchRecordDetail={handleFetchRecordDetail}
                />
              }
            />
            <Route
              path="/approvals"
              element={
                <ApprovalQueueScreen
                  approvals={approvals}
                  isLoading={isLoading}
                  onDecision={handleDecision}
                  onRefresh={fetchApprovals}
                />
              }
            />
            <Route
              path="/security"
              element={
                <SecurityAuditScreen
                  onFetchAudit={handleFetchAudit}
                  onFetchRecordDetail={handleFetchRecordDetail}
                />
              }
            />
            <Route
              path="/benchmarks"
              element={<BenchmarkScreen onFetchBenchmarks={handleFetchBenchmarks} />}
            />
            <Route path="*" element={<Navigate to="/overview" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
