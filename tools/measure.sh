#!/bin/sh
# Re-measure throughput (bench/bench.c), code size and the differential
# numbers (tests/report.py) and write them, with the machine and toolchain,
# to handbook/bench/<date>-<os>-<sha>.md. Run from a clean checkout:
#     sh tools/measure.sh            # prints the file it wrote
# Committed results come from the CI "Measure" job on ubuntu-latest.
# tests/report.py downloads the pinned real capture (network required).
set -eu
CC=${CC:-cc}
BUILD=${BUILD:-build-measure}
PY=${PYTHON:-python3}
if ! git diff --quiet HEAD --; then
  echo "measure.sh: uncommitted changes; the recorded SHA would not match what was measured" >&2
  exit 1
fi
sha=$(git rev-parse --short=7 HEAD)
date=$(date -u +%Y-%m-%d)
os=$(uname -s | tr '[:upper:]' '[:lower:]')
out=handbook/bench/$date-$os-$sha.md
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

cmake -S . -B "$BUILD" -DCMAKE_C_COMPILER="$CC" -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$BUILD" >/dev/null
BUILD=$(cd "$BUILD" && pwd)
"$PY" bench/gen_stream.py clean 50000 "$work/clean.bin" >/dev/null
"$PY" bench/gen_stream.py corrupt 50000 "$work/corrupt.bin" >/dev/null
"$PY" -c "import sys; sys.stdout.buffer.write(bytes([0xFD,0xFF,0,0,0,1,1,0,0,0])*300000)" > "$work/worst.bin"

# Each step writes to a file first so a failing command stops the script
# (sh has no pipefail) and no partial result lands in handbook/bench/.
for s in clean corrupt worst; do
  { echo "$s.bin: $(wc -c < "$work/$s.bin" | tr -d ' ') bytes"; "$BUILD/mavframe-bench" "$work/$s.bin"; } > "$work/bench-$s.txt"
done
(cd tests && MAVFRAME_DUMP="$BUILD/mavframe-dump" "$PY" report.py) > "$work/report.txt"
"$BUILD/test_mavframe" > "$work/checks.txt"

# Code size of the parser object, and one parser instance, on the host.
"$CC" -std=c99 -Os -Iinclude -c src/mavframe.c -o "$work/mavframe.o"
size "$work/mavframe.o" > "$work/size.txt"
printf '#include <stdio.h>\n#include "mavframe.h"\nint main(void){printf("%%u\\n",(unsigned)sizeof(mavframe_parser));return 0;}\n' > "$work/sz.c"
"$CC" -std=c99 -Iinclude "$work/sz.c" -o "$work/sz"
"$work/sz" > "$work/sizeof.txt"
if command -v arm-none-eabi-gcc >/dev/null 2>&1; then
  arm-none-eabi-gcc -std=c99 -Os -mcpu=cortex-m3 -mthumb -Iinclude -c src/mavframe.c -o "$work/arm.o"
  { arm-none-eabi-gcc --version | head -1; arm-none-eabi-size -A "$work/arm.o"; } > "$work/arm.txt"
else
  echo "not measured: arm-none-eabi-gcc is not installed on this machine" > "$work/arm.txt"
fi

if [ -r /proc/cpuinfo ]; then
  cpu=$(sed -n 's/^model name[[:space:]]*: //p' /proc/cpuinfo | head -1)
  cores=$(nproc)
else
  cpu=$(sysctl -n machdep.cpu.brand_string)
  cores=$(sysctl -n hw.ncpu)
fi
cc_version=$("$CC" --version | head -1)
cmake_version=$(cmake --version | head -1)
py_version=$("$PY" --version 2>&1)
pymavlink_version=$("$PY" -c 'import pymavlink; print(pymavlink.__version__)')

{
  echo "# Measurement $date, $os, commit $sha"
  echo
  echo "Written by \`tools/measure.sh\`. Single thread, median of 11 repetitions of 20 passes."
  echo
  echo "- Commit: $(git rev-parse HEAD) ($(git log -1 --format=%cI))"
  echo "- Measured: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "- CPU: $cpu; logical cores: $cores"
  echo "- OS: $(uname -srm)"
  echo "- C compiler: $cc_version; build type Release (-O2)"
  echo "- CMake: $cmake_version"
  echo "- Python: $py_version; pymavlink $pymavlink_version"
  if [ -n "${GITHUB_RUN_ID:-}" ]; then
    echo "- CI run: ${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/$GITHUB_RUN_ID (${GITHUB_EVENT_NAME:-})"
  fi
  echo
  echo "## Throughput (\`mavframe-bench\`)"
  echo
  echo '```'
  cat "$work/bench-clean.txt" "$work/bench-corrupt.txt" "$work/bench-worst.txt"
  echo '```'
  echo
  echo "## Differential and real-capture numbers (\`tests/report.py\`)"
  echo
  echo '```'
  cat "$work/report.txt"
  echo '```'
  echo
  echo "## Native checks (\`test_mavframe\`)"
  echo
  echo '```'
  tail -1 "$work/checks.txt"
  echo '```'
  echo
  echo "## Code size"
  echo
  echo "Host, \`$CC -std=c99 -Os -c src/mavframe.c\`, then \`size\`; one parser instance is \`sizeof(mavframe_parser)\`:"
  echo
  echo '```'
  cat "$work/size.txt"
  echo "sizeof(mavframe_parser) = $(cat "$work/sizeof.txt") bytes"
  echo '```'
  echo
  echo "ARM Cortex-M3 (\`arm-none-eabi-gcc -Os -mcpu=cortex-m3 -mthumb\`):"
  echo
  echo '```'
  cat "$work/arm.txt"
  echo '```'
} > "$work/result.md"
mkdir -p handbook/bench
mv "$work/result.md" "$out"
echo "$out"
