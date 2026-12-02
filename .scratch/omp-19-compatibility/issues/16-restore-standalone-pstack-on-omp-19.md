# 16 — Restore standalone pstack on OMP 19

**What to build:** The separately installed pstack extension keeps its commands, model roles, Activation, guards, subagents, and Shared Display integration without displacing the root plugin.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] pstack loads as its own extension beside the root plugin in an isolated OMP 19 host.
- [ ] Commands, Agent Session Activation, model-role choices, and subagent safety gates retain observable behavior.
- [ ] Its Status Segment appears through Shared Display and clears on teardown; standalone use remains functional without the host.
