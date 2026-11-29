#!/usr/bin/env python3
"""Download the public real-flight capture used by tests/test_real_capture.py.

    python3 tools/fetch_real_capture.py      # prints the cached path

The file (5,865,472 bytes, ArduPilot, MAVLink v1 .tlog) is not committed. It is
cached in build/real-capture/ and refused unless its SHA-256 matches the pin.
Source and licence: docs/sample/real-flight-provenance.md.
"""
import hashlib
import os
import sys
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_mavlink_xml import tls_context  # noqa: E402

URL = "https://raw.githubusercontent.com/dronekit/dronekit-la-testdata/c7b97dec13ba6d01deda1db53bacf7454ad8ea5f/flight.tlog"
SHA256 = "16c79fedb900a61e9f67bca6133dd49a40a66f6b431e75138c8d9023c9a31523"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "real-capture", "flight.tlog")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def fetch():
    """Return the path of the verified capture, downloading it if needed."""
    if os.path.exists(CACHE):
        with open(CACHE, "rb") as f:
            if sha256(f.read()) == SHA256:
                return CACHE
    with urllib.request.urlopen(URL, context=tls_context(), timeout=120) as response:
        data = response.read()
    if sha256(data) != SHA256:
        raise RuntimeError("%s: sha256 %s, expected %s" % (URL, sha256(data), SHA256))
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE + ".part", "wb") as f:
        f.write(data)
    os.replace(CACHE + ".part", CACHE)
    return CACHE


if __name__ == "__main__":
    print(fetch())
