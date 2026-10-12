# Performance Checklist

Detailed performance checklists, cache design, and anti-pattern reference derived from `performance-optimization` (and used by `code-review-and-quality`, `shipping-and-launch`).

## Measure First

- Profile before optimizing — "it's fast on my machine" isn't the user's machine. Profile on representative hardware and networks.
- Any optimization without profiling data to justify it is a red flag.
- If you didn't measure, you don't know. There is no such thing as an "obvious" optimization.

## The Optimize Loop

1. **Baseline** — measure the current state with a fixed budget (wall-clock, sample count, or request count).
2. **Hypothesize** — name the bottleneck specifically.
3. **Change one thing at a time** — three optimizations landed together produce one number you can't attribute. If they must ship together, measure each in isolation first.
4. **Re-measure the way you measured the baseline** — same command, same conditions, same budget. A baseline on a cold cache vs a result on a warm one measures the cache, not your change.
5. **Beat the noise, not just the mean** — repeat and compare the delta against run-to-run variance. A 3% gain inside ±5% variance is not a gain.
6. **Keep or revert, strictly:**

| Result vs. baseline | Action |
|---|---|
| Past threshold, tests green | **Keep** — commit with before/after numbers in the message |
| Within noise (no measurable change) | **Revert** (neutral is a revert, not a keep — you maintain it forever) |
| Worse | **Revert** |
| Improved, but a test went red | **Revert** — a regression wearing a win's clothing |

7. **Log every attempt**, including reverted ones — so a dead idea isn't re-run next quarter.

**Correctness gates the metric.** The suite stays green *and* the number moves. A "win" that drops work the product needed (skipping validation, caching something that must be fresh, removing a load-bearing `await`) is a regression.

## Cache Design

Cache what is **expensive to produce and read far more often than it changes**. Caching an already-cheap call buys nothing and adds a staleness bug.

**Pick the layer deliberately:**

| Layer | Visible to | Use when | Cost |
|---|---|---|---|
| In-process (`Map`, LRU) | One instance | Small, hot, per-instance staleness is acceptable | Each instance drifts; invalidation reaches only one |
| Shared (Redis, Memcached) | All instances | Instances must agree, or value is expensive to recompute | Network hop; another service to run/monitor |
| CDN / edge | Everyone, per URL | Responses are public and identical for a key | Invalidation is hard; assume you can't recall a bad response quickly |

**Key design decides correctness.** Every input that changes the response belongs in the key (tenant, locale, permissions, feature flags). A key that omits the viewer is how one user's data gets served to another.

**Choose one invalidation strategy, not three:**

| Strategy | Trade-off |
|---|---|
| TTL | Simplest; accept staleness up to the TTL, state the window explicitly |
| Event/tag based | Fresh on write, but writers must know the cache topology |
| Versioned keys (`user:42:profile:v7`) | Never invalidate, just stop reading old keys; costs memory until eviction |

**Guard against the stampede.** A hot key expires and every concurrent request misses together, hitting the origin at once — a cache turns into an outage. Serve stale while a single request recomputes (`stale-while-revalidate`), or coalesce concurrent misses behind one in-flight promise so N waiters cause one recompute.

**Negative caching:** cache that a thing does *not* exist (e.g. a 404) under the same staleness discipline where it prevents repeated expensive misses and the staleness is acceptable.

**Do not cache:** anything whose staleness is a correctness bug — balances, permissions, inventory at checkout — or per-user data under a key that doesn't identify the user.

**Write strategies:** consider write-through vs write-behind carefully; pick one and state the durability/consistency trade-off.

## Budgets (Example)

```
JavaScript bundle: < 200KB gzipped (initial load)
CSS:             < 50KB  gzipped
Images:          < 200KB per image (above the fold)
Fonts:           < 100KB total
API response:    < 200ms (p95)
Time to Interactive: < 3.5s on 4G
Lighthouse Performance: ≥ 90
```

Enforce in CI (e.g. `npx bundlesize`, Lighthouse CI `npx lhci autorun`).

## Guard Against Regression

Use two complementary layers when the surface is user-facing:

- **Synthetic CI gate:** catch reproducible regressions before merge with a performance budget. Repeat noisy measurements or compare a median/trend so variance doesn't make the gate flaky.
- **Field monitoring:** alert on a meaningful p75 movement in RUM data; use attributed web-vitals data to locate the cause.

When either guard fires, re-establish a fresh baseline before proposing another fix.

## Red Flags

- Optimization without profiling data
- N+1 query patterns
- An index added without a query plan before and after justify it (and write cost considered)
- A cache key that omits an input the response depends on
- A cache with no stated staleness window and no invalidation strategy
- Connection pool raised without finding what holds connections
- List endpoints without pagination
- Images without dimensions, lazy loading, or responsive sizes
- Bundle size growing without review
- `React.memo`/`useMemo` everywhere
- "Neutral" optimizations kept
- Several optimizations bundled into one measurement
- A "win" that required a test to be changed, skipped, or deleted
- The same failed optimization attempted twice because nobody recorded the first attempt
