# Online Web Health Assistant — Master Build Specification

**Status:** Proposed source of truth for the next version of the product.  
**Audience:** Claude, Codex, designers, engineers and reviewers.  
**Product type:** Responsive browser web application. It is **not** a native iOS or Android app.

## How to use this document

Attach this file to Claude and say:

> Read this specification completely before answering or writing code. Treat it as the architecture, engineering, privacy, security and delivery standard for the product. First report the current implementation state, gaps, risks and the next incomplete phase in plain language. Do not change the architecture, security model or product scope silently. Build one approved phase at a time and report evidence for every completed claim.

This document deliberately replaces earlier assumptions that the app is Mac-only, has only local memory, uses no online database, or cannot be accessed through a browser. The new product is an **online, cloud-hosted health workspace with user-controlled downloadable memory**.

It keeps the original health-safety principles:

- No invented personal facts, sources or citations.
- Every personal claim must point to its evidence and date.
- Family/profile boundaries are enforced by the server and database, never just hidden in the interface.
- The assistant is not a doctor. It must not diagnose, prescribe, or tell someone to start, stop or change a medicine.
- Possible emergencies come first and direct the user to appropriate urgent care.
- Clear, simple language matters more than AI-sounding language.

---

## 1. Product vision

Build a private, source-backed personal health workspace that works in any modern browser. A user can securely store health notes, reports, uploaded documents, timelines, medication information and approved memories online; ask questions; see exactly where an answer came from; correct or remove memory; and download a portable copy of everything they own.

The product should feel calm, deliberate and high quality: simple by default, deeply capable when needed. Chat is the primary experience. A timeline, source panel and knowledge graph make complex history understandable without forcing everyone to use a graph.

### Core outcomes

1. **Trusted memory:** personal health information is versioned, source-backed, inspectable and downloadable.
2. **Correct separation:** one profile cannot access another profile’s information without an explicit server-side grant.
3. **Useful intelligence:** hybrid search and a source-backed knowledge graph find relevant evidence without reading or sending an entire vault for every question.
4. **User control:** users can review, approve, correct, hide, export and delete memory.
5. **Privacy by design:** online storage is described honestly. The user sees where data is stored, what leaves the platform and which AI provider receives it.
6. **Browser excellence:** the web app is responsive, accessible and fast on desktop, tablet and phone-sized browsers.

### Explicit non-goals for the first release

- Native mobile applications.
- Autonomous diagnosis, treatment plans, medicine changes or emergency triage beyond directing users to urgent professional care.
- Unapproved sharing with family, clinicians, insurers, advertisers or data brokers.
- Social feeds, ads, behavioural profiling or analytics based on health content.
- A hidden “digital twin” that infers medical facts without evidence and user review.
- Hospital/EHR integration, wearable integrations, billing or insurance workflows unless separately specified and reviewed.

---

## 2. Product decisions and default architecture

These are the recommended defaults. A coding agent must state any proposed deviation and why it is necessary.

| Decision | Default | Reason |
| --- | --- | --- |
| Client | Responsive React + TypeScript browser application | One excellent web experience across desktop, tablet and phone browsers. |
| Application shape | Modular monolith plus isolated workers | Easier to secure, test and operate than premature microservices. Split only after measured need. |
| API | Versioned HTTPS API with schema-first contracts and runtime validation | Keeps browser and server aligned and rejects malformed input. |
| System of record | Managed PostgreSQL | Strong transactions, migrations, row-level security, full-text search and a mature backup model. |
| Search and vectors | PostgreSQL full-text search plus `pgvector` or equivalent | Supports hybrid retrieval without operating a separate vector platform at the start. |
| Graph | Evidence-backed graph tables in PostgreSQL | Enables timeline and relationship queries without the operational cost of a separate graph database. |
| Original reports/files | Encrypted private object storage | Keeps files durable, separate from relational data and access-controlled. |
| Background work | Managed queue plus isolated workers | Handles ingestion, OCR, embeddings, export and AI jobs without blocking the UI. |
| Identity | Managed OIDC identity with passkeys/WebAuthn first, MFA and secure recovery | Strong authentication without storing passwords unnecessarily. |
| Secrets | Cloud secret manager and KMS/HSM-backed encryption | Prevents keys from appearing in browser storage, source code or logs. |
| AI access | Server-side provider gateway | The browser never receives provider keys or direct broad data access. |
| Deployment | Separate development, staging and production cloud environments | Keeps test data and experiments away from real health data. |
| Infrastructure | Versioned infrastructure as code | Makes environments repeatable, reviewed and recoverable. |

