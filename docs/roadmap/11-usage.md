# 11 · Token usage, limits and budgets

[Roadmap](README.md) · [Next phase](12-codex-conversations.md)

**Goal** — Show what was measured, what was estimated and what remains unknown.

**Depends on** — Phase 08 event identity, Phase 09 provider records and Phase 10 chat-led work history.

## Deliverables

1. Inventory supported data sources. Record plan details, allowance units and reset windows only where explicitly available. Keep subscription limits, run token counts and separately billed API costs in separate fields.
2. Persist usage observations with source, timestamp, units, provider and run identity. Distinguish cumulative counters from deltas. Deduplicate repeated reports and avoid counting cached or nested totals twice.
3. Show per-session, employee, project and period summaries with missing-data indicators. Attribute shared or unlinked usage explicitly. Label estimates with inputs, assumptions and calculation date.
4. Add user-defined budgets, threshold warnings and a usage history view. Separate local budget targets from provider-enforced limits. Show last refresh and stale status.

## Exit checks

- [ ] Reconcile fixtures containing duplicate events, retries, counter resets, absent measurements and timezone boundaries.
- [ ] Verify a percentage allowance stays in its original unit. Missing plan data never produces an invented token balance or cost.
- [ ] Confirm estimates and actuals remain distinguishable in summaries and exports. An unavailable provider leaves other projects usable.
