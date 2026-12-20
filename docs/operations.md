# Local operations

## Installation and startup

Node 24+ is required because the application uses native TypeScript execution and node:sqlite. Run commands at repository root (where package.json exists). npm workspaces only link the six local packages; there are no third-party npm dependencies.

```sh
npm ci
npm run verify
npm run dev
```

If port 4173 is in use, stop the conflicting service or change PORT:

PowerShell:
```powershell
$env:PORT = "4180"
npm run dev
```

Git Bash:
```bash
PORT=4180 npm run dev
```

In either case use http://127.0.0.1:4180/.

## Independently running services

Terminal 1: `npm run seed`, then `npm start`. Terminal 2: `npm run worker`. Keep services in the same checkout and database configuration. VS Code's included Debug API configuration launches the API only; seed first and start a worker independently.

## Task isolation

Keep one clean master clone. Use unique branches or clones for individual development activities; record the starting reference with git status and git rev-parse HEAD. Do not reuse an already completed change as a new change. Local SQLite files are ignored; isolated clones naturally use separate databases. Neither master baseline nor historical commits are recording evidence.

If starting a new local scenario, stop services and move the old data directory to a backup. If a seed was interrupted partially, use a fresh database; the seed skips existing reference IDs rather than overwriting them. Never reset a database containing data you need.

## Troubleshooting

- Node or npm missing: load fnm shell environment in PowerShell, or ensure Node is on PATH; reopen terminal.
- npm.ps1 execution blocked: use npm.cmd in PowerShell.
- Empty dashboard: run npm run seed with the same database path, then refresh.
- Events pending: run npm run worker; jobs may require multiple batches. Failed jobs back off.
- SQLite busy: ensure no unwanted long-lived SQLite write transactions; timeout is 5 seconds.
- New terminal in a subworkspace: cd to the root before root-level verification.
- A clean git status --short prints nothing. This is normal.
- `npm run check` validates syntax, not static typing. For type checking, introduce an explicit TypeScript compiler in a separate task.

## Security boundary

Do not expose the demo server to the internet or use real user data. Authentication is deliberately local and fictional, not a production account system. No externally hosted CI run is included in the baseline validation. The workflow must be run in your own authorized GitHub repository to verify hosted behavior.

## Transfer receipt triage

Use the saved transfer receipt to distinguish historical balances from current
inventory. Receipt details are immutable audit payloads for the owning tenant.
A repeat request with the same idempotency key and matching input returns the
original receipt. The transfer event remains an internal outbox record; dashboard
projection of the event is outside this release candidate.

For CI troubleshooting, open the plan job to inspect changed paths and selected checks.
The CI gate is the final pull-request check, unselected product jobs may be skipped
