// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Dashboard Process Launcher & Lifecycle Manager for CoMemor CLI.
 *
 * Responsibilities:
 * - Reuse an already-running CoMemor dashboard serving the same workspace (`memoryDir`)
 *   to avoid duplicate processes when multiple MCP clients connect to one repo.
 * - Resolve the bundled dashboard bridge entrypoint (`dashboard/bridge/dist/bundle.cjs`)
 *   so `npx comemor` works without extra installs or a second `npx` invocation.
 * - Spawn Node directly (`shell: false`, `windowsHide: true`) with piped stdio so
 *   zero dashboard logs ever pollute MCP stdout.
 * - Handle preferred port conflicts via reliable fallback ports bound strictly to 127.0.0.1.
 * - Ensure graceful cross-platform cleanup on Ctrl+C / SIGTERM / stdin EOF / process exit.
 * - Never crash the MCP server if dashboard startup fails.
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn, type ChildProcess } from 'node:child_process';
import { lock } from 'proper-lockfile';

export interface DashboardLaunchOptions {
  memoryDir: string;
  workspaceRoot: string;
  preferredPort?: number;
  verbose?: boolean;
  startupTimeoutMs?: number;
  /** Optional explicit entrypoint override (primarily for tests). */
  bridgeEntrypoint?: string;
  onLog?: (msg: string) => void;
}

export interface DashboardHandle {
  status: 'running' | 'failed';
  url?: string;
  port?: number;
  pid?: number;
  reused?: boolean;
  ownsProcess: boolean;
  reason?: string;
  stop: () => Promise<void>;
}

interface DashboardStateFile {
  url: string;
  port: number;
  pid: number;
  ownerPid: number;
  memoryDir: string;
  startedAt: string;
}

interface HealthResponse {
  service?: string;
  status?: string;
  memoryDir?: string;
  pid?: number;
  url?: string | null;
}

const STATE_FILENAME = 'dashboard.json';
const LOCK_TARGET_FILENAME = '.dashboard-launch.lockfile';
const DEFAULT_STARTUP_TIMEOUT_MS = 15000;
const PROBE_TIMEOUT_MS = 450;
const SHUTDOWN_WAIT_MS = 1500;
const noopStop = (): Promise<void> => Promise.resolve();

function pathsEqual(a: string, b: string): boolean {
  const ra = path.resolve(a);
  const rb = path.resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

/**
 * Resolves the bundled dashboard bridge entrypoint packaged with `comemor`.
 */
export function resolveBridgeEntrypoint(
  explicitEntry?: string,
  fromUrl: string = import.meta.url,
): string | null {
  if (explicitEntry) {
    return fs.existsSync(explicitEntry) ? path.resolve(explicitEntry) : null;
  }

  const here = path.dirname(fileURLToPath(fromUrl));
  const pkgRoots = [path.resolve(here, '../..'), path.resolve(here, '..'), process.cwd()];

  const relCandidates = ['dashboard/bridge/dist/bundle.cjs', 'dashboard/bridge/dist/index.js'];

  for (const root of pkgRoots) {
    for (const rel of relCandidates) {
      const candidate = path.join(root, rel);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Probes an HTTP endpoint on 127.0.0.1 to confirm whether it is a healthy CoMemor
 * dashboard serving the target `memoryDir`.
 */
export function probeDashboardHealth(
  baseUrl: string,
  expectedMemoryDir: string,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<HealthResponse | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: HealthResponse | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    try {
      const healthUrl = new URL('/api/health', baseUrl);
      if (healthUrl.hostname !== '127.0.0.1' && healthUrl.hostname !== 'localhost') {
        finish(null);
        return;
      }

      const req = http.get(
        healthUrl,
        {
          timeout: timeoutMs,
          agent: false,
          headers: { connection: 'close' },
        },
        (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            finish(null);
            return;
          }
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            body += chunk;
            if (body.length > 16384) {
              req.destroy();
              finish(null);
            }
          });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(body) as HealthResponse;
              if (
                parsed.service === 'comemor-dashboard' &&
                parsed.status === 'ok' &&
                typeof parsed.memoryDir === 'string' &&
                pathsEqual(parsed.memoryDir, expectedMemoryDir)
              ) {
                finish(parsed);
              } else {
                finish(null);
              }
            } catch {
              finish(null);
            }
          });
        },
      );

      req.on('timeout', () => {
        req.destroy();
        finish(null);
      });
      req.on('error', () => {
        finish(null);
      });
    } catch {
      finish(null);
    }
  });
}