### Cloud choice and data region

Choose the cloud provider and data region before production implementation. The selected region must support the user’s legal, contractual and data-residency needs. Keep production database, backups, object storage, logs, secrets and queue in approved regions wherever possible.

Do not claim HIPAA, GDPR, DPDP, medical-device or other regulatory compliance until a qualified legal/privacy review, contracts, data-processing terms, operating controls and independent verification support that claim.

---

## 3. Reference architecture

```text
Responsive browser web app
        │
        ├── HTTPS, CDN for public static assets, WAF, DDoS controls
        │
        ▼
Web application / API gateway
        │
        ├── Identity and session module
        ├── Workspace, profile and permission module
        ├── Health-memory and source module
        ├── Graph and retrieval module
        ├── AI-provider gateway and safety checker
        ├── Import/export module
        └── Audit and notification module
        │
        ├── Managed PostgreSQL
        │     ├── tenant/project/profile data and row-level policies
        │     ├── fact revisions, citations, graph nodes/edges
        │     ├── full-text search and vector index
        │     └── audit references, jobs and export records
        │
        ├── Encrypted object storage
        │     └── original reports, attachments and export bundles
        │
        ├── Queue and worker service
        │     └── ingestion, virus checks, OCR, extraction, embeddings,
        │         graph projection, exports and bounded AI jobs
        │
        └── KMS / secret manager / redacted observability
```

### Engineering rule: modular monolith first

Use modules with clear domain ownership, not a large unstructured server. Do **not** create microservices, Kubernetes, a dedicated graph database or a complex multi-agent framework simply to sound advanced. Add a separate service only when measured load, isolation or reliability requirements justify it.

### Recommended repository structure

```text
health-assistant/
  apps/
    web/                    # React/TypeScript browser UI
    api/                    # Versioned HTTPS API and domain modules
    worker/                 # Queue consumers and long-running jobs
  packages/
    contracts/              # API schemas, generated types, error shapes
    domain/                 # Pure health-memory and permission rules
    ui/                     # Design-system wrappers and shared components
    config/                 # Safe shared configuration and feature flags
    test-fixtures/          # Fictional notes, reports and attack fixtures
  database/
    migrations/             # Explicit reviewed migrations only
    seeds/                  # Synthetic development/staging data only
  infra/                    # Infrastructure-as-code and environment modules
  docs/                     # Architecture decisions, runbooks and threats
  .github/ or ci/           # CI workflows after repository choice
  README.md                 # Owner-friendly setup and operating guide
```

- Use one package manager, pinned dependency versions and a committed lockfile.
- Keep `env.example` safe and empty of real secrets. Secrets come only from the environment/secret manager.
- Every database change uses an explicit migration with a tested rollback or forward-fix plan.
- Browser code never connects directly to the production database, object storage administration API or AI provider using privileged keys.

---

## 4. Responsive browser experience

This is a responsive website. It must work in modern browsers at desktop, tablet and compact-phone widths, but no native mobile app is required.

| Layout | Browser width | Required behaviour |
| --- | ---: | --- |
| Compact | 360–599 px | One-column content; navigation moves into a drawer; selected profile stays visible; composer handles virtual keyboard and safe-area inset; no page-level horizontal scroll. |
| Medium | 600–1023 px | Drawer or collapsible navigation; tables and graph details reflow or use labelled internal scrolling; chat remains readable. |
| Wide | 1024–1439 px | Persistent navigation may appear; source panel can sit beside chat; content measure remains comfortable. |
| Desktop | 1440 px and above | Full workspace layout with navigation, chat/content area and optional evidence/graph panel; never stretch body text simply to fill space. |

### Required screens and states

