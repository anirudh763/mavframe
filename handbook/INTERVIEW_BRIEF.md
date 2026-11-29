# Interview brief: Mavframe

Rewritten 2026-11-29 against `main`. Every `file:line` below was checked by script when this was written; line
numbers drift, so re-check before quoting one. Measured numbers come from
[bench/2026-11-29-linux-9b7f155.md](bench/2026-11-29-linux-9b7f155.md).

## What it does, in three sentences

Mavframe reads raw bytes and finds MAVLink v1 and v2 frames in them, checking each frame's CRC. It counts every
candidate it rejects and why, so a user can see how much of a capture was damaged and where. The same C99 parser
runs as a command-line tool and, compiled to WebAssembly, inside a browser page that never uploads the capture.

## How the data flows, file by file

1. **Parser state** lives in the caller's struct: `include/mavframe.h:88` declares `mavframe_parser`, a fixed buffer
   sized for the largest frame (`include/mavframe.h:65`, `MAVFRAME_MAX_FRAME`) plus head and tail indexes. One
   instance is 312 bytes on x86-64. There is no `malloc` anywhere in `src/`.
2. **Bytes go in** through `mavframe_feed_byte` (`src/mavframe.c:222`) or the chunked `mavframe_feed`
   (`src/mavframe.c:189`). Each call returns at most one event; `mavframe_poll` (`src/mavframe.c:184`) drains the
   rest.
3. **One decision per step.** `step` (`src/mavframe.c:129`) skips to a start byte (`0xFD` for v2, `0xFE` for v1),
   waits for the header, rejects unsupported v2 flags (`src/mavframe.c:154`) and unknown message IDs
   (`src/mavframe.c:159`), waits for the full frame, then checks the CRC including the per-message CRC_EXTRA byte
   (`src/mavframe.c:163`).
4. **Recovery.** `fail` (`src/mavframe.c:91`) releases only the bad start byte and whatever lies before the next
   start byte, and counts it in `dropped_bytes`. Everything after stays buffered and is examined again, so a valid
   frame that starts inside a damaged one is still found.
5. **CRC_EXTRA table** is generated from the pinned MAVLink XML by `tools/gen_crc_extra.py` into
   `src/mavframe_crc_extra_common.h`; CI regenerates it and fails on any difference.
6. **Command line.** `tools/mavframe-dump.c:26` prints one `key=value` line per frame; `tools/mavframe-dump.c:114`
   prints the counters to stderr. It returns 1 when input cannot be opened (`tools/mavframe-dump.c:84`) and 2 for bad
   arguments (`tools/mavframe-dump.c:76`).
7. **Browser.** `web/wasm/mavframe_wasm.c:95` (`mfw_feed`) feeds bytes to the same parser and writes events to a
   shared buffer. `tools/build_wasm.sh` builds `docs/mavframe.wasm` with a pinned zig; CI rebuilds it and compares
   the bytes. JavaScript in `docs/js/` only attaches timestamps, sequence diagnostics and field names.

## How it is tested

- `tests/test_mavframe.c`: 1,022 C checks, including `test_bytes_after_rescanned_frame`
  (`tests/test_mavframe.c:430`), the regression test for the one parser bug fuzzing found.
- `tests/harness.py:87` builds corrupted streams (bit flips, cuts, holes, garbage); `tests/harness.py:184` explains
  every difference between Mavframe and pymavlink, and `tests/test_differential.py:55` fails on any unexplained one.
- `tests/test_real_capture.py:62` compares against pymavlink's own `.tlog` reader on a real public ArduPilot
  capture: 163,851 frames, identical and in order. `tests/test_real_capture.py:75` shows every skipped byte is a
  `.tlog` timestamp or the cut-off last record.
- `fuzz/fuzz_parse.c:70` and `fuzz/fuzz_wasm_glue.c:74` run under libFuzzer in CI, with ASan and UBSan.

## Three hard questions, with honest answers

**Why not just use pymavlink?** pymavlink is the reference and is used in every test. But it is Python, it allocates,
and it resynchronises differently after damage; on the corrupted test streams it accepts about two thirds of the
frames Mavframe recovers (see the `report.py` section of the bench file). Mavframe is meant to run on a
microcontroller and in a browser with the same behaviour in both.

**Is the browser really the same code?** Yes. `tools/build_wasm.sh` compiles `src/mavframe.c` itself, a test checks
there is no second copy, and CI rebuilds the Wasm and compares it byte for byte with the committed file.

**What would you not claim?** That it has run on a microcontroller (only compiled and sized); that MAVLink 2
signatures are verified (they are carried, not checked); that real radio damage looks like the synthetic model; or
that a correct CRC means correct telemetry.

## A known rough edge

The header comment in `src/mavframe.c:11` says an unknown message ID is reported "after announced frame". The code
(`src/mavframe.c:159`) rejects it as soon as the header is read and resumes at the next start byte, which is what
the tests expect. The comment is out of date. `src/` is frozen unless a failing test proves a defect, so it is left
for a parser change that has one.

## One small change to make yourself

Add a counter for v1 frames to `mavframe_stats` and print it in `tools/mavframe-dump.c:114`. It touches the public
struct, the dump tool, a C test and the Wasm glue, so it shows how a change travels through every host.
