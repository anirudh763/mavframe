# Mavframe

Mavframe finds MAVLink frames in a raw byte stream, checks each frame's CRC, and shows which bytes belong to which
frame and field, in a terminal or in your browser.

[![CI](https://github.com/anirudh763/mavframe/actions/workflows/ci.yml/badge.svg)](https://github.com/anirudh763/mavframe/actions)

**Live:** [mavframe.vercel.app](https://mavframe.vercel.app)

## Run the native parser

From the repository root, with CMake and a C compiler installed:

```sh
cmake -S . -B build -DMAVFRAME_WERROR=ON
cmake --build build
ctest --test-dir build --output-on-failure
./build/mavframe-dump docs/sample/sample-flight.tlog
```

The synthetic capture starts with a MAVLink 2 heartbeat at offset `8` (`msgid=0`). The CLI prints a
`key=value` line per accepted frame to standard output and the native parser counters to standard error.
The browser also interprets `.tlog` timestamps and labels CRC failures in the context of each record.
Start at [the C99 parser](src/mavframe.c#L129), then compare [the real-capture test](tests/test_real_capture.py#L62)
and [the generated MAVLink 2 cases](tests/test_differential.py#L31).

![Mavframe Workbench at 1440 px after the synthetic demo, with its first finding, a CRC failure, selected](handbook/assets/workbench-1440.png)

## Problem

MAVLink is the message format that PX4 and ArduPilot drones use to talk to a ground station. Radio links drop
and corrupt bytes. A decoder that only shows the frames that survive does not tell a user how much was lost, or let them point to
the exact bytes of a bad frame. Parsers also differ in how they recover after
damage, which changes what counts as a frame.

## Idea

Use one small parser everywhere. Mavframe's parser is C99, takes one byte at a time, and never allocates memory on
the heap. It reports every frame it accepts and counts every candidate it rejects and why. The same C file is compiled
to WebAssembly and used unchanged in the browser. Both tools use it to identify frame boundaries and check CRCs.
The public site serves static code and samples and analyzes captures in your browser without uploading them.
Exports download to your device. The Share action previews the selected finding or report before handing it to
your device's share sheet or clipboard. A finding can include payload bytes if you opt in.
The separately run [private server mode](handbook/ARCHITECTURE.md#implemented-private-server-mode)
can save a workspace to local SQLite when you explicitly save.

```mermaid
flowchart LR
  subgraph Browser["Your browser: capture processing"]
    B["Capture bytes"] --> P["C99 parser<br/>(src/mavframe.c as Wasm)"]
    P --> E["Frame events"] --> F["Findings"] --> R["Report"]
  end
  S["Static site (docs/)"] -->|"code and samples"| Browser
  C["src/mavframe.c"] --> N["mavframe-dump and libmavframe"]
```

More detail is in [handbook/ARCHITECTURE.md](handbook/ARCHITECTURE.md).

## Try it

In the browser, open the live site and choose **Run synthetic demo**. To serve the same files locally with one
command, run `python3 -m http.server --directory docs --bind 127.0.0.1 3003` and open http://127.0.0.1:3003/.
A plain static server cannot rewrite paths, so reloading `/workbench` there returns 404; go back to `/`.

To run the differential tests after the native build:

```sh
python3 -m pip install -r requirements-dev.txt
python3 -m pytest tests -v
```

The Python tests download one public capture (5.9 MB, checked by SHA-256); set `MAVFRAME_OFFLINE=1` to skip it.
The browser tests and all other gates are listed in [AGENTS.md](AGENTS.md).

## Evidence

All numbers come from one CI run on a GitHub Linux runner:
[handbook/bench/2026-11-29-linux-9b7f155.md](handbook/bench/2026-11-29-linux-9b7f155.md).

- [163,851 frames](handbook/bench/2026-11-29-linux-9b7f155.md#differential-and-real-capture-numbers-testsreportpy)
  found in a real public MAVLink 1 ArduPilot capture, the same frames in the same order as pymavlink's reader.
  Separate generated cases exercise MAVLink 2.
- [342.3 MB/s](handbook/bench/2026-11-29-linux-9b7f155.md#throughput-mavframe-bench) on a clean stream fed in chunks,
  and [76.0 MB/s](handbook/bench/2026-11-29-linux-9b7f155.md#throughput-mavframe-bench) fed one byte at a time.
  Runner hardware varies between runs, so treat these as rough.
- [312 bytes](handbook/bench/2026-11-29-linux-9b7f155.md#code-size) of memory per parser instance.
- [1,022 checks](handbook/bench/2026-11-29-linux-9b7f155.md#native-checks-test_mavframe) in the C unit tests, all passing.

## Design decisions

- Chose one C parser compiled to WebAssembly over a second parser in JavaScript, because two implementations drift
  apart on damaged input; the cost is a WebAssembly build step and a committed binary that CI must rebuild and compare.
- Chose a byte-at-a-time state machine with no heap over a buffer-based decoder, because the same code should fit a
  microcontroller and recover the same way whatever the chunk size; the cost is lower throughput when bytes arrive
  one at a time.
- Chose to report and count rejected candidates over skipping them quietly, because users need to know how much was
  lost; the cost is counters that need explaining, such as `.tlog` timestamp bytes counted as dropped.
- Chose a static site with no server accounts over a hosted service, because captures can be sensitive; the cost is that
  nothing is shared or saved between devices.

More are in [handbook/DECISIONS.md](handbook/DECISIONS.md).

## Limits

- The corruption tests use a synthetic damage model (bit flips, cuts, holes and garbage runs). Real radio damage may
  look different.
- The parser is written for microcontrollers but has never been run on one; only its size has been measured.
- MAVLink 2 signatures are carried and shown, but not verified. A CRC detects accidental damage only; it does not
  prove who sent a frame.
- Frames are checked, not their meaning. A frame with a correct CRC can still carry wrong values.

## Next steps

1. Verify MAVLink 2 signatures when the user supplies the key.
2. Run the parser on a microcontroller and measure it there.
3. Test against captures from real damaged links, not only the synthetic model.

## How this was built

Built by Anirudh Yadav Boosa with AI assistance (Claude and Codex) for design review, code and tests. The same parser, as the
same `mavframe.wasm` bytes, ships inside HashWing ([anirudh763/flightseal](https://github.com/anirudh763/flightseal)).
Plans, measurements and reviews are in the [handbook](handbook/PHASES.md); undeployed ideas are in
[proposals](proposals/).

## License

MIT, see [LICENSE](LICENSE). MAVLink definitions, fonts and icons keep their own licences in
[docs/licenses](docs/licenses/) and [docs/LICENSE-MAVLink.txt](docs/LICENSE-MAVLink.txt). Security reports:
[SECURITY.md](SECURITY.md).
