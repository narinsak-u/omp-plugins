# 09 — Restore Ponytail Instruction Mode on OMP 19

**What to build:** Ponytail Mode Levels, Session Overrides, commands, and Shared Display segment behave correctly on the new host.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] Changing Mode Level affects the intended Agent Session, including off and new-session behavior.
- [ ] Persisted defaults remain compatible and status reflects the active level.
- [ ] With Shared Display enabled, the correct segment appears and is removed on shutdown; without it the mode still works.
