# 12 — Restore on-demand Beads integration on OMP 19

**What to build:** Beads commands, status overlays, and Status Segment work on OMP 19 while preserving the On-demand Beads Workflow.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] A usable Tool Workspace yields the expected task/status view; absent or unready workspaces get distinct results.
- [ ] Merely detecting Beads never creates, mutates, or closes issues.
- [ ] The segment updates and clears on lifecycle changes, and keyboard dismissal does not submit a prompt or abort work.
