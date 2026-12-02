# 01 — Decouple Settings from optional feature runtimes

**What to build:** A user can open Settings without Prompt Border, Ponytail, or Caveman installed; selecting an Instruction Mode does not initialize Prompt Border. Pure feature metadata remains available while Root Plugin Configuration and migrations retain their existing behavior.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Settings loads and reads configuration with each optional feature absent, without importing its extension entry point.
- [ ] Ponytail/Caveman selection does not load Prompt Border or create its assets.
- [ ] Valid legacy sections migrate without losing unknown keys; invalid root configuration is left untouched.
