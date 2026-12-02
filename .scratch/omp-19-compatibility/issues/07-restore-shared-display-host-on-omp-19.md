# 07 — Restore Shared Display host on OMP 19

**What to build:** One Display Host composes ordered Status Segments from enabled Display Producers, including late producers and Agent Session transitions, using the modern widget API.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] A selected host loads and displays ordered segments in the interactive OMP 19.4.0 terminal.
- [ ] Snapshot/replay and source-local revisions prevent stale segments when producers load late or sessions change.
- [ ] Absent host leaves producer domain behavior usable without private fallback widgets; teardown removes segments deterministically.