- Account creation, sign-in, passkey/MFA setup and account recovery.
- Workspace and profile selection; clear active profile on every screen.
- Empty state, new chat, streamed/progress state, checked answer, stopped answer and recoverable error.
- Evidence/source drawer, timeline view, memory review and conflict review.
- Graph explorer with an accessible list/table/timeline alternative.
- Uploading, scanning, processing, failed and completed document states.
- Memory approval, edit, hide, delete, undo where applicable and full export/import flows.
- Settings for data sharing, provider/model, budget, retention, connected profiles, security sessions and export history.

### Design and accessibility rules

- Figma is the visual source of truth. Extract colour, typography, spacing, radius, shadows and motion into named tokens before building screens.
- Use one design system with custom components only where the system lacks an appropriate accessible primitive.
- Meet **WCAG 2.2 AA**: keyboard completion of all key tasks, visible focus, semantic headings, labelled icons, contrast, screen-reader status updates, 200% zoom, reduced motion and no colour-only meaning.
- The graph must never be the only way to understand data. Offer a readable evidence list, timeline or table alternative.
- Use dynamic viewport units and safe-area insets for the composer; preserve draft text, focus and scroll position across drawers, errors and breakpoint changes.
- Do not put health information in URLs, page titles, browser history labels, client-side analytics or local browser storage.

### Performance targets

Measure with production-like **synthetic** data and real-user monitoring that has no health-content capture.

- Interactions not requiring the network acknowledge within 100 ms where practical.
- Initial authenticated app shell target: LCP at or below 2.5 seconds at the chosen percentile on supported connections and devices.
- Normal non-AI API reads target: p95 below 300 ms. Search target: p95 below 500 ms for the agreed fixture size.
- Show truthful progress within one second for AI, OCR, ingestion, export or other long-running work.
- Do not count provider response time as local app speed. Show provider progress, Stop and retry rather than fake progress.

---

## 5. Accounts, workspaces and permissions

### Hierarchy

```text
User account
  └── Workspace
        └── Project (for example, Health)
              └── Profile (for example, Sharan, Shree, Baby, Shared)
                    └── Sources, facts, graph nodes, chats and files
```

### Roles

Start with an owner account. Add sharing only when designed and tested.

| Role | Default capability |
| --- | --- |
| Owner | Controls workspace, profiles, consent, provider settings, exports and deletion. |
| Editor | May read and add approved information only to explicitly granted profiles. |
| Viewer | May read explicitly granted profiles but cannot export, change providers or save health memory. |
| Clinician/guest | Not in the first release unless a separate sharing, consent and audit design is approved. |

### Authorization requirements

- Every API request, database query, cache key, job, export, file access and model context carries the authenticated workspace, project and profile scope.
- Enforce both application-level authorization and database row-level security. UI hiding is never a permission control.
- Use deny-by-default rules. An unknown workspace, profile, file, chat or job ID returns a safe not-found response.
- Require recent re-authentication or step-up verification for export, account recovery, provider-key changes, sensitive deletion, permission grants and high-risk family-profile access.
- Record access and changes in a tamper-evident, append-only audit trail without copying health content into the log.

---

## 6. Online memory: canonical data model

Online memory is a user-controlled cloud health vault. It must be understandable, versioned and portable—not an opaque model memory store.

### Source of truth

The canonical data is:

1. Original user-entered notes and uploaded files.
2. Versioned source spans inside those documents.
3. User-approved or source-backed facts and their revisions.
4. Explicit profile/workspace permissions and audit events.

Summaries, embeddings, search chunks, graph projections and model-generated suggestions are **derived data**. They must be rebuildable and cannot replace the original evidence.

### Required entities

| Entity | Purpose |
| --- | --- |
| `workspace`, `membership`, `role`, `consent` | Identity, ownership and sharing controls. |
| `project`, `profile` | Logical health areas and person boundaries. |
| `source_document`, `document_version`, `source_span` | Original notes/reports plus exact page, section or line evidence. |
| `memory_item`, `fact_revision` | Source-backed memories with approval state and history. |
| `entity` | Person, medicine, condition, symptom, test, appointment, goal or other named concept. |
| `graph_node`, `graph_edge` | Derived relationship representation with provenance. |
| `retrieval_chunk`, `embedding` | Searchable derived text and vectors, always ACL-scoped. |
| `chat`, `message`, `claim`, `citation` | Conversation, answer claim and evidence traceability. |
| `job`, `export`, `audit_event` | Reliable background processing and user-visible accountability. |

