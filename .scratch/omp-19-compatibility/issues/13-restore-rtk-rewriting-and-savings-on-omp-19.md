# 13 — Restore RTK rewriting and savings on OMP 19

**What to build:** RTK rewrites eligible shell calls safely and reports RTK Savings for the correct Agent Session.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] Eligible and ineligible command scenarios preserve exit semantics and output; failures do not trigger unsafe rewrites.
- [ ] RTK Savings reflect only the current Agent Session and display through the host without duplicate widgets.
- [ ] External CLI unavailability is reported without breaking ordinary shell commands.
