#!/bin/sh
# Re-measure throughput (bench/bench.c) and the differential numbers
# (tests/report.py) and write them, with the machine and toolchain, to
# handbook/bench/<date>-<os>-<sha>.md. Run from the repository root:
#     sh tools/measure.sh            # prints the file it wrote
# Committed results come from the CI "measure" job on ubuntu-latest.
set -eu
CC=${CC:-cc}
BUILD=${BUILD:-build-measure}
PY=${PYTHON:-python3}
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

if [ -r /proc/cpuinfo ]; then
  cpu=$(sed -n 's/^model name[[:space:]]*: //p' /proc/cpuinfo | head -1)
  cores=$(nproc)
else
  cpu=$(sysctl -n machdep.cpu.brand_string)
  cores=$(sysctl -n hw.ncpu)
fi

mkdir -p handbook/bench
{
  echo "# Measurement $date, $os, commit $sha"
  echo
  echo "Written by \`tools/measure.sh\`. Single thread, median of 11 repetitions of 20 passes."
  echo
  echo "- Commit: $(git rev-parse HEAD) ($(git log -1 --format=%cI))"
  echo "- Measured: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "- CPU: $cpu; logical cores: $cores"
  echo "- OS: $(uname -srm)"
  echo "- C compiler: $("$CC" --version | head -1); build type Release (-O2)"
  echo "- CMake: $(cmake --version | head -1)"
  echo "- Python: $("$PY" --version 2>&1); pymavlink $("$PY" -c 'import pymavlink; print(pymavlink.__version__)')"
  [ -n "${GITHUB_RUN_ID:-}" ] && echo "- CI run: ${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/$GITHUB_RUN_ID"
  echo
  echo "## Throughput (\`mavframe-bench\`)"
  echo
  echo '```'
  for s in clean corrupt worst; do
    echo "$s.bin: $(wc -c < "$work/$s.bin" | tr -d ' ') bytes"
    "$BUILD/mavframe-bench" "$work/$s.bin"
  done
  echo '```'
  echo
  echo "## Differential numbers (\`tests/report.py\`)"
  echo
  echo '```'
  (cd tests && MAVFRAME_DUMP="$BUILD/mavframe-dump" "$PY" report.py)
  echo '```'
  echo
  echo "## Native checks (\`test_mavframe\`)"
  echo
  echo '```'
  "$BUILD/test_mavframe" | tail -1
  echo '```'
} > "$out"
echo "$out"
