# 05 · Employees, departments and leads

[Roadmap](README.md) · [Next phase](06-tasks.md)

**Goal** — Give each studio employee a persistent identity, duties and a desk.

**Depends on** — Phase 03 repositories, Phase 04 office interactions and Phase 04.5 game navigation.

## Deliverables

1. Store employee profiles, appearance, role, specialisation, responsibilities and optional personality. Represent project membership, leads, departments and desk assignment separately so the same person can serve multiple projects.
2. Support adding, editing, reassigning and archiving employees. Provide editable department presets covering production, design, engineering, AI, art, animation, audio, UI/UX, QA, technical art and narrative.
3. Connect the team list and office selection to the same profile view. Display capacity, current assignments, previous work and any separately configured agent connection.
4. Define status rules for available, planning, working, waiting, reviewing, blocked, error and offline. Keep runtime connectivity distinct from planned staffing. Use text alongside colour.

## Exit checks

- [ ] Create eight distinct profiles, assign a lead, move one employee to another department and confirm persistence after restart.
- [ ] Prevent duplicate desk assignments and invalid lead relationships. Keep historical references intact when archiving a profile.
- [ ] Show cross-project commitments without exposing unrelated task details. Creating a virtual employee never starts a model session.
