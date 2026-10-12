# Observability Checklist

The at-a-glance version of the requirements in `observability-and-instrumentation`, including the pre-launch instrumentation gate.

## On-Call Questions First

Before instrumenting, write down the on-call questions for the feature. Every signal you add must map to one of them. If a signal doesn't answer an on-call question, it's noise.

## Logging

- [ ] All log output is **structured (JSON)**, with stable event names
- [ ] A **correlation ID** is on every log line so a single request can be followed across services
- [ ] Every log sink written by more than one entry point carries an **entry-point field**, set where the run starts and propagated with the correlation ID rather than inferred downstream
- [ ] **No secrets, tokens, or unredacted PII** in any log line — spot-check actual output, not just the code
- [ ] Log levels are used appropriately (debug/info/warn/error), with nothing sensitive at debug level

## Metrics (RED)

- [ ] **RED metrics** exist for every new endpoint and every external dependency:
  - **Rate** — requests per second
  - **Errors** — error count/rate per endpoint
  - **Duration** — latency distribution
- [ ] Label sets are **bounded** (no unbounded labels like user IDs or raw URLs on high-cardinality metrics)
- [ ] **Latency is a histogram**; p95/p99 are queryable (track percentiles, not just averages)
- [ ] No average-only latency tracking that hides tail latency

## Tracing

- [ ] A single request can be followed end-to-end in the tracing UI **without broken spans**
- [ ] Every external dependency call is a span with the correlation/correlation ID propagated
- [ ] Long-running work and queues preserve the trace context across the async boundary

## Alerting

- [ ] Every new alert is **symptom-based** (user-facing error rate, latency), not cause-based (CPU, memory) — cause alerts page humans while the real symptom goes unmonitored
- [ ] Every alert has a **runbook link**
- [ ] Every alert was **test-fired once**
- [ ] Alerts map to SLO-tied thresholds, not arbitrary numbers
- [ ] No alerts that fire daily and get acknowledged without action

## Pre-Launch Instrumentation Gate

Before shipping a feature:

- [ ] The on-call questions are written down and each signal maps to one
- [ ] A feature's health can be verified from telemetry alone — not "it works on my machine"
- [ ] An **induced failure in staging was located via telemetry alone**, without reading the source

## Red Flags

- "It works on my machine" as the only evidence a production feature is healthy
- Averages with no percentiles
- Alerts that fire daily and are acked without action
- Secrets, tokens, or full request bodies appearing in logs
- Health that can only be verified by reading the source, never the telemetry
