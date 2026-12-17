# Engineering standards

How this product is built. `PRODUCT_PLAN.md` says what to build. `docs/MASTER_SPEC.md` gives the full reasoning for architecture, privacy and security. This file makes it concrete.

## 1. Architecture

```text
Browser (React)
   |  HTTPS, same site, secure cookie
API service (Fastify) ---- sign-in service
   |-- modules: identity, workspaces, memory, retrieval, chat, agents, reports, research, export, billing-usage, audit
   |
PostgreSQL: records, nodes and links, access rules, search, vectors, job queue, audit
Private file storage: reports, exports
   |
Worker (runs as a job when there is work): import, reading reports, embeddings, agents, research, export, deletion
   |
Provider gateway --> Claude, OpenAI, web search
```

- One repository, one container image, an API service that sleeps when unused and a worker that runs as a job. Add another service only with measurements and a decision record.
- A module owns its tables and offers functions to other modules. No module reads another's tables directly.
- Order inside a module: route, then use case, then domain rules, then storage. Domain rules have no network or database code.
- Anything over two seconds is a job with saved state. The API never holds a long task in memory.
- Keep vendor code behind small interfaces: sign-in, storage, queue, email, each AI provider. Moving away must be possible.

### Repository

```text
App/
  AGENTS.md  PRODUCT_PLAN.md  ENGINEERING_STANDARDS.md  README.md  CHANGELOG.md
  apps/web/          React interface
  apps/api/          HTTPS API
  apps/worker/       jobs
  packages/contracts/   request, response, event and card formats
  packages/domain/      pure rules: access, memory, dates, units, checks
  packages/ui/          tokens and shared parts
  packages/test-data/   made-up notes, reports, web pages, attacks
  database/migrations/  SQL, in order
  evals/                answer-quality test set and results
  infra/                environments as code
  docs/                 MASTER_SPEC, adr/, threat-model, runbooks/
  design/  prototype/
```

## 2. Code

- TypeScript strict everywhere. No `any` without a written reason. One package manager, exact versions, committed lock file.
- Validate at every edge at run time: requests, uploads, job data, provider replies, model output, settings. One definition makes both the type and the check.
- API under `/v1`, described with OpenAPI made from the same definitions. One error format: code, plain message, request ID.
- Every write that can be retried takes an idempotency key. Lists use cursors and limits.
- Permissions, limits, retries, money and source checks are code, never prompt text.
- Prompts are versioned files with an owner and tests, not strings hidden in functions.
- Small functions and clear names. Comments explain why. No dead code, no placeholder that looks finished.

## 3. Database

- Every customer table has `workspace_id`, not null. Health tables also have `project_id` and `profile_id` or an explicit shared scope. Foreign keys include the workspace, so a row cannot point into another customer's data.
- **Row-level security is on and forced for every customer table**, deny by default. The API connects with a role that cannot skip it and sets the signed-in user and workspace inside each transaction. The all-powerful service key is never used to answer a user's request. Workers set the workspace of the job they run.
- A test lists all tables and fails if one lacks a workspace column, a policy or a test for access from another workspace.
- IDs are random UUIDs. Times are stored with time zone in UTC. The date something happened is separate from the date it was recorded, with "day", "month", "year" or "unknown" precision.
- Lab values keep number, unit, range, flag and the original text.
- Facts, sources and audit events are never edited in place. Use revisions and delete markers. Real deletion is a job that also removes files, search text, vectors and exports.
- Related writes share one transaction. Events are written in the same transaction (outbox), then sent.
- Edits carry a version number, so two devices cannot silently overwrite each other.
- Changes only through numbered SQL migrations, tested on an empty database and on a copy with made-up data. Add first, move data, remove later. Never edit a migration that has run. Write the way back, or say why there is none.
- Index what queries use, check slow queries with a plan, and set time limits. Vector search filters by access first.
- `node` and `link` carry the same workspace, project and profile as the record behind them. A link's two ends must be in the same workspace, checked by the database. Both ends are access-checked at every step when following links. Limit steps and results.
- Nodes and links made by the system can be rebuilt. Links made or approved by a person are kept like facts.
- Backups: daily and encrypted from phase 2, made by us while the database is on a plan without backups. Stored in a different account from the database, where possible. Target for the private launch: lose at most 24 hours, restore within 8 hours. Before outside customers: point-in-time recovery, lose at most 15 minutes, restore within 4 hours. Restore to a separate place every three months and write down the result.

## 4. Security

Build to OWASP ASVS 5.0 level 2, with level 3 for sign-in, access and key storage. Check AI features against the OWASP LLM Top 10 for 2026. Keep the threat model in `docs/threat-model.md` and update it when data flow changes.

