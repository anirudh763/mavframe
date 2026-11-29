#!/usr/bin/env python3
"""Print the differential-test numbers quoted in the README.

    python3 tests/report.py
"""
import harness as h
from test_differential import CLEAN_SEED, CORRUPT_SEEDS, FRAMES_PER_STREAM
import test_real_capture as real


def main():
    data, truth = h.clean_stream(h.make_frames(CLEAN_SEED, FRAMES_PER_STREAM))
    mf, _ = h.run_mavframe(data)
    py, _, _ = h.run_pymavlink(data)
    print("clean seed=%d: bytes=%d expected=%d mavframe=%d pymavlink=%d sequences_identical=%s"
          % (CLEAN_SEED, len(data), len(truth), len(mf), len(py), mf == py == truth))
    for seed in CORRUPT_SEEDS:
        frames = h.make_frames(seed, FRAMES_PER_STREAM)
        data, truth, sig, counts = h.corrupted_stream(frames, seed + 100)
        mf, counters = h.run_mavframe(data)
        py, spans, consumed = h.run_pymavlink(data)
        res = h.compare(truth, sig, mf, py, spans, consumed)
        print("corrupted seed=%d: bytes=%d" % (seed, len(data)))
        print("  written:", " ".join("%s=%d" % kv for kv in counts.items()))
        print("  mavframe counters:", " ".join("%s=%d" % kv for kv in counters.items()))
        for name, value in res.items():
            print("  %s=%s" % (name, len(value) if isinstance(value, list) else value))
    path = real.fetch_real_capture.fetch()
    mf, counters = real.mavframe_frames(path)
    py, rejected = real.pymavlink_frames(path)
    keys = [(f["msgid"], f["sysid"], f["compid"], f["seq"], f["payload"]) for f in mf]
    timestamps = len(mf) * real.TLOG_TIMESTAMP
    print("real capture %s sha256=%s: mavframe=%d pymavlink_tlog=%d pymavlink_rejected=%d sequences_identical=%s"
          % (real.fetch_real_capture.URL.rsplit("/", 1)[1], real.fetch_real_capture.SHA256[:16], len(mf), len(py),
             rejected, keys == py))
    print("  mavframe counters:", " ".join("%s=%d" % kv for kv in counters.items()))
    print("  dropped_bytes = %d tlog timestamp bytes + %d bytes of timestamp and cut-off last record"
          % (timestamps, counters["dropped_bytes"] - timestamps))


if __name__ == "__main__":
    main()