function readStateFile(memoryDir: string): DashboardStateFile | null {
  const statePath = path.join(memoryDir, STATE_FILENAME);
  if (!fs.existsSync(statePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8')) as Partial<DashboardStateFile>;
    if (
      typeof raw.url === 'string' &&
      typeof raw.port === 'number' &&
      typeof raw.pid === 'number' &&
      typeof raw.memoryDir === 'string'
    ) {
      return raw as DashboardStateFile;
    }
  } catch {
    // Ignore corrupt state file
  }
  return null;
}

function writeStateFile(memoryDir: string, state: DashboardStateFile): void {
  const statePath = path.join(memoryDir, STATE_FILENAME);
  try {
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true });
    }
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  } catch {
    // Non-fatal metadata write
  }
}

function removeStateFileIfOwned(memoryDir: string, ownedPid: number): void {
  const statePath = path.join(memoryDir, STATE_FILENAME);
  try {
    if (!fs.existsSync(statePath)) return;
    const current = readStateFile(memoryDir);
    if (!current || current.pid === ownedPid) {
      fs.unlinkSync(statePath);
    }
  } catch {
    // Ignore unlink failure during shutdown
  }
}

function httpGetLoopback(
  targetUrl: string,
  timeoutMs: number,
  maxBytes = 65536,
): Promise<{ status: number; contentType: string; body: string } | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: { status: number; contentType: string; body: string } | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    try {
      const parsedUrl = new URL(targetUrl);
      if (parsedUrl.hostname !== '127.0.0.1' && parsedUrl.hostname !== 'localhost') {
        finish(null);
        return;
      }
      const req = http.get(
        parsedUrl,
        {
          timeout: timeoutMs,
          agent: false,
          headers: { connection: 'close' },
        },
        (res) => {
          const contentType = (res.headers['content-type'] ?? '').toLowerCase();
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            if (body.length < maxBytes) {
              body += chunk.slice(0, maxBytes - body.length);
            }
          });
          res.on('end', () => {
            finish({ status: res.statusCode ?? 0, contentType, body });
          });
        },
      );
      req.on('timeout', () => {
        req.destroy();
        finish(null);
      });
      req.on('error', () => {
        finish(null);
      });
    } catch {
      finish(null);
    }
  });
}

async function verifyDashboardFrontendReady(
  baseUrl: string,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<boolean> {
  const rootRes = await httpGetLoopback(baseUrl, timeoutMs, 32768);
  if (rootRes?.status !== 200 || !rootRes.contentType.includes('text/html')) {
    return false;
  }
  const scriptMatch = /<script[^>]+src=["']([^"']+)["']/i.exec(rootRes.body);
  if (!scriptMatch?.[1]) {
    return true;
  }
  try {
    const scriptUrl = new URL(scriptMatch[1], baseUrl).toString();
    const jsRes = await httpGetLoopback(scriptUrl, timeoutMs, 256);
    return (
      jsRes?.status === 200 &&
      (jsRes.contentType.includes('javascript') || jsRes.contentType.includes('ecmascript'))
    );
  } catch {
    return false;
  }
}

async function findReusableDashboard(
  memoryDir: string,
  preferredPort: number,
): Promise<{ url: string; pid?: number } | null> {
  const urlsToProbe: string[] = [];
  const state = readStateFile(memoryDir);
  if (state && pathsEqual(state.memoryDir, memoryDir)) {
    urlsToProbe.push(state.url);
  }
  const preferredUrl = `http://127.0.0.1:${String(preferredPort)}`;
  if (!urlsToProbe.includes(preferredUrl)) {
    urlsToProbe.push(preferredUrl);
  }

  for (const candidateUrl of urlsToProbe) {
    const health = await probeDashboardHealth(candidateUrl, memoryDir);
    if (health) {
      const resolvedUrl = health.url ?? candidateUrl;
      const assetsReady = await verifyDashboardFrontendReady(resolvedUrl);
      if (!assetsReady) {
        continue;
      }
      return {
        url: resolvedUrl,
        ...(typeof health.pid === 'number' ? { pid: health.pid } : {}),
      };
    }
  }
  return null;
}

async function withLaunchLock<T>(memoryDir: string, fn: () => Promise<T>): Promise<T> {
  const lockTarget = path.join(memoryDir, LOCK_TARGET_FILENAME);
  let release: (() => Promise<void>) | null = null;
  try {
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true });
    }
    if (!fs.existsSync(lockTarget)) {
      fs.writeFileSync(lockTarget, '', 'utf8');
    }
    release = await lock(lockTarget, {
      retries: { retries: 10, minTimeout: 40, factor: 1.4 },
      stale: 5000,
      realpath: false,
    });
  } catch {
    // Proceed even if directory is read-only or locking unavailable
    release = null;
  }

  try {
    return await fn();
  } finally {
    if (release) {
      try {
        await release();
      } catch {
        // Ignore release errors
      }
    }
  }
}

