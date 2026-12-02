# 18 — Gate and document OMP 19 compatibility

**What to build:** Maintainers and upgrade users can rely on required minimum-and-latest CI gates and documentation of the supported host version and approved behavior differences.

**Blocked by:** 17 — Exercise complete OMP 19 installation and TTY behavior

**Status:** ready-for-agent

- [ ] Frozen Bun install, workspace checks, focused regressions, isolated loading, and real TTY smoke gate 19.4.0 and latest stable in CI.
- [ ] The README states 19.4.0 as the minimum; only individually approved user-visible differences are documented.
- [ ] A passing typecheck, install, or doctor alone cannot mark the migration complete; no unapproved feature loss remains.
