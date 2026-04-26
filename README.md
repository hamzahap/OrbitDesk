# Orbit Desk

Orbit Desk is a local-first Electron desktop MVP for running provider-driven
orchestration tasks against a selected workspace folder. Planner, executor, and
reviewer roles can be routed independently across Demo, Codex, Claude, and
Gemini API providers. Media asset generation is handled by Demo, Gemini API, or
Gemini manual mode.

## Install

```bash
npm install
```

## Development

```bash
npm run dev
```

The app launches with a first-run setup wizard. Demo mode works with no Codex,
Claude, Gemini credentials, or network calls.

## Verification

```bash
npm test
npm run lint
npm run build
```

## Provider setup

- Codex roles: install the official `codex` CLI, run `codex --version`, then
  authenticate with `codex login`. Orbit Desk checks auth with
  `codex login status`. Planning/review run read-only; execution uses
  `codex exec --json --output-schema ... --ask-for-approval never --sandbox
  workspace-write`.
- Claude roles: install the official `claude` CLI, authenticate it, and confirm
  `claude auth status` works. Orbit Desk uses `claude -p --json-schema ...` for
  structured planning, execution, and review. The setup/settings screens include
  a Claude doctor action.
- Gemini API roles: set `GOOGLE_API_KEY` or `GEMINI_API_KEY` before launching
  the app, or save a key in app settings. `GOOGLE_API_KEY` wins when both env
  vars exist. The key stays in the Electron main process and is never exposed to
  the renderer. Gemini can plan, return structured execution guidance, review,
  and generate media assets.
- Gemini manual mode: no credentials are required. Orbit Desk shows the exact
  media prompt, creates `.orbitdesk/manual-assets` in the selected workspace,
  waits for the expected file name, then resumes automatically.
- Kimi: listed as a disabled placeholder only. v1 does not include unofficial
  integrations.

## Persistence

Orbit Desk stores files in the OS app-data directory:

- `settings.json`
- `runs/<id>.json`
- `runs/<id>.log`
- `runs/<id>-plan.json`
- `runs/<id>-result.json`

There is no database in v1.

## Platform notes

- Windows uses the current process environment and `where.exe` to resolve CLIs.
- macOS/Linux merge the user's login-shell environment before resolving CLIs
  with `command -v`.
- All subprocess and provider API work runs in the Electron main process.
- The renderer uses a preload `contextBridge`; `contextIsolation` is enabled and
  `nodeIntegration` is disabled.
- If Git is available and the selected workspace is a repo, Orbit Desk shows the
  current branch and `git status --short`; otherwise it degrades gracefully.

## License

MIT