function waitForChildReady(
  child: ChildProcess,
  timeoutMs: number,
  verbose: boolean,
  onLog?: (msg: string) => void,
): Promise<{ url: string; port: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stderrTail = '';

    const cleanup = () => {
      clearTimeout(timer);
      child.off('message', onMessage);
      child.off('error', onError);
      child.off('exit', onExit);
      child.stdout?.off('data', onStdoutData);
      child.stderr?.off('data', onStderrData);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = (url: string, port: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ url, port });
    };

    const timer = setTimeout(() => {
      fail(new Error(`Dashboard startup timed out after ${String(timeoutMs)}ms`));
    }, timeoutMs);

    const onMessage = (msg: unknown) => {
      if (!msg || typeof msg !== 'object') return;
      const typed = msg as { type?: string; url?: string; port?: number; message?: string };
      if (
        typed.type === 'ready' &&
        typeof typed.url === 'string' &&
        typeof typed.port === 'number'
      ) {
        succeed(typed.url, typed.port);
      } else if (typed.type === 'error') {
        fail(new Error(typed.message ?? 'Dashboard bridge reported startup error'));
      }
    };

    const onStdoutData = (chunk: Buffer | string) => {
      const text = String(chunk);
      if (verbose && onLog) {
        for (const line of text.split(/\r?\n/)) {
          if (line.trim()) onLog(`[dashboard] ${line}`);
        }
      }
      const match = /Running at (http:\/\/127\.0\.0\.1:(\d+))/i.exec(text);
      if (match?.[1] && match[2]) {
        const port = parseInt(match[2], 10);
        if (Number.isInteger(port)) {
          succeed(match[1], port);
        }
      }
    };

    const onStderrData = (chunk: Buffer | string) => {
      const text = String(chunk);
      stderrTail = (stderrTail + text).slice(-1024);
      if (verbose && onLog) {
        for (const line of text.split(/\r?\n/)) {
          if (line.trim()) onLog(`[dashboard:err] ${line}`);
        }
      }
    };

    const onError = (err: Error) => {
      fail(new Error(`Failed to spawn dashboard process: ${err.message}`));
    };

    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      const lastStderrLine = stderrTail.trim().split(/\r?\n/).slice(-1)[0];
      const reason =
        lastStderrLine && lastStderrLine.length > 0
          ? lastStderrLine
          : `exited with code ${String(code ?? signal ?? 'unknown')}`;
      fail(new Error(`Dashboard exited before becoming ready (${reason})`));
    };

    child.on('message', onMessage);
    child.on('error', onError);
    child.on('exit', onExit);
    child.stdout?.on('data', onStdoutData);
    child.stderr?.on('data', onStderrData);
  });
}

async function stopChildProcess(
  child: ChildProcess,
  memoryDir: string,
  syncExitListener: () => void,
): Promise<void> {
  process.off('exit', syncExitListener);

  if (child.pid) {
    removeStateFileIfOwned(memoryDir, child.pid);
  }

  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(forceTimer);
      child.off('exit', onExit);
      resolve();
    };
    const onExit = () => {
      finish();
    };
    child.once('exit', onExit);

    // 1. Ask gracefully over IPC so Fastify closes sockets cleanly (critical on Windows)
    try {
      if (child.connected) {
        child.send({ type: 'shutdown' });
      }
    } catch {
      // Ignore IPC send errors during teardown
    }

    // 2. Also send SIGTERM on POSIX (on Windows Node calls TerminateProcess on kill,
    //    so give IPC a tiny 120ms head start on win32 before forceful termination)
    if (process.platform !== 'win32') {
      try {
        child.kill('SIGTERM');
      } catch {
        finish();
        return;
      }
    }

    const forceTimer = setTimeout(() => {
      try {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill('SIGKILL');
        }
      } catch {
        // Ignore if already exited
      }
      finish();
    }, SHUTDOWN_WAIT_MS);

    if (process.platform === 'win32') {
      setTimeout(() => {
        try {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill();
          }
        } catch {
          // Ignore if already exited
        }
      }, 200).unref();
    }
  });
}

