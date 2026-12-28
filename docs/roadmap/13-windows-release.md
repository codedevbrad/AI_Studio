# 13 · Testing, optimisation and Windows release

[Roadmap](README.md) · [First phase](01-foundation.md)

**Goal** — Distribute an installable Windows application that preserves user data through upgrades and recovery.

**Depends on** — Validated Phases 01–12 and a record of provider and engine capabilities that can be shipped.

## Deliverables

1. Automate clean dependency installation, static checks, unit and integration tests, production builds and desktop smoke tests. Add end-to-end exercises for the project, task, approval and conversation workflows.
2. Measure startup, memory, frame times, background CPU, large project indexing and event bursts on documented hardware. Set release thresholds from measurements and address regressions.
3. Configure Windows packaging, product metadata, icons, dependency notices and versioning. Verify installer provenance and signing status. Keep credentials and developer data outside release artifacts.
4. Test upgrades with migration backups, interrupted startup, offline use and restore. Publish install, troubleshooting, known limitations, release notes and rollback instructions.

## Exit checks

- [ ] Install on a clean Windows test machine without development tools. Launch, register a disposable project, restart and confirm persistence.
- [ ] Exercise prior-version upgrade, failed migration recovery and uninstall. Preserve game sources and user work.
- [ ] Check keyboard access, display scaling, reduced motion, disabled providers, invalid inputs and production process isolation.
- [ ] Record the tested installer version, checksums, signing status, performance results and outstanding issues before distribution.