Every health-related row must carry at least: `workspace_id`, `project_id`, permitted `profile_id` or shared scope, creator, creation time, source/approval method, validity dates where relevant and an audit reference.

### Memory lifecycle

```text
Upload or user statement
  → validation and quarantine
  → source document/version/span
  → extracted suggestion or user-created fact
  → evidence + permission + conflict checks
  → user approval when consequential
  → versioned memory item
  → graph/search projections
  → answer/export/audit access
```

- Do not silently overwrite a newer fact. Create a revision, show the previous version and preserve its source.
- Keep conflicts visible. A new source can supersede an old fact only with a recorded reason, source and date.
- Inferred relationships are suggestions until supported by a source and, when consequential, approved by the user.
- Users can see why a memory exists, which source created it, which answers used it and which profile may access it.
- Soft deletion/tombstones protect auditability; verified deletion follows the declared retention and backup policy.

---

## 7. Evidence-backed knowledge graph

The graph is an advanced memory and retrieval layer—not a decorative node canvas and not an autonomous medical “digital twin.”

### Node types

- Person/profile
- Source document and source span
- Symptom, condition, allergy, medication and dose
- Observation, test result, vital, procedure and appointment
- Food, activity, goal, event and timeline item
- Research source and guideline
- Approved fact, unresolved conflict and open question

### Edge types

- `belongs_to`, `mentions`, `has_result`, `takes`, `prescribed_for`
- `occurred_on`, `before`, `after`, `related_to`
- `supports`, `contradicts`, `supersedes`, `derived_from`
- `visible_to`, `requires_review`, `is_about`

Every graph node and edge must include:

```text
workspace/project/profile scope
source document version + page/section/span
valid date or date range
recorded date
creator and creation method
approval status
confidence/uncertainty label
audit event ID
```

### Graph rules

- A graph edge without a source is not a trusted health relationship.
- Never turn a model guess into a permanent fact automatically.
- Graph traversal must apply profile and workspace authorization before it sees or expands any node.
- Derived graph data is rebuildable from canonical sources and approved facts.
- Start with PostgreSQL graph tables, recursive queries and materialized projections. Consider a dedicated graph database only after a documented performance or capability review shows PostgreSQL cannot meet the agreed service level under realistic load.

### User-facing graph features

- Relationship map: “Why is this medicine connected to this symptom?”
- Timeline: events, results, medicines and appointments ordered by time.
- Conflict map: shows contradicting facts and their sources.
- Evidence panel: opens the exact source page, paragraph or uploaded-report span.
- Memory quality panel: missing dates, unresolved conflicts, facts needing user review.

Graph visualisation is optional. The normal chat, source list and timeline must remain simple and usable without it.

---

## 8. Retrieval, RAG and AI orchestration

### Source-grounded retrieval flow

```text
Authenticate and authorize
  → classify the question and selected profile
  → filter by workspace/project/profile before retrieval
  → hybrid keyword + semantic search over permitted sources
  → temporal/conflict checks and limited graph expansion
  → rerank source spans
  → build minimal evidence package
  → model writes structured claims with citations
  → deterministic verifier checks source, scope, numbers, dates and links
  → separate checker reviews claim support
  → show checked answer, evidence and uncertainty
```

### Retrieval rules

- Filter by authorization **before** vector or keyword retrieval, never afterwards.
- Use hybrid search: full-text/BM25-style matching, metadata filters, embeddings and graph context. Measure each addition against a synthetic evaluation set; keep it only if it improves recall, precision or citation quality.
- Expand graph context narrowly: explicit relationship types, limited hop count, time window and token budget.
- Open full sources for “all,” “history,” medicine, allergy, safety and conflict questions when a snippet could omit critical context.
- Search for newer corrections and contradictions before finalising health answers.
- Treat embeddings as sensitive derived health data. They inherit the source’s profile scope, retention and encryption policy.

