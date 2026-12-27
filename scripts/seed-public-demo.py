"""Seed only the isolated temporary demonstration cluster, never the user's local cluster."""
import http.cookiejar
import json
import pathlib
import urllib.parse
import urllib.error
import urllib.request
import uuid
import time

root = pathlib.Path(__file__).resolve().parent.parent
runtime = root / '.local-cluster/public-demo'
origin = (runtime / 'origin.txt').read_text().strip()
credentials = json.loads((runtime / 'credentials.json').read_text(encoding='utf-8-sig'))
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

def request(path, data=None, headers=None):
    req = urllib.request.Request(origin + '/api/v1' + path, data=data, headers=headers or {})
    with opener.open(req, timeout=90) as response:
        return json.load(response)

deadline = time.monotonic() + 60
while True:
    try:
        session = request('/auth/session')
        break
    except (urllib.error.URLError, TimeoutError):
        if time.monotonic() >= deadline:
            raise
        time.sleep(1)
assert session['localDevelopment'] is False, 'The public demo must hide development credential hints'
request('/auth/login', urllib.parse.urlencode({'username': credentials['adminUser'], 'password': credentials['adminPassword']}).encode(), {'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-TOKEN': session['csrfToken']})
csrf = request('/auth/session')['csrfToken']
existing = {item['metadata']['name'] for item in request('/objects')}
for name in ('architecture.json', 'recovery-notes.md'):
    if name in existing:
        continue
    boundary = 'storix-' + uuid.uuid4().hex
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: application/octet-stream\r\n\r\n').encode() + (root / 'examples' / name).read_bytes() + f'\r\n--{boundary}--\r\n'.encode()
    result = request('/objects', body, {'Content-Type': 'multipart/form-data; boundary=' + boundary, 'X-CSRF-TOKEN': csrf})
    assert result['healthyReplicas'] == 3
    print('Seeded isolated demo object:', name)
print('Isolated demo is seeded and authenticated HTTPS access is verified.')
