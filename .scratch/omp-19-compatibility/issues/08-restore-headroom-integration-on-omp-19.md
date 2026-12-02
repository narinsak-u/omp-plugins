# 08 — Restore Headroom integration on OMP 19

**What to build:** Headroom commands, External Proxy health, configuration, compression status, and Headroom Savings segment continue working without managing the proxy process.

**Blocked by:** 07 — Restore Shared Display host on OMP 19

**Status:** ready-for-agent

- [ ] Health and status commands distinguish reachable, unavailable, and compression-unavailable proxy states.
- [ ] Headroom Savings update for the current Agent Session and disappear cleanly from Shared Display on teardown.
- [ ] Configuration and optional Proxy Token behavior remain compatible without exposing credentials.
- [ ] Deterministic local proxy scenarios exercise success and error behavior; no private live proxy is required in CI.