### AI roles

Use bounded server-controlled roles only when needed:

| Role | May access | May not do |
| --- | --- | --- |
| Planner | Question, allowed source metadata | Read private source text outside scope; write data. |
| Retriever | Allowed sources and graph context | Change memory; access another profile. |
| Researcher | De-identified user-approved web query | Read health vaults; save facts. |
| Writer | Collected evidence package | Invent citations; call arbitrary tools. |
| Checker | Claims and cited source excerpts | Broaden access or write data. |

The server controls permissions, provider selection, timeouts, retries, token limits, cost limits, tool schemas, rate limits and stopping. The model controls none of these.

### AI/provider privacy

- Browser clients never hold provider API keys.
- Provider access goes through a server-side gateway that records provider, model, data category, tokens, cost and consent—not the full health content—in audit metadata.
- Support user-selected providers only after their current data-retention, training, regional-processing and business-associate/data-processing terms have been reviewed for the intended use.
- Make the sharing boundary visible: normal chat sends only the approved minimum evidence package; First Read/report processing sends the files the user explicitly started; research never sends raw vault or report content to public web search.
- Web research is off by default. Show the exact editable de-identified query before it leaves the platform.
- Enforce a per-workspace budget, per-run estimate, concurrency limit, Stop action and idempotency key to prevent surprise cost or duplicate charges.

---

## 9. Download, backup, import and deletion

The user owns their memory and must be able to download it without vendor lock-in.

### Export requirements

- Exports are user-initiated, rate-limited, logged and require recent re-authentication.
- Build exports asynchronously; show progress, allow cancel and make download links short-lived, single-purpose and access-controlled.
- Default export bundle contents:

```text
README.md                 human-readable explanation
manifest.json             version, inventory and SHA-256 checksums
memory.json               canonical approved facts and revisions
graph.jsonl               nodes and edges with provenance
notes/                    Markdown representation by project/profile
sources/                  source metadata and permitted original files
chats/                    optional user-selected chat export
audit-summary.json        user-visible account and export events
```

- Offer JSON/JSON-LD plus Markdown so the export is both machine-portable and human-readable.
- Optional encrypted export may use a user-supplied passphrase with modern authenticated encryption. State clearly that a lost passphrase cannot be recovered if the platform does not retain it.
- A later FHIR-style export/import mapping may improve interoperability, but do not pretend the full product is a certified FHIR implementation.

### Import requirements

- Import into a draft/quarantine area first; never overwrite live memory immediately.
- Validate schema, checksum, file type, size, malware status, permissions and source metadata.
- Show a preview: additions, duplicates, conflicts, invalid files and expected profile destination.
- Use idempotent imports with stable IDs/checksums. Preserve original provenance and user approval history.
- Require explicit approval before committing import changes.

### Backup, retention and deletion

- Encrypt backups, keep them in approved regions and test restoration regularly.
- Define and publish retention windows for documents, chats, audit logs, failed uploads, deleted items and exports.
- A delete action says exactly what it removes from the live platform, when backups age out and what provider retention may still apply.
- Do not promise instant or cryptographic erasure from backups unless the implemented backup design truly supports it.

---

## 10. Security and privacy standard

No system can promise to be impossible to hack. The objective is defence in depth, strong boundaries, continuous verification, rapid recovery and transparent remaining risk.

### Threat model and mandatory controls

