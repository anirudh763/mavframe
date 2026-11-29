"""mavframe-dump and pymavlink on a real public capture.

The capture is a 5.9 MB ArduPilot MAVLink v1 .tlog (see
docs/sample/real-flight-provenance.md), fetched and SHA-256 checked by
tools/fetch_real_capture.py, not committed. The reference is pymavlink's own
.tlog reader (mavutil, ardupilotmega dialect), which strips the 8-byte
timestamp before each record. mavframe-dump reads the raw file, so it must
skip those timestamps itself.

Set MAVFRAME_OFFLINE=1 to skip when there is no network; CI never sets it.
"""
import os
import subprocess
import sys

import pytest

import harness as h

sys.path.insert(0, os.path.join(h.ROOT, "tools"))
import fetch_real_capture  # noqa: E402

TLOG_TIMESTAMP = 8


@pytest.fixture(scope="module")
def capture():
    if os.environ.get("MAVFRAME_OFFLINE") == "1":
        pytest.skip("MAVFRAME_OFFLINE=1")
    path = fetch_real_capture.fetch()
    with open(path, "rb") as f:
        return path, f.read()


def mavframe_frames(path):
    proc = subprocess.run([h.DUMP, path], capture_output=True, check=True)
    frames = []
    for line in proc.stdout.decode().splitlines():
        kv = dict(item.split("=", 1) for item in line.split())
        frames.append({k: kv[k] if k == "payload" else int(kv[k]) for k in
                       ("off", "version", "msgid", "sysid", "compid", "seq", "len", "payload")})
    counters = {k: int(v) for k, v in (item.split("=") for item in proc.stderr.decode().split())}
    return frames, counters


def pymavlink_frames(path):
    from pymavlink import mavutil
    conn = mavutil.mavlink_connection(path, dialect="ardupilotmega", robust_parsing=True)
    frames, rejected = [], 0
    while True:
        m = conn.recv_msg()
        if m is None:
            return frames, rejected
        if m.get_type() == "BAD_DATA" or m.get_type().startswith("UNKNOWN"):
            rejected += 1
            continue
        raw = bytes(m.get_msgbuf())
        assert raw[0] == 0xFE, "expected MAVLink v1 only"
        frames.append((raw[5], raw[3], raw[4], raw[2], raw[6:6 + raw[1]].hex()))


def test_same_frames_as_pymavlink_tlog_reader(capture):
    path, _ = capture
    mf, _ = mavframe_frames(path)
    py, rejected = pymavlink_frames(path)
    assert rejected == 0
    assert len(py) == 163851
    keys = [(f["msgid"], f["sysid"], f["compid"], f["seq"], f["payload"]) for f in mf]
    first_diff = next((i for i, (a, b) in enumerate(zip(keys, py)) if a != b), None)
    assert first_diff is None, "frame %d differs: %r vs %r" % (first_diff, keys[first_diff], py[first_diff])
    assert len(keys) == len(py)
    assert {f["version"] for f in mf} == {1}


def test_every_skipped_byte_is_a_timestamp_or_the_truncated_last_record(capture):
    """Explains mavframe's counters: dropped_bytes, bad_crc and bad_flags come
    only from tlog timestamps and a cut-off final record, never from a frame."""
    path, data = capture
    mf, counters = mavframe_frames(path)
    pos = 0
    for f in mf:
        assert f["off"] - pos == TLOG_TIMESTAMP, "gap before frame at %d" % f["off"]
        pos = f["off"] + 8 + f["len"]
    tail = data[pos:]
    # Last record: a timestamp, then a v1 header announcing more payload than remains.
    assert tail[TLOG_TIMESTAMP] == 0xFE
    assert len(tail) - TLOG_TIMESTAMP < 8 + tail[TLOG_TIMESTAMP + 1]
    assert counters["bytes"] == len(data) == 5865472
    assert counters["frames"] == len(mf)
    assert counters["dropped_bytes"] == len(mf) * TLOG_TIMESTAMP + len(tail)
    # Candidate headers rejected for CRC or flags can only have started in
    # those skipped bytes; record the counts so a change is noticed.
    assert (counters["bad_crc"], counters["bad_flags"], counters["unknown_msgid"]) == (1114, 1265, 197)
