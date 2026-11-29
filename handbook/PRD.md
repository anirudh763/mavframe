# Mavframe: product requirements

Status: current as of `e31bca6` (2026-11-17), written 2026-11-29 for the four-role plan in [PHASES.md](PHASES.md).

## What it is

Mavframe finds MAVLink v1 and v2 frames in a raw byte stream or `.tlog` capture, checks each frame's CRC, and shows
which bytes belong to which frame and field. One allocation-free C99 parser (`src/mavframe.c`) runs natively, as the
`mavframe-dump` command-line tool, and in the browser through WebAssembly (`docs/mavframe.wasm`).

## Who it is for

- A drone or ground-station developer who has a capture and wants to know whether frames were damaged, dropped or
  misframed, and where.
- An embedded developer who wants a small MAVLink framing library with no heap and no generated headers.
- A reviewer who needs a finding (offset, wire and computed CRC, message) they can attach to a report.

## Problem

MAVLink links drop and corrupt bytes. Most tools decode the frames that survive and silently skip the rest, so a
user cannot tell how much was lost or point to the exact bytes of a bad frame. Reference parsers also differ in how
they resynchronise after corruption, which changes what counts as "found".

## Goals

1. Find every valid frame in a byte stream, one byte at a time, with no heap allocation, and count what was rejected
   and why.
2. Run the same C code in the browser so a capture never leaves the user's machine.
3. Explain each result down to the byte: header fields, payload fields, CRC region, signature presence.
4. Export a finding that names its capture (SHA-256), offset and checks.
5. Back every number in the README and UI with a committed file or a test.

## Non-goals

- Authenticating senders. CRC detects accidental damage only; MAVLink 2 signatures are carried but not verified.
- Validating meaning. A frame with a correct CRC can still carry physically wrong telemetry.
- A hosted capture service, accounts, team features or cloud sync on the public site.
- Running on a microcontroller. The library is written for that use but has not been run on one.

## Requirements

| ID | Requirement | Evidence today |
|---|---|---|
| R1 | Parser finds the same frames as pymavlink on clean input and classifies every difference on corrupted input. | `tests/test_differential.py`, `tests/report.py` |
| R2 | Native and Wasm builds of the same source find the same frames. | `tests/web/test_wasm.mjs`; CI `cmp` of `docs/mavframe.wasm` |
| R3 | No heap allocation in `src/`; sanitizer and fuzz runs stay clean. | CI `sanitizers` and `fuzz` jobs |
| R4 | A first-time visitor can open a capture or run the synthetic demo and reach a finding without an account. | `tests/web/test_routes.mjs`, `test_ui.mjs` (Agent 3 adds a crawl test) |
| R5 | Nothing the user opens is uploaded on the public site; the service worker never caches captures. | `docs/sw.js` allowlist; `test_auxiliary_privacy.mjs` |
| R6 | Interface passes automated WCAG checks (axe in light and dark, keyboard, focus, 44 px targets) at 320, 768 and 1440 px. | browser gate today: axe light/dark (`test_ui.mjs`), targets at 320 and 1440 (`test_routes.mjs`); 768 px added by Agent 3 |
| R7 | Every README and UI number comes from a committed measurement file or test output. | Agent 1 adds `handbook/bench/` |
| R8 | One command builds and runs `mavframe-dump` on the bundled sample from a fresh shell. | Agent 2 |

## Measures of success

- All gates in [AGENTS.md](../AGENTS.md) and all CI jobs green on `main`.
- A real public capture parsed by `mavframe-dump` and by pymavlink, with every difference explained (Agent 1).
- A first visit to the live site reaches a selected finding in one click (Agent 3).
- The live URL loads with zero console errors and runs the synthetic demo at 320, 768 and 1440 px (Agent 4).

## Constraints

- No new dependencies, frameworks, colours or fonts.
- `src/`, `include/`, `web/wasm/` and `docs/mavframe.wasm` stay byte-identical unless a new failing test proves a
  parser defect.
- Any shipped change under `docs/` increments `CACHE` in `docs/sw.js`, with offline readiness and the waiting-worker
  update verified.
