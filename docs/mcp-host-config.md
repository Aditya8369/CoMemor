# MCP Host Configuration

> **Applies to:** CoMemor `v1.1.4`  
> **MCP Protocol Baseline:** `2024-11-05` / SDK `1.x` (`@modelcontextprotocol/sdk@1.32.2`, see [ADR-007](adr/ADR-007-mcp-spec-version.md))  
> **Node.js Requirement:** `>= 22.5.0`

---

## Quick Config (`npx comemor`)

All major MCP hosts invoke CoMemor via stdio. When launched without `--no-dashboard`, `npx comemor` automatically starts both the MCP server and the local Memory Console (`http://127.0.0.1:4321`, falling back to another free loopback port if `4321` is occupied, or reusing an existing dashboard for the same workspace).

### Antigravity (`~/.gemini/antigravity/mcp.json`)

```json
{
  "mcpServers": {
    "comemor": {
      "command": "npx",
      "args": ["comemor"],
      "cwd": "${workspaceFolder}"
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "comemor": {
      "command": "npx",
      "args": ["comemor"],
      "cwd": "."
    }
  }
}
```

### VS Code / Copilot (`.vscode/mcp.json`)

```json
{
  "servers": {
    "comemor": {
      "type": "stdio",
      "command": "npx",
      "args": ["comemor"]
    }
  }
}
```

### Claude Desktop

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "comemor": {
      "command": "npx",
      "args": ["comemor"],
      "cwd": "/absolute/path/to/your/project"
    }
  }
}
```

### Source Checkout Entrypoint

When running from a built local repository checkout (`npm run build:all`), point `"command"` to `"node"` and `"args"` to `["/absolute/path/to/CoMemor/dist/server.js"]`, optionally setting `"env"` (`AGENT_MEMORY_DIR`, `AGENT_MEMORY_REPO`). Pass `"--no-dashboard"` in `"args"` if running in a headless/CI host where the dashboard is not needed.

---

## CLI Options & Environment Variables

| Option / Variable | Default | Description |
|---|---|---|
| `--no-dashboard` / `COMEMOR_NO_DASHBOARD=1` | Enabled | Disable automatic dashboard bridge launch |
| `-p, --port <port>` / `COMEMOR_DASHBOARD_PORT` | `4321` | Preferred dashboard port (falls back if occupied) |
| `--dir <path>` / `AGENT_MEMORY_DIR` | `<cwd>/.agent-memory` | Path to the memory store directory |
| `--repo <name>` / `AGENT_MEMORY_REPO` | Git repo / `basename(cwd)` | Repository scope identifier |
| `-v, --verbose` / `COMEMOR_VERBOSE=1` | Off | Stream Pino JSON logs and SQLite notice to `stderr` |
| `-V, --version` / `-h, --help` | — | Print version or CLI help to `stderr` and exit |

---

## Exposed MCP Capabilities

| Type | Name / URI | Description |
|---|---|---|
| Tool | `record_failure` | Store a redacted failure + fix pair in `records.jsonl` |
| Tool | `find_fix` | Retrieve matching past fixes inside `<untrusted_historical_memory>` envelopes |
| Tool | `verify_fix` | Validate a proposed command against static safety policy (never executes commands) |
| Tool | `record_verification_outcome` | Record caller-asserted `passed`/`failed` outcome for Wilson confidence scoring |
| Tool | `list_memory_stats` | Aggregate repository memory, quarantine, approval, and reconciliation metrics |
| Prompt | `agent_memory_safe_workflow` | 8-step safe retrieval and remediation workflow |
| Resource | `memory://records/{id}` | Read any stored record by ID as JSON |

---

## stdout / stderr Invariant

The MCP server **never** writes banners, logs, or Node warnings to `stdout` — `stdout` carries JSON-RPC 2.0 framing only.
- Interactive terminals (`stdin.isTTY && stderr.isTTY`) render the monochrome CoMemor banner and open the interactive `stderr`-bound slash-command REPL (`Tab` completion, `/help`, `/log`, `/stats`, `/records`, `/status`, `/dashboard`, `/clear`, `/version`, `/quit`).
- Non-TTY MCP hosts bypass the REPL completely and receive a single concise readiness line on `stderr`, with structured Pino logs written to `.agent-memory/logs.jsonl` (and streamed to `stderr` when `--verbose` is passed).
