// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * End-to-End Validation Suite for CoMemor CLI Startup, Dashboard Launcher,
 * MCP Stdio Protocol Purity, Port Conflicts, Workspace Deduplication, and Shutdown.
 *
 * Covers Section 6 validation items:
 * 1. `npx comemor` / `dist/server.js` starts both services
 * 2. Display contains dashboard URL only after reachable
 * 3. Dashboard HTTP URL & /api/health & frontend HTML are reachable
 * 4. Dashboard port conflicts fall back cleanly without crashing
 * 5. Dashboard startup failure does NOT break MCP functionality
 * 6. `--no-dashboard` disables dashboard launch
 * 7. Ctrl+C / SIGINT / SIGTERM shuts down both services cleanly
 * 8. MCP stdout contains ONLY valid JSON-RPC protocol frames (no SQLite warning or logs)
 * 9. Non-TTY execution suppresses decorative banner and runs MCP cleanly
 * 10. Workspace deduplication avoids starting duplicate dashboards
 * 11. `npm pack --dry-run` includes all required server & dashboard artifacts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { launchDashboard } from '../../src/cli/dashboardLauncher.js';

const ROOT = path.resolve('.');
const SERVER_ENTRY = path.join(ROOT, 'dist', 'server.js');

/** Allocates an ephemeral free TCP port on 127.0.0.1 for isolated test runs. */
function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

function httpGet(
  url: string,
  headers?: Record<string, string>,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get(
      url,
      {
        timeout: 2500,
        agent: false,
        headers: { connection: 'close', ...headers },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          body += c;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body });
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('HTTP timeout'));
    });
  });
}