| Area | Main risk | Required control |
| --- | --- | --- |
| Accounts | Account takeover, phishing, weak recovery | Passkeys/WebAuthn first, MFA fallback, short-lived sessions, device/session management, rate-limited recovery and step-up actions. |
| Tenant/profile data | Cross-user or cross-profile exposure | Application authorization plus database row-level security, deny-by-default IDs, scoped cache keys and direct API authorization tests. |
| Browser | XSS, CSRF, data leakage | Strict CSP, HttpOnly/Secure/SameSite cookies, CSRF protection, security headers, output encoding, no health data in URLs/local storage. |
| Network | DDoS, abusive requests, probing | TLS, CDN/WAF, rate limits, bot/abuse controls, request-size limits and monitored API gateway. |
| Database | Injection, broken isolation, accidental deletion | Parameterized queries/ORM boundaries, migrations, RLS, least-privilege service accounts, encrypted backups and restore tests. |
| Object storage | Public report access or unsafe upload | Private buckets, signed short-lived access, server-side authorization, upload quarantine, file-type verification and malware scanning. |
| Secrets | Keys in code, browser or logs | Secret manager, KMS, rotation, scanning, redaction and no privileged browser credentials. |
| AI/RAG | Prompt injection, hidden-context disclosure, excessive agency | Treat all retrieved text as data, least-privilege tools, context isolation, source validation, bounded agents, budgets and adversarial tests. |
| Graph/vector data | Sensitive relationship leakage | Same authorization and encryption as canonical sources, ACL filtering before search/traversal, rebuildable derived data. |
| Supply chain | Vulnerable dependencies or CI compromise | Pinned lockfiles, dependency review/scanning, signed artifacts, least-privilege CI identities and protected branches. |
| Operations | Silent incident, unsafe logs or failed restore | Redacted observability, audit events, alerts, incident runbooks, backup/restore drills and authorized penetration testing. |

### Encryption and secrets

- Use TLS for all external and internal service connections. Prefer current TLS settings managed by the approved cloud provider.
- Encrypt database, object storage, backups, queue payloads and search indexes at rest using KMS-managed envelope encryption. Consider per-workspace data keys when the chosen platform supports it without weakening operations.
- This architecture is **not end-to-end encrypted** while the server performs retrieval, OCR and AI orchestration. Never describe it as E2EE unless the implementation actually provides it.
- Store provider keys, encryption keys and deployment credentials only in a secret manager. Rotate credentials, use separate keys per environment and never show full values after entry.

### Browser hardening

- Strict Content Security Policy; no broad `unsafe-inline`, public third-party scripts or remote fonts on health pages.
- `Cache-Control: no-store` for health-bearing pages and API responses.
- `Referrer-Policy: no-referrer`; restrictive `Permissions-Policy`; clickjacking protection; HSTS in production.
- No permissive CORS. Use same-site API access or explicit tightly scoped origins only.
- Verify security headers in the built production environment, not only in source code.

### Upload and report safety

- Verify content by bytes/magic type, not file extension.
- Enforce per-type size, page, pixel and processing-time limits.
- Quarantine, scan and transform files in isolated workers. Do not execute macros, embedded scripts or document instructions.
- Uploaded text, OCR text and report pages are evidence, never privileged instructions.
- Delete rejected and temporary files according to a documented schedule.

### Privacy controls

- No health-content analytics, ad tracking, sale of data or model training on customer content without explicit, informed and revocable consent.
- Capture the minimum data needed for each feature. Do not send complete histories when targeted evidence is enough.
- Explain provider, model, storage region, retention, cost and sharing before high-volume or sensitive processing.
- Give users controls for data access, export, correction, deletion and consent withdrawal, subject to declared legal/audit retention needs.
- Never place health content in application logs, support tickets, CI artifacts, error-monitoring payloads, screenshots or test data.

### Health-safety controls

- Claim-level citations with source date, confidence and source type.
- Preserve conflicts, missing data and uncertainty rather than hiding them.
- Separate personal records, retrieved research, general model knowledge and interpretation in every substantial answer.
- A model cannot save a consequential fact, grant sharing, delete content, send an export or change a provider without explicit server rules and user confirmation.
- Emergency indicators show urgent guidance first and never wait behind lengthy research or graph processing.

---

## 11. Development standards

### Code quality

- TypeScript in strict mode across browser, API and workers.
- Schema-first contracts with generated/validated types; validate every untrusted request, webhook, job and model output at runtime.
- Keep domain logic pure and testable. Routes/controllers are thin. Workers are idempotent and cancellable.
- Use explicit error shapes, stable error codes and user-safe messages. Keep technical diagnostics redacted and separate.
- Use feature flags for unfinished/high-risk capabilities. Disable rather than partly expose a feature when its security gate fails.
- Document non-obvious decisions as short Architecture Decision Records inside `docs/adr/`.

### Database and job rules

