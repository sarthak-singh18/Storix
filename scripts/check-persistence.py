"""Snapshot and verify metadata and object bytes across a full local-cluster restart.
python scripts/check-persistence.py snapshot
# Stop and restart the cluster with the same data directories.
python scripts/check-persistence.py verify
"""
import hashlib
import http.cookiejar
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("snapshot", "verify"):
        raise SystemExit("Usage: python scripts/check-persistence.py snapshot|verify")
    base = os.getenv("STORIX_API_URL", "http://localhost:8080") + "/api/v1"
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def get(path, raw=False):
        with opener.open(base + path, timeout=60) as response:
            value = response.read()
            return value if raw else json.loads(value)

    token = get("/auth/session")["csrfToken"]
    body = urllib.parse.urlencode({"username": os.getenv("STORIX_ADMIN_USER", "admin"), "password": os.getenv("STORIX_ADMIN_PASSWORD", "storix-local-admin")}).encode()
    login = urllib.request.Request(base + "/auth/login", body, {"X-CSRF-TOKEN": token, "Content-Type": "application/x-www-form-urlencoded"}, method="POST")
    with opener.open(login, timeout=20):
        pass
    path = pathlib.Path(__file__).resolve().parent.parent / ".local-cluster/persistence-check.json"
    if sys.argv[1] == "snapshot":
        objects = [{"metadata": item["metadata"], "versions": get(f'/objects/{item["metadata"]["id"]}/versions')} for item in get("/objects")]
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps({"objects": objects, "policy": get("/cluster/config"), "events": [e["id"] for e in get("/events?limit=30")]}), encoding="utf-8")
        print(f"Captured {len(objects)} committed objects, historical versions, policy, and persistent event IDs.")
    else:
        saved = json.loads(path.read_text(encoding="utf-8"))
        assert get("/cluster/config") == saved["policy"], "Replication policy changed across restart"
        for item in saved["objects"]:
            metadata = item["metadata"]
            restored = get(f'/objects/{metadata["id"]}/metadata')["metadata"]
            assert restored == metadata, f'Metadata changed for {metadata["id"]}'
            assert get(f'/objects/{metadata["id"]}/versions') == item["versions"], "Version history changed"
            body = get("/objects/" + metadata["id"], raw=True)
            assert hashlib.sha256(body).hexdigest() == metadata["checksum"], "Restored payload checksum mismatch"
        retained = {e["id"] for e in get("/events?limit=2000")}
        assert all(event in retained for event in saved["events"]), "Persistent events were lost"
        print(f'PASS: {len(saved["objects"])} objects, their version histories and checksums, policy, and event history survived a complete process restart.')


if __name__ == "__main__":
    main()
