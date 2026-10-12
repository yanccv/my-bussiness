# Definition of Done

The project-wide bar that **every** change must clear before it counts as done, regardless of which skill or task is active. Per-skill verification is the local check; the Definition of Done is the standing gate that complements (never replaces) a task's acceptance criteria.

## The Bar

A change is done only when all of the following hold:

- [ ] **Tests pass** — the full suite passes, run with the repository's own test command. New behavior has a corresponding test.
- [ ] **No regressions** — existing behavior still works; the change did not break anything that worked before.
- [ ] **Behavior verified at runtime** — "seems right" is not sufficient. There is evidence: passing tests, clean build output, or runtime data.
- [ ] **Docs updated** — anything the user or future agents depend on is reflected in the relevant documentation.

## Relationship to Acceptance Criteria

- **Acceptance criteria are per-task.** They answer "did we build the right thing?" for a specific piece of work.
- **The Definition of Done is project-wide.** It is the standing bar every task clears before it counts as done, and it applies to every increment regardless of skill.
- The Definition of Done sits on top of a task's acceptance criteria; both must be satisfied. It is the final gate applied before declaring a task done or ready to merge.

## When to Apply

Apply the Definition of Done:

- At the end of each increment, before declaring the task done.
- Before a review or merge.
- Before shipping/launching.
- Whenever a skill's own verification completes, as the project-wide final gate on top of it.

## Key Distinctions

- This is not a substitute for a task's specific verification steps — it is the shared standard every change clears *in addition* to them.
- A task is not done just because its acceptance criteria are met; the Definition of Done (tests, no regressions, runtime-verified, docs) must also be green.
