# JavaScript / TypeScript Testing Patterns

Language-specific illustrations of the principles in `test-driven-development`. The principles transfer to any ecosystem; the syntax and tools here are JS/TS-specific.

## Test Runners & Tools by Level

| Level | Tool | Use for |
|---|---|---|
| Unit | Jest | Fast, isolated pure logic and data transforms |
| Unit/Component | React Testing Library | Test components the way users use them (queries, not internals) |
| Integration | Supertest | Test HTTP APIs end-to-end (with a test DB where needed) |
| E2E | Playwright | Critical user flows in a real browser |

## Jest Basics

```typescript
// Pure logic — small and fast
describe('taskService.createTask', () => {
  it('creates a task with title and default status', async () => {
    const task = await taskService.createTask({ title: 'Buy groceries' });
    expect(task.id).toBeDefined();
    expect(task.title).toBe('Buy groceries');
    expect(task.status).toBe('pending');
  });
});
```

## React Testing Library

Test behavior the way a user experiences it — by accessible role/text, not by component internals.

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

test('toggles a task as complete', async () => {
  render(<TaskList tasks={[{ id: '1', title: 'Buy milk', done: false }]} />);

  const checkbox = screen.getByRole('checkbox', { name: /buy milk/i });
  await userEvent.click(checkbox);

  expect(screen.getByRole('checkbox', { name: /buy milk/i })).toBeChecked();
});
```

Prefer queries by role/label/text over `data-testid` where possible — they verify the UI is accessible as well as correct.

## Supertest (HTTP Integration)

```typescript
import request from 'supertest';
import app from '../app';

describe('POST /api/tasks', () => {
  it('creates a task and persists it', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'Pay rent' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Pay rent');
  });
});
```

## Playwright (E2E)

Limit to critical user flows. Assert on user-visible outcomes, not implementation details.

```typescript
import { test, expect } from '@playwright/test';

test('user completes the checkout flow', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Checkout' }).click();
  await expect(page.getByText('Order confirmed')).toBeVisible();
});
```

## Patterns Across All Levels

1. **Arrange–Act–Assert:** set up the scenario, perform the action, verify the outcome.
2. **Test state, not interactions:** assert the result, not which methods were called internally (interaction-based tests break on refactor even when behavior is unchanged).
3. **One assertion per concept:** each `it` verifies one behavior; name it like a specification.
4. **DAMP over DRY in tests:** each test reads as a complete story. Duplication is acceptable if it makes tests independently understandable.
5. **Prefer real implementations over mocks:** real implementation > fake (in-memory stub of a dependency) > stub (canned data) > mock (verifies calls — use sparingly). Mock only where the real dependency is slow, non-deterministic, or has uncontrollable side effects.
6. **Test your code, not the framework:** don't write tests that verify third-party library behavior.

## Run Commands

Discover the repository's own test setup first (see `test-driven-development`). Common JS/TS commands:

```bash
# Full suite
npm test

# One file
npx jest path/to/foo.test.ts

# One test (name filter)
npx jest -t "creates a task with title"
```