function waitFor<T>(
  predicate: () => T | null | undefined,
  timeoutMs = 20000,
  intervalMs = 50,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const tick = () => {
      try {
        const val = predicate();
        if (val !== null && val !== undefined) {
          resolve(val);
          return;
        }
      } catch {
        // continue polling until timeout
      }
      if (Date.now() >= deadline) {
        reject(new Error(`Timed out after ${String(timeoutMs)}ms waiting for condition`));
        return;
      }
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

function waitForExit(
  child: ChildProcessWithoutNullStreams,
  timeoutMs = 6000,
): Promise<number | null> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve(child.exitCode);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(`Child pid ${String(child.pid)} did not exit within ${String(timeoutMs)}ms`),
      );
    }, timeoutMs);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function spawnCoMemorCli(args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, [SERVER_ENTRY, ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
  });

  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });

  return {
    child,
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

function extractUrlFromStderr(stderr: string): string | null {
  const match = /(http:\/\/127\.0\.0\.1:\d+)/.exec(stderr);
  return match?.[1] ?? null;
}

async function waitForDashboardUrl(getStderr: () => string, timeoutMs = 20000): Promise<string> {
  const result = await waitFor(() => {
    const errText = getStderr();
    if (/dashboard:\s*unavailable/i.test(errText)) {
      return `ERROR:${errText.trim()}`;
    }
    return extractUrlFromStderr(errText);
  }, timeoutMs);
  if (result.startsWith('ERROR:')) {
    throw new Error(`Dashboard failed to start:\n${result.slice(6)}`);
  }
  return result;
}

describe('CoMemor CLI & Dashboard Integration (E2E)', () => {
  let tmpDir: string;
  let memoryDir: string;
  const activeChildren: ChildProcessWithoutNullStreams[] = [];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comemor-cli-e2e-'));
    memoryDir = path.join(tmpDir, '.agent-memory');
    fs.mkdirSync(memoryDir, { recursive: true });
  });

  afterEach(async () => {
    for (const child of activeChildren) {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.stdin.end();
        } catch {
          /* ignore */
        }
        try {
          child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
        await waitForExit(child, 3000).catch(() => {
          try {
            child.kill('SIGKILL');
          } catch {
            /* ignore */
          }
        });
      }
    }
    activeChildren.length = 0;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it('starts MCP + dashboard, completes initialize handshake, serves UI, and preserves pure stdio', async () => {
    const port = await getFreePort();
    const proc = spawnCoMemorCli(['--port', String(port)], {
      AGENT_MEMORY_DIR: memoryDir,
      AGENT_MEMORY_REPO: 'e2e-repo',
    });
    activeChildren.push(proc.child);

    // 1. Send real MCP initialize JSON-RPC request immediately
    const initRequest = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'e2e-harness', version: '1.0.0' },
      },
    };
    proc.child.stdin.write(JSON.stringify(initRequest) + '\n');

    // 2. Wait for JSON-RPC response on stdout
    const initLine = await waitFor(() => {
      const lines = proc
        .getStdout()
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0);
      return lines[0];
    });

    const parsedInit = JSON.parse(initLine) as {
      jsonrpc: string;
      id: number;
      result?: { serverInfo?: { name: string } };
    };
    expect(parsedInit.jsonrpc).toBe('2.0');
    expect(parsedInit.id).toBe(1);
    expect(parsedInit.result?.serverInfo?.name).toBe('CoMemor');

    // 3. Call tools/list and list_memory_stats over stdio
    proc.child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n',
    );
    const toolsLine = await waitFor(() => {
      const lines = proc
        .getStdout()
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0);
      return lines[1];
    });
    const parsedTools = JSON.parse(toolsLine) as {
      id: number;
      result?: { tools?: { name: string }[] };
    };
    expect(parsedTools.id).toBe(2);
    expect(parsedTools.result?.tools?.some((t) => t.name === 'find_fix')).toBe(true);

    // 4. Wait for dashboard URL on stderr and verify it is reachable over HTTP on 127.0.0.1
    const dashUrl = await waitForDashboardUrl(proc.getStderr, 20000);
    expect(dashUrl).toBe(`http://127.0.0.1:${String(port)}`);

    const health = await httpGet(`${dashUrl}/api/health`);
    expect(health.status).toBe(200);
    const healthJson = JSON.parse(health.body) as {
      service: string;
      status: string;
      memoryDir: string;
    };
    expect(healthJson.service).toBe('comemor-dashboard');
    expect(healthJson.status).toBe('ok');

    const uiHtml = await httpGet(`${dashUrl}/`);
    expect(uiHtml.status).toBe(200);
    expect(uiHtml.headers['cache-control']).toBe('no-store');
    expect(uiHtml.body.toLowerCase()).toContain('<!doctype html>');

    const scriptMatch = /<script[^>]+src="([^"]+\.js)"/i.exec(uiHtml.body);
    expect(scriptMatch?.[1]).toBeDefined();
    const jsRes = await httpGet(new URL(scriptMatch![1]!, dashUrl).href);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers['content-type']).toContain('javascript');

    const cssMatch = /<link[^>]+href="([^"]+\.css)"/i.exec(uiHtml.body);
    expect(cssMatch?.[1]).toBeDefined();
    const cssRes = await httpGet(new URL(cssMatch![1]!, dashUrl).href);
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers['content-type']).toContain('text/css');

    const spaRoute = await httpGet(`${dashUrl}/overview`);
    expect(spaRoute.status).toBe(200);
    expect(spaRoute.headers['cache-control']).toBe('no-store');
    expect(spaRoute.body.toLowerCase()).toContain('<!doctype html>');

    const missingAsset = await httpGet(`${dashUrl}/assets/nonexistent-hash.js`);
    expect(missingAsset.status).toBe(404);

    const approvalsJson = await httpGet(`${dashUrl}/approvals`, { accept: 'application/json' });
    expect(approvalsJson.status).toBe(200);
    expect(JSON.parse(approvalsJson.body)).toEqual([]);

    // 5. Verify non-TTY stderr has NO raw JSON debug logs and NO SQLite ExperimentalWarning
    const stderrText = proc.getStderr();
    expect(stderrText).not.toContain('ExperimentalWarning: SQLite');
    expect(stderrText).not.toContain('"event":"service_initialized"');
    expect(stderrText).toContain('CoMemor');
    expect(stderrText).toContain(dashUrl);

    // 6. Verify stdout contains ONLY valid JSON-RPC lines
    const allStdoutLines = proc
      .getStdout()
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    for (const line of allStdoutLines) {
      const msg = JSON.parse(line) as { jsonrpc?: string };
      expect(msg.jsonrpc).toBe('2.0');
    }

    // 7. Terminate parent cleanly (SIGTERM on POSIX; stdin EOF on Windows since ChildProcess.kill calls TerminateProcess)
    //    and verify BOTH MCP server & dashboard shut down cleanly
    if (process.platform === 'win32') {
      proc.child.stdin.end();
    } else {
      proc.child.kill('SIGTERM');
    }
    await waitForExit(proc.child, 6000);

    // Wait for owned dashboard socket & state file cleanup
    await waitFor(
      () => (!fs.existsSync(path.join(memoryDir, 'dashboard.json')) ? true : null),
      4000,
    );
    await expect(httpGet(`${dashUrl}/api/health`)).rejects.toThrow();
    expect(fs.existsSync(path.join(memoryDir, 'dashboard.json'))).toBe(false);
  }, 30000);

  it('handles preferred port conflicts by binding fallback port on 127.0.0.1', async () => {
    const occupiedPort = await getFreePort();
    const blockerSockets = new Set<net.Socket>();
    const blocker = net.createServer((socket) => {
      blockerSockets.add(socket);
      socket.on('close', () => {
        blockerSockets.delete(socket);
      });
      socket.on('error', () => {
        blockerSockets.delete(socket);
      });
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
    await new Promise<void>((resolve) => {
      blocker.listen(occupiedPort, '127.0.0.1', () => {
        resolve();
      });
    });

    try {
      const proc = spawnCoMemorCli(['--port', String(occupiedPort)], {
        AGENT_MEMORY_DIR: memoryDir,
        AGENT_MEMORY_REPO: 'port-conflict-repo',
      });
      activeChildren.push(proc.child);

      const dashUrl = await waitForDashboardUrl(proc.getStderr, 20000);
      expect(dashUrl).not.toBe(`http://127.0.0.1:${String(occupiedPort)}`);
      expect(dashUrl.startsWith('http://127.0.0.1:')).toBe(true);

      const health = await httpGet(`${dashUrl}/api/health`);
      expect(health.status).toBe(200);
      const parsed = JSON.parse(health.body) as { service: string };
      expect(parsed.service).toBe('comemor-dashboard');
    } finally {
      for (const s of blockerSockets) {
        s.destroy();
      }
      await new Promise<void>((resolve) => {
        blocker.close(() => {
          resolve();
        });
      });
    }
  }, 30000);

  it('reuses existing dashboard for the same workspace without spawning duplicates', async () => {
    const port = await getFreePort();
    const proc1 = spawnCoMemorCli(['--port', String(port)], {
      AGENT_MEMORY_DIR: memoryDir,
      AGENT_MEMORY_REPO: 'shared-ws',
    });
    activeChildren.push(proc1.child);

    const url1 = await waitForDashboardUrl(proc1.getStderr, 20000);
    const health1 = JSON.parse((await httpGet(`${url1}/api/health`)).body) as { pid: number };

    // Second client targeting the exact same workspace
    const proc2 = spawnCoMemorCli(['--port', String(port)], {
      AGENT_MEMORY_DIR: memoryDir,
      AGENT_MEMORY_REPO: 'shared-ws',
    });
    activeChildren.push(proc2.child);

    const url2 = await waitForDashboardUrl(proc2.getStderr, 20000);
    expect(url2).toBe(url1);
    expect(proc2.getStderr()).toContain('(shared)');

    const health2 = JSON.parse((await httpGet(`${url2}/api/health`)).body) as { pid: number };
    expect(health2.pid).toBe(health1.pid);

    // Closing second (non-owner) client must NOT kill the shared dashboard
    proc2.child.stdin.end();
    await waitForExit(proc2.child, 6000);
    const stillAlive = await httpGet(`${url1}/api/health`);
    expect(stillAlive.status).toBe(200);
  }, 30000);

  it('supports --no-dashboard while keeping MCP stdio fully operational', async () => {
    const port = await getFreePort();
    const proc = spawnCoMemorCli(['--no-dashboard', '--port', String(port)], {
      AGENT_MEMORY_DIR: memoryDir,
      AGENT_MEMORY_REPO: 'no-dash-repo',
    });
    activeChildren.push(proc.child);

    proc.child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 10,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'no-dash-client', version: '1.0.0' },
        },
      }) + '\n',
    );

    const line = await waitFor(() => {
      const lines = proc
        .getStdout()
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0);
      return lines[0];
    });
    expect(JSON.parse(line)).toMatchObject({ jsonrpc: '2.0', id: 10 });

    await waitFor(() => (proc.getStderr().includes('dashboard: disabled') ? true : undefined));
    expect(fs.existsSync(path.join(memoryDir, 'dashboard.json'))).toBe(false);
    await expect(httpGet(`http://127.0.0.1:${String(port)}/api/health`)).rejects.toThrow();
  }, 15000);

  it('isolates dashboard launch failures without throwing or breaking MCP', async () => {
    const handle = await launchDashboard({
      memoryDir,
      workspaceRoot: tmpDir,
      bridgeEntrypoint: path.join(tmpDir, 'does-not-exist.cjs'),
    });
    expect(handle.status).toBe('failed');
    expect(handle.ownsProcess).toBe(false);
    expect(handle.reason).toBeDefined();
    await expect(handle.stop()).resolves.toBeUndefined();
  });

  it('skips reusing a stale dashboard whose JS asset returns text/html and starts a healthy fallback', async () => {
    const stalePort = await getFreePort();
    const fakeStale = http.createServer((req, res) => {
      if (req.url === '/api/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            service: 'comemor-dashboard',
            status: 'ok',
            memoryDir,
            pid: 999999,
            url: `http://127.0.0.1:${String(stalePort)}`,
          }),
        );
        return;
      }
      // Mimic stale wildcard:false bridge returning index.html for both / and /assets/*.js
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html><body><div id="root"></div><script src="/assets/stale.js"></script></body></html>',
      );
    });
    await new Promise<void>((resolve) => {
      fakeStale.listen(stalePort, '127.0.0.1', () => {
        resolve();
      });
    });

    try {
      const handle = await launchDashboard({
        memoryDir,
        workspaceRoot: tmpDir,
        preferredPort: stalePort,
      });
      try {
        expect(handle.status).toBe('running');
        expect(handle.reused).toBe(false);
        expect(handle.url).toBeDefined();
        expect(handle.url).not.toBe(`http://127.0.0.1:${String(stalePort)}`);
        const freshUrl = handle.url ?? '';
        const freshHtml = await httpGet(`${freshUrl}/`);
        expect(freshHtml.status).toBe(200);
        const jsMatch = /<script[^>]+src="([^"]+\.js)"/i.exec(freshHtml.body);
        expect(jsMatch?.[1]).toBeDefined();
        const jsAsset = await httpGet(new URL(jsMatch?.[1] ?? '', freshUrl).href);
        expect(jsAsset.status).toBe(200);
        expect(jsAsset.headers['content-type']).toContain('javascript');
      } finally {
        await handle.stop();
      }
    } finally {
      await new Promise<void>((resolve) => {
        fakeStale.close(() => {
          resolve();
        });
      });
    }
  }, 30000);

  it('npm pack --dry-run includes compiled server, CLI modules, and dashboard bundle/frontend assets', () => {
    const result =
      process.platform === 'win32'
        ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm pack --dry-run'], {
            cwd: ROOT,
            encoding: 'utf8',
            shell: false,
          })
        : spawnSync('npm', ['pack', '--dry-run'], {
            cwd: ROOT,
            encoding: 'utf8',
            shell: false,
          });
    expect(result.status).toBe(0);
    const combined = `${result.stdout}${result.stderr}`;
    expect(combined).toContain('dist/server.js');
    expect(combined).toContain('dist/cli/dashboardLauncher.js');
    expect(combined).toContain('dist/cli/ui.js');
    expect(combined).toContain('dashboard/bridge/dist/bundle.cjs');
    expect(combined).toContain('dashboard/frontend/dist/index.html');
  }, 30000);
});
