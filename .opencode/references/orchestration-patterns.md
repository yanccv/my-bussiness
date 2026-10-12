# Orchestration Patterns

Rules for how the skills orchestrate work across sessions and agents. Central rule: **the main session orchestrates; personas do not invoke other personas.**

## The Core Rule

**Personas do not invoke other personas.** Orchestration happens from the **main session**, which spawns subagents/subtasks as needed. A persona that (per its skill instructions) would spawn *another* persona is an orchestration anti-pattern — it creates unbounded agent recursion and loss of control.

Consequences:

- Skills that orchestrate (e.g. spawning a fresh-context reviewer, as in `doubt-driven-development`) are designed for the **main-session orchestrator**.
- **Do NOT add such a skill to a persona's `skills:` frontmatter** — the persona would follow its orchestration step and spawn another persona, violating the rule.

## Anti-Patterns

| # | Anti-pattern | Why it's wrong |
|---|---|---|
| A | **Persona-invokes-persona** | Unbounded nesting; a persona following an orchestration skill spawns yet another persona. Forbidden — run orchestration from the main session |
| B | **Nested orchestration from a subagent** | A subagent cannot (and should not) orchestrate its own fresh-context reviewers; it lacks the main session's scope. Surface the need to the main session instead |

## When a Skill Can't Run Nested

If you're applying an orchestration skill from inside a **subagent** context (where nested subagent spawn is prevented):

1. **Preferred:** surface to the user that the skill cannot run nested and let the **main session** handle it.
2. **Last resort only:** use a degraded self-questioning fallback (rewrite the artifact + contract as a fresh self-prompt with a hard mental separator from prior reasoning). This is **not** a fresh-context review — you carry your own context with you — so flag the result as degraded and prefer escalation whenever the user is reachable.

## Operating Rules

- The main session holds the orchestration role: it spawns reviewers, subagents, and parallel work, and reconciles their output.
- Reconcile, don't defer: when a reviewer disagrees, re-read the artifact, classify the finding, then decide — a disagreement is information, not a verdict.
- Cross-model orchestration is an *offer*, not a gate: surface the choice to the user for every interactive doubt cycle; the user decides whether the artifact warrants it.