| Area | Rule |
|---|---|
| Sessions | Secure, HttpOnly, SameSite cookies. Short life, renewed, listed by device, ended at once by the owner |
| Sign-in | MFA required for anyone with health data. Recovery codes shown once. Same reply whether or not an email exists. Slow down repeated tries |
| Sensitive actions | Ask for MFA again before export, deletion, key change, recovery change or access grant |
| Access | Checked in the API and again in the database. Unknown or forbidden IDs both return "not found" |
| Browser | Strict content policy with nonces, no outside scripts or fonts, protection against CSRF and framing, `no-store` on private replies |
| Input | Parameterized queries, size limits, safe Markdown, output escaped |
| Outgoing calls | Only to listed services. Web pages are fetched through a guarded path that refuses private addresses, redirects to them, and large or odd files |
| Uploads | Real type check, size and page limits, malware scan, separate worker without secrets, private links that expire in minutes |
| Secrets | Secret manager only. AI keys encrypted with a managed key, separate for each environment, never returned |
| Agents | Fixed list of tools for each agent, no shell, no free database access, a safety stop for repeated or runaway calls |
| Logs | IDs, codes, timings and counts only. Never questions, answers, notes, file names or keys |
| Packages | Few, reviewed, scanned, updated by pull request |

## 5. Version control

- Private repository with `App` as its root. Never commit the `Obsidian`, `Prompt` or `Archive` folders, real records, keys, exports or screenshots of real data. Scan for secrets before each commit and again on the server.
- `main` is always releasable and protected: no direct pushes, all checks pass, history is not rewritten.
- Short branches from `main`, such as `feat/import-preview`, `fix/undo-race`, `chore/deps`. Merge within a few days by pull request, squashed.
- Commit messages follow Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`. Say why in the body.
- A pull request has one purpose and states: what and why, how it was tested, data or privacy effect, migration, screenshots, way back. A reviewer with fresh context reads access, database, AI and money changes.
- Versions follow SemVer with signed tags and `CHANGELOG.md`. Release the exact image that was tested.
- Important choices get a one-page record in `docs/adr/`: situation, options, choice, result.
- Unfinished features stay behind a switch, off by default.

## 6. Testing

| Level | Covers |
|---|---|
| Unit | Dates, units, access rules, source checks, parsing, costs |
| Contract | API, events, cards, each provider with recorded made-up replies |
| Database | Every access rule, migration, restore, two devices at once |
| Integration | Import, save, undo, jobs, stop, retry, export, delete |
| Browser | Main journeys at 390, 768, 1024 and 1440 pixels, keyboard, accessibility, matching Figma |
| Security | Other person's IDs, CSRF, injection, hostile files and pages, limits |
| Answer quality | Section 15 part I of the plan, kept in `evals/` with scores by version |
| Load | Many workspaces and large histories, before SaaS |

Only made-up data, everywhere except the live system. A guard fails the build if code or tests mention the owner's folders. Tests never call a paid provider by default. Do not delete or loosen a failing test to pass. A flaky test is a bug.

## 7. Environments and releases

| Environment | Data | Use |
|---|---|---|
| Local | Made-up | Building |
| Test (online) | Made-up | Every merged change, trying on a phone |
| Live | Real, from phase 6 | Owner's yes for each release |

Separate accounts or projects, databases and keys for test and live.

```text
pull request: format, types, unit, contract, database, integration, browser, accessibility,
              secrets, packages, licences, migration check, build
merge:        same image to the test environment, migrate, smoke test
release:      owner's yes, backup check, migrate, gradual switch, smoke test, watch, or go back
```

Environments are described as code. Nobody changes live by hand, except in an emergency that is written down. Automatic checks have the least access they need and never see live data.

## 8. Running it

Keep fixed cost near zero while there are two users: nothing runs all day, no paid add-on without a written need, and free limits are watched. Saving money never removes access rules, encryption, backups or tests.

- Measure errors, speed, queue, jobs, sign-in problems, denied access, checks failed, tokens and cost. Alert on errors, failed backups, a sleeping or paused database, nearing a free limit, unusual exports or sign-ins, and spending above the owner's chosen notice.
- The first visit after a quiet time may take a few seconds while the server wakes. Show the page at once and say it is starting. After that:
- Targets: normal pages and reads feel immediate (95% of API reads under 300 ms), search under 500 ms, progress shown within one second, main page content within 2.5 seconds. AI time is reported separately.
- Available 99.5% of the month at private launch. Set a customer promise only with real history.
- If an AI provider is down, records, search, memory and export still work.
- Runbooks for: site down, database paused, bad release, restore, leaked key, suspected breach, provider outage, high spending. Practise restore and leaked key before phase 6 ends.

## 9. Definition of done

A phase is done when its line in section 14 of the plan is true, and:

1. New behavior has tests, and all checks pass on the merged code.
2. Access, privacy and cost effects were reviewed.
3. Changed screens were checked at the four widths and by keyboard.
4. Documents, decision records and changelog are current.
5. It runs in the test environment, not only on one computer.

### Report to the owner, in simple words

What changed. How to try it, with the link. Tests passed, failed and not run. Screenshots. What data goes where, if that changed. Cost so far and each month. Remaining risks and weak points, stated plainly. Decisions needed. What the next phase does. Then stop and wait.