/**
 * Starts the CoMemor local dashboard bridge as an isolated background child process
 * or reuses an already-running CoMemor dashboard serving the same workspace.
 * Never rejects — failures return `{ status: 'failed', reason, ... }` so the MCP server stays up.
 */
export async function launchDashboard(options: DashboardLaunchOptions): Promise<DashboardHandle> {
  const preferredPort = options.preferredPort ?? 4321;
  const verbose = options.verbose ?? false;
  const timeoutMs = options.startupTimeoutMs ?? DEFAULT_STARTUP_TIMEOUT_MS;

  return withLaunchLock(options.memoryDir, async (): Promise<DashboardHandle> => {
    // 1. Reuse existing healthy CoMemor dashboard for this workspace if present
    const existing = await findReusableDashboard(options.memoryDir, preferredPort);
    if (existing) {
      return {
        status: 'running',
        url: existing.url,
        ...(existing.pid !== undefined ? { pid: existing.pid } : {}),
        reused: true,
        ownsProcess: false,
        stop: async () => {
          // Intentionally no-op: this CLI instance did not start the shared dashboard
        },
      };
    }

    // 2. Locate bundled bridge entrypoint
    const entry = resolveBridgeEntrypoint(options.bridgeEntrypoint);
    if (!entry) {
      return {
        status: 'failed',
        ownsProcess: false,
        reason: 'dashboard bundle not built (run npm run build:all)',
        stop: noopStop,
      };
    }

    // 3. Spawn isolated bridge process directly (never shell: true)
    let child: ChildProcess;
    try {
      child = spawn(
        process.execPath,
        [entry, '--dir', options.memoryDir, '--port', String(preferredPort), '--auto-port'],
        {
          cwd: options.workspaceRoot,
          env: {
            ...process.env,
            AGENT_MEMORY_DIR: options.memoryDir,
            BRIDGE_PORT: String(preferredPort),
            COMEMOR_MANAGED_BY_CLI: '1',
            COMEMOR_VERBOSE: verbose ? '1' : '0',
          },
          stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
          shell: false,
          windowsHide: true,
        },
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: 'failed',
        ownsProcess: false,
        reason: msg,
        stop: noopStop,
      };
    }

    const syncExitCleanup = () => {
      if (child.pid) {
        removeStateFileIfOwned(options.memoryDir, child.pid);
      }
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }
    };
    process.on('exit', syncExitCleanup);

    try {
      const ready = await waitForChildReady(child, timeoutMs, verbose, options.onLog);

      // Confirm actual HTTP reachability on 127.0.0.1 before displaying URL
      const verified = await probeDashboardHealth(ready.url, options.memoryDir, 1500);
      if (!verified) {
        await stopChildProcess(child, options.memoryDir, syncExitCleanup);
        return {
          status: 'failed',
          ownsProcess: false,
          reason: `dashboard failed health verification at ${ready.url}`,
          stop: noopStop,
        };
      }

      if (child.pid) {
        writeStateFile(options.memoryDir, {
          url: ready.url,
          port: ready.port,
          pid: child.pid,
          ownerPid: process.pid,
          memoryDir: options.memoryDir,
          startedAt: new Date().toISOString(),
        });
      }

      // Forward ongoing verbose child logs safely to stderr callback if enabled
      if (verbose && options.onLog) {
        child.stdout?.on('data', (chunk: Buffer | string) => {
          for (const line of String(chunk).split(/\r?\n/)) {
            if (line.trim()) options.onLog?.(`[dashboard] ${line}`);
          }
        });
        child.stderr?.on('data', (chunk: Buffer | string) => {
          for (const line of String(chunk).split(/\r?\n/)) {
            if (line.trim()) options.onLog?.(`[dashboard:err] ${line}`);
          }
        });
      } else {
        // Drain streams after readiness so child pipes never hit backpressure stalls
        child.stdout?.resume();
        child.stderr?.resume();
      }

      let stopped = false;
      return {
        status: 'running',
        url: ready.url,
        port: ready.port,
        ...(child.pid !== undefined ? { pid: child.pid } : {}),
        reused: false,
        ownsProcess: true,
        stop: async () => {
          if (stopped) return;
          stopped = true;
          await stopChildProcess(child, options.memoryDir, syncExitCleanup);
        },
      };
    } catch (err: unknown) {
      await stopChildProcess(child, options.memoryDir, syncExitCleanup);
      const reason = err instanceof Error ? err.message : String(err);
      return {
        status: 'failed',
        ownsProcess: false,
        reason,
        stop: noopStop,
      };
    }
  });
}
