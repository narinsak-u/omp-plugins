# 04 — Restore Prompt Border composer on OMP 19

**What to build:** Prompt Border users can select their configured border style and layout through one supported composer shape, while retaining the host-owned editor and session commands.

**Blocked by:** 01 — Decouple Settings from optional feature runtimes

**Status:** ready-for-agent

- [ ] Styles and layouts render at different terminal widths without breaking cursor/editing behavior.
- [ ] Slash commands and Session Overrides change the displayed shape and reset at the correct Agent Session boundary.
- [ ] The extension imports and registers with OMP 19.4.0 using public shape/hooks, without custom-editor inheritance or obsolete deep imports.
