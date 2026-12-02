# 02 — Restore Settings on OMP 19

**What to build:** The always-loaded /omp-plugins command displays status and runs its settings dialog with modern keyboard, focus, and rendering behavior on OMP 19, even with no optional features enabled.

**Blocked by:** 01 — Decouple Settings from optional feature runtimes

**Status:** ready-for-agent

- [ ] In an isolated OMP 19.4.0 host, status and settings open without missing exports.
- [ ] Apply persists validated changes and emits the existing configuration event; Cancel and Reload leave persisted configuration unchanged.
- [ ] Plugin Lifecycle State remains informational and next-start; status overlays close safely on Enter/Escape.
- [ ] Headless invocation produces a useful result without attempting to mount interactive UI.
