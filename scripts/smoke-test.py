"""Exercise a running multi-process Storix cluster using only Python's standard library.
Run: python scripts/smoke-test.py [--base http://localhost:8080] [--keep]
Only objects created by this invocation are tombstoned during cleanup.
"""
import argparse
import hashlib
import http.cookiejar
import json
import os
import pathlib
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://localhost:8080")
    parser.add_argument("--keep", action="store_true", help="Keep uploaded example objects for console inspection")
    args = parser.parse_args()
    base = args.base.rstrip("/") + "/api/v1"
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    csrf = ""
    created = []

    def request(path, method="GET", body=None, headers=None, expect=200, raw=False):
        h = dict(headers or {})
        if method != "GET":
            h["X-CSRF-TOKEN"] = csrf
        if isinstance(body, dict):
            body = json.dumps(body).encode()
            h["Content-Type"] = "application/json"
        req = urllib.request.Request(base + path, body, h, method=method)
        try:
            response = opener.open(req, timeout=120)
        except urllib.error.HTTPError as error:
            response = error
        result = response.read()
        assert response.status == expect, f"{method} {path}: expected {expect}, received {response.status}: {result[:500]!r}"
        if raw:
            return result, response.headers
        return json.loads(result) if result else None

    csrf = request("/auth/session")["csrfToken"]
    form = urllib.parse.urlencode({"username": os.getenv("STORIX_ADMIN_USER", "admin"), "password": os.getenv("STORIX_ADMIN_PASSWORD", "storix-local-admin")}).encode()
    request("/auth/login", "POST", form, {"Content-Type": "application/x-www-form-urlencoded"})
    csrf = request("/auth/session")["csrfToken"]
    original_policy = request("/cluster/config")

    def upload(name, data, object_id=None, version=None, expected=201):
        boundary = "storix-" + uuid.uuid4().hex
        payload = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: application/octet-stream\r\n\r\n').encode() + data + f"\r\n--{boundary}--\r\n".encode()
        headers = {"Content-Type": "multipart/form-data; boundary=" + boundary}
        if version is not None:
            headers["If-Match"] = f'"{version}"'
        return request("/objects" + ("/" + object_id if object_id else ""), "PUT" if object_id else "POST", payload, headers, expected)

    try:
        overview = request("/cluster/overview")
        assert overview["activeNodes"] >= 4, "Start at least four healthy nodes before the smoke test"
        request("/cluster/config", "PUT", {"n": 3, "w": 2, "r": 2})
        root = pathlib.Path(__file__).resolve().parent.parent
        payload = (root / "examples/recovery-notes.md").read_bytes()
        obj = upload("recovery-notes.md", payload)
        object_id = obj["metadata"]["id"]
        created.append(object_id)
        assert len(obj["replicas"]) == 3
        result, headers = request("/objects/" + object_id, raw=True)
        assert result == payload
        assert headers["X-Storix-Checksum"] == hashlib.sha256(payload).hexdigest()
        print("PASS: authenticated upload, three independent replicas, verified download")

        failed = obj["owners"][0]
        request(f"/nodes/{failed}/stop", "POST")
        obj = upload("recovery-notes.md", payload, object_id, 1, 200)
        assert any(r["hintTarget"] == failed for r in obj["replicas"])
        assert request("/objects/" + object_id, raw=True)[0] == payload
        print("PASS: stopped owner, quorum write, durable fallback hint, degraded read")

        corrupt = next(r["nodeId"] for r in obj["replicas"] if r["state"] == "VERIFIED" and not r["hintTarget"])
        request("/admin/simulations/corruption", "POST", {"nodeId": corrupt, "objectId": object_id})
        assert request("/objects/" + object_id, raw=True)[0] == payload
        trail = request("/events?limit=500")
        assert any(e["type"] == "CORRUPTION_DETECTED" and e["objectId"] == object_id for e in trail)
        assert any(e["type"] == "REPLICA_REPAIRED" and e["objectId"] == object_id for e in trail)
        print("PASS: real disk corruption rejected and automatically repaired during read")

        request("/admin/simulations/recover", "POST", {"nodeId": failed})
        replicas = request(f"/objects/{object_id}/replicas")
        assert len(replicas) == 3 and all(r["hintTarget"] is None for r in replicas)
        assert any(e["type"] == "HINT_REPLAYED" and e["objectId"] == object_id for e in request("/events?limit=500"))
        print("PASS: node recovery, hint delivery, verified owner placement")

        request("/cluster/config", "PUT", {"n": 3, "w": 3, "r": 1})
        nodes = request("/nodes")
        for node in nodes[:2]:
            request(f'/nodes/{node["id"]}/stop', "POST")
        before = len(request("/objects"))
        upload("must-not-commit.txt", b"insufficient quorum", expected=503)
        assert len(request("/objects")) == before
        print("PASS: insufficient quorum returns 503 with no committed object")
        request("/admin/simulations/recover", "POST")
        request("/cluster/config", "PUT", {"n": 3, "w": 2, "r": 2})

        extra = upload("architecture.json", (root / "examples/architecture.json").read_bytes())
        created.append(extra["metadata"]["id"])
        extra_id = extra["metadata"]["id"]
        request("/admin/simulations/corruption", "POST", {"nodeId": extra["owners"][0], "objectId": extra_id})
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            history = request("/events?limit=500")
            if any(e["type"] == "REPLICA_REPAIRED" and e["objectId"] == extra_id for e in history):
                break
            time.sleep(1)
        else:
            raise AssertionError("Background reconciliation did not repair the corrupt replica within 45 seconds")
        assert request("/objects/" + extra_id, raw=True)[0] == (root / "examples/architecture.json").read_bytes()
        print("PASS: scheduled background verification detected and repaired corruption without a manual scrub or read")
    finally:
        try:
            request("/admin/simulations/recover", "POST")
            request("/cluster/config", "PUT", original_policy)
            if not args.keep:
                for object_id in created:
                    metadata = request(f"/objects/{object_id}/metadata")["metadata"]
                    if not metadata["deleted"]:
                        request("/objects/" + object_id, "DELETE", headers={"If-Match": f'"{metadata["version"]}"'})
        except Exception as error:
            print("Cleanup requires attention:", error)
    print("Smoke test complete.")


if __name__ == "__main__":
    main()
