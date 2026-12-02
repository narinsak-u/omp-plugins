# 14 — Restore process monitor safety on OMP 19

**What to build:** The /procs dashboard shows Leftover Processes and Stop Candidates and requires the existing explicit confirmation before termination.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] The dashboard distinguishes a Stop Candidate from a Kept Process and works across Agent Session boundaries.
- [ ] Cancel or rejection never terminates a process; acceptance terminates only the selected eligible process.
- [ ] Interactive keyboard/focus behavior and headless status are usable; the segment clears on shutdown.