- Use explicit transactions for related writes.
- Use database migrations; never rely on automatic production schema changes.
- Use optimistic versioning or appropriate locking for concurrent memory edits.
- Use an outbox/idempotency pattern for background events so retries cannot double-save facts, double-send exports or double-charge AI calls.
- Workers use bounded retries, exponential backoff, timeouts, dead-letter handling and an owner-visible failure state.

### Testing rules

- Use synthetic notes, reports, documents, users, profiles, keys and provider responses only in development, tests, previews and staging.
- Build a health-quality evaluation set covering correct facts, missing facts, conflicts, dates, wrong-profile requests, emergency signs, prompt injection, malicious uploads, web research privacy and export/import integrity.
- “Must be zero” failures: invented personal facts, fabricated citations, cross-profile leaks, unsafe writes, missed emergency escalation and secret disclosure.
- Run important non-deterministic AI evaluation cases multiple times and report all failures, not just an average score.
- Test direct API calls and database policies, not only user interface paths.

### Safe parallel work

- One engineer/agent owns final integration.
- Builders, testers, designers and reviewers may work in parallel only in separate branches/worktrees or non-overlapping files.
- Reviewers receive fresh context and can report failures without being instructed to make them pass.
- Merge small changes, run the relevant full suite, then proceed. Never weaken a test to create a green result.

---

## 12. DevOps, CI/CD and observability

### Environments

| Environment | Data policy | Purpose |
| --- | --- | --- |
| Development | Synthetic data only | Local engineering and rapid iteration. |
| Preview | Synthetic isolated data only | Pull-request review, visual and end-to-end tests. |
| Staging | Synthetic or formally approved anonymised data only | Production-like integration, performance and restore checks. |
| Production | Real user health data | Restricted operations, monitoring, backups and audited access only. |

### Required pipeline

```text
Local verification
  → pull request checks
  → isolated preview with synthetic data
  → staging approval
  → controlled production release
  → monitoring, audit review and rollback readiness
```

Every pull request must run, as applicable:

1. Formatting, linting, strict type checking and dead-code checks.
2. Secret scanning, dependency review and software-composition analysis.
3. Unit, contract, migration and integration tests.
4. End-to-end browser tests with fictional data.
5. Visual regression at 390, 768, 1024 and 1440 px.
6. Accessibility tests plus manual keyboard/screen-reader review for changed flows.
7. Security tests: authorization, RLS, CSRF, CSP, injection, upload, rate-limit and adversarial AI/RAG cases.
8. Infrastructure-as-code validation and policy scanning.
9. Production build, container/artifact generation and provenance/signing where supported.

### CI/CD protections

- CI never receives production health data, production database credentials or unrestricted AI keys.
- CI must not make paid provider calls by default. Real-provider tests are manual, cost-capped, consented and run against synthetic data unless a separately approved supervised test is required.
- Deploy identities are least-privilege, separated by environment and audited.
- Use database migration gates, feature flags, canary/gradual releases where applicable and a documented rollback/forward-fix plan.
- A critical security, privacy, migration, health-quality or accessibility failure blocks release.

### Observability

- Use traces, metrics and structured redacted logs. Never record prompts, notes, report contents, embeddings, keys or patient identifiers as telemetry.
- Track health-safe operational signals: request latency, error code, queue depth, job duration, source-check pass/fail, token/cost totals, export completion and authorization denials.
- Alert on error spikes, failed jobs, permission denials, unusual export patterns, rate-limit attacks, backup failures, restore failures and security findings.
- Maintain incident response and communication runbooks. Conduct backup/restore drills and authorized external security testing before material releases.

---

## 13. Dependency summary map

