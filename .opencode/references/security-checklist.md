# Security Checklist

Detailed security checklists and pre-commit verification steps derived from `security-and-hardening` (and used by `code-review-and-quality`, `shipping-and-launch`).

## OWASP Top 10 — Quick Reference (2021)

Prevention patterns, not a ranking. Full defensive patterns and code live in `security-and-hardening`.

| # | Category | Prevention summary |
|---|---|---|
| 1 | Broken Access Control | Check authorization (not just authentication) on every endpoint; users only touch their own resources; admin actions verify role |
| 2 | Cryptographic Failures | No secrets in code; sensitive data encrypted at rest/in transit; session cookies httpOnly, secure, sameSite |
| 3 | Injection | Parameterized queries for SQL; never concatenate user input into queries, shell, or markup |
| 4 | Insecure Design | Threat-model new surfaces; minimize trusted input; validate every boundary |
| 5 | Security Misconfiguration | Security headers (CSP, HSTS), CORS restricted to known origins, no debug default creds, errors don't expose internals |
| 6 | Vulnerable and Outdated Components | Audit dependencies; one authoritative lockfile; review new deps (ownership, provenance, age) |
| 7 | Identification and Authentication Failures | Password hashing (bcrypt/scrypt/argon2, salt ≥ 12); rate-limit login; expire reset tokens; no client-side auth as a boundary |
| 8 | Software and Data Integrity Failures | Supply-chain controls; verify CI; immutable installs; block dependency install scripts unless approved |
| 9 | Security Logging and Monitoring Failures | Structured, symptom-based alerting; detect and respond, not just log |
| 10 | Server-Side Request Forgery (SSRF) | Allowlist scheme + host; reject if ANY resolved IP is private/reserved (e.g. 169.254.169.254); forbid redirects; pin IP for high-risk surfaces |

## Security Review Checklist

### Authentication
- [ ] Passwords hashed with bcrypt/scrypt/argon2 (salt rounds ≥ 12)
- [ ] Session tokens are httpOnly, secure, sameSite
- [ ] Login has rate limiting
- [ ] Password reset tokens expire

### Authorization
- [ ] Every endpoint checks user permissions (not just authentication)
- [ ] Users can only access their own resources
- [ ] Admin actions require admin role verification

### Input
- [ ] All user input validated at the boundary (schema validation)
- [ ] SQL queries are parameterized
- [ ] HTML output is encoded/escaped (or sanitized via a trusted library if it MUST render HTML)
- [ ] Server-side URL fetches are allowlisted — no SSRF to internal services (resolve ALL records; a single private/reserved address fails the check; forbid redirects)
- [ ] Delete/move/overwrite targets built from data are checked against an **allowlisted root** (compare after resolving symlinks, never on the raw string); the target is **at least one level below** that root (a root is never the target); and it carries **evidence it is yours**, read *before* the operation — otherwise "absent" and "not mine" are indistinguishable

### Data & Privacy
- [ ] No secrets in code or version control
- [ ] Sensitive fields excluded from API responses
- [ ] PII encrypted at rest (if applicable)
- [ ] Personal data is classified and collected against a stated purpose, minimized ("might need it later" is breach scope, not a purpose)
- [ ] Personal data has a retention limit (TTL) and a working deletion path — including backups, caches, search indexes, and analytics copies
- [ ] Export/delete (data-subject) requests supported where required; third-party sharing has auditable consent

### Infrastructure
- [ ] Security headers configured (CSP, HSTS, etc.)
- [ ] CORS restricted to known origins (no `*`)
- [ ] Dependencies audited for vulnerabilities
- [ ] Error messages don't expose internals or stack traces

### Supply Chain
- [ ] One authoritative lockfile committed; CI uses that manager's frozen/immutable install
- [ ] Native audit triaged by reachability and fix risk; dependency install scripts blocked unless explicitly approved
- [ ] New dependencies reviewed (ownership, provenance, release age, transitive graph)

### AI / LLM (if used)
- [ ] Model output treated as untrusted input (never passed to eval/SQL/innerHTML/shell without validation + encoding)
- [ ] Secrets and other users' data kept out of prompts and context
- [ ] Tool/agent permissions scoped; destructive or irreversible actions require confirmation
- [ ] Consumption bounded (token caps, rate limits, loop/recursion depth) to prevent unbounded cost
- [ ] RAG: vector store treated as a trust boundary, embeddings partitioned per tenant

## Destructive-Call Rule (Recap)

Before a destructive call (delete/move/overwrite) whose target comes from a payload, config, or another process's command line, require **all three**:
1. The resolved target sits under an **allowlisted root** (compare *after* resolving symlinks, never on the raw string);
2. It is **at least one level below** that root, so a root is never itself the target;
3. It carries **evidence that it is yours**, read *before* the operation and before any teardown that removes it.

On refusal, **log the rejected target and stop** — a cleanup that falls back to a broader default path is the failure this guards against.

## Pre-Commit Verification

Before committing:
- [ ] No secrets, tokens, or private keys in the diff or commit history
- [ ] No sensitive data logged
- [ ] All new endpoints have auth/authorization checks
- [ ] No wildcard CORS or `eval()`/`innerHTML` with user data
- [ ] New dependencies audited and reviewed
- [ ] The security checklist above is green for the changed surface
