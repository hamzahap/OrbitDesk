# Orbit Desk

Orbit Desk is a local-first Electron desktop MVP for running a simple Claude →
Gemini → Codex orchestration pipeline against a selected workspace folder.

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

- Codex executor: install the official `codex` CLI, run `codex --version`, then
  authenticate with `codex login`. Orbit Desk checks auth with
  `codex login status` and executes with `codex exec --json --output-schema ...
  --ask-for-approval never --sandbox workspace-write`.
- Claude planner/reviewer: install the official `claude` CLI, authenticate it,
  and confirm `claude auth status` works. Orbit Desk uses `claude -p
  --json-schema ...` for structured planning and review.
- Gemini assets API mode: set `GEMINI_API_KEY` before launching the app. The key
  stays in the Electron main process and is never exposed to the renderer.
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

- Windows, macOS, and Linux paths are handled with Node path utilities.
- All subprocess and provider API work runs in the Electron main process.
- The renderer uses a preload `contextBridge`; `contextIsolation` is enabled and
  `nodeIntegration` is disabled.
- If Git is available and the selected workspace is a repo, Orbit Desk shows the
  current branch and `git status --short`; otherwise it degrades gracefully.

## License

MIT