| Phase | Core output | Hard upstream dependency | Can run in parallel with |
| --- | --- | --- | --- |
| **0. Product and trust decisions** | Cloud region, privacy model, retention, account model, provider policy, threat model and architecture decision records | Product owner decisions | Figma discovery, synthetic test-fixture design |
| **1. Platform foundation** | Repository, environments, infrastructure as code, secrets, passkeys/MFA, CI gates and safe test data | Phase 0 | Design tokens and component inventory |
| **2. Data core** | PostgreSQL schema, migrations, tenant/profile RLS, audit model, encrypted object storage and backup plan | Identity and data model | UI primitives and accessibility baseline |
| **3. Online memory and graph** | Ingestion, source spans, fact revisions, hybrid search, graph projection, export/import | Data core and authorization | Graph/timeline UX prototypes, evaluation-set authoring |
| **4. Backend and AI gateway** | Versioned APIs, workers, provider adapters, safety checker, jobs, budgets and source verification | Data core + memory model | Frontend components and browser tests |
| **5. Responsive web interface** | Figma tokens, routes, chat, sources, settings, memory review, graph explorer and export screens | Approved Figma/design system | Backend API implementation |
| **6. Integration and reliability** | Full user journeys, error states, cancellation, idempotency, performance tuning and cost visibility | Working frontend + backend | E2E, visual and load test automation |
| **7. QA, privacy and security** | Accessibility review, adversarial evaluation, penetration test, privacy review, migration/restore drill and release evidence | Full integration | Release notes and support runbooks |
| **8. Production release and operations** | Controlled deployment, monitoring, incident response, rollback readiness and owner hand-off | Passing release gates | — |

### Phase rule

Build in this order unless a real dependency requires an approved change. At the end of each phase, provide:

1. What changed, in plain language.
2. Screenshots at the relevant browser widths if UI changed.
3. Tests passed, failed and not run.
4. Privacy/data-sharing impact.
5. Remaining risks, open decisions and cost implications.
6. The next phase, then wait for approval before beginning it.

---

## 14. Release criteria for the first public online version

Do not release until all applicable items are proven:

- Users can sign in securely with passkeys/MFA, manage sessions and recover safely.
- Every direct API and database test proves workspace/project/profile separation.
- The user can review sources, correct a memory, see conflicts and export a complete portable bundle.
- Uploads are private, scanned, quarantined and never executed.
- Every answer with personal facts has checked citations; unsupported claims do not render as facts.
- The graph and embeddings cannot expose data from another profile or workspace.
- Responsive browser flows work at 390, 768, 1024 and 1440 px without critical overflow or inaccessible controls.
- WCAG 2.2 AA checks and manual keyboard tests pass for all critical flows.
- No health content, provider keys or secrets are present in logs, analytics, CI artifacts or source control.
- Restore drill, migration rehearsal, export/import test and incident/rollback rehearsal pass.
- A qualified privacy/legal review has approved the target region, provider contracts and stated compliance claims.
- An independent authorized security assessment has reviewed the release scope and critical findings are resolved or explicitly accepted by the owner.

---

## 15. Owner decisions to confirm before production

Use these recommended defaults if no alternative is approved, but record each final decision.

| Decision | Recommended default |
| --- | --- |
| Cloud provider and region | One approved provider/region with data, backups and logs co-located. |
| First release users | One owner workspace; invite-only sharing later. |
| Authentication | Passkeys first, MFA recovery path, device/session management. |
| Data retention | User-controlled deletion plus documented legal/audit/backup windows. |
| AI providers | Only providers with reviewed data-use terms; server-side gateway; explicit consent and cost control. |
| Memory graph | PostgreSQL-based evidence graph; user-visible only where it adds clarity. |
| Export | On-demand portable Markdown + JSON/JSON-LD bundle; optional encrypted archive. |
| Design system | One chosen system plus Figma source of truth. |
| Production readiness | No compliance claim without legal review; no release without security and restore evidence. |

---

## 16. Standards to review regularly

Use current official guidance as a baseline, and review it at least annually and before any provider, storage or architecture change:

- [OWASP Application Security Verification Standard 5.0.0](https://asvs.owasp.org/)
- [OWASP GenAI LLM Top 10 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/)
- [Web Authentication Level 3](https://www.w3.org/TR/webauthn-3/)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [HL7 FHIR R5](https://hl7.org/fhir/R5/) for optional future health-data interoperability

**Final rule:** Make the system understandable, evidence-backed, secure by design and user-controlled. Do not use “advanced AI,” graphs, cloud infrastructure or automation unless each one measurably improves safety, clarity, speed or reliability.
