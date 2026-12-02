# 11 — Restore CodeGraph Project Integration on OMP 19

**What to build:** CodeGraph guidance, commands, Project Integration policy, readiness, and Status Segment work without initializing or changing project data implicitly.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] Commands distinguish absent, initialized, suppressed, and Ready Integration states with accurate user-facing guidance.
- [ ] Project policy and visibility remain independent of Plugin Lifecycle State.
- [ ] The segment reflects current readiness and is removed at the Agent Session boundary; headless commands remain useful.
