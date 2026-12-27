"""Prepare/upload-manifest support for an already built static Vercel release.
No runtime credentials or object data are included. This works without a Vercel/GitHub login connection.
"""
import argparse
import base64
import hashlib
import json
import pathlib
import shutil
import urllib.parse

root = pathlib.Path(__file__).resolve().parent.parent
runtime = root / '.local-cluster/public-demo'
release = runtime / 'vercel-release'
manifest_file = runtime / 'vercel-files.json'
parser = argparse.ArgumentParser()
parser.add_argument('--prepare', action='store_true')
parser.add_argument('--file', type=int)
parser.add_argument('--offset', type=int, default=0)
parser.add_argument('--length', type=int)
args = parser.parse_args()

if args.prepare:
    origin = (runtime / 'origin.txt').read_text().strip()
    url = urllib.parse.urlparse(origin)
    if url.scheme != 'https' or not url.hostname or not url.hostname.endswith('.trycloudflare.com') or url.username or url.password or url.path not in ('', '/'):
        raise SystemExit('Expected the actual HTTPS quick-tunnel origin created by the isolated demo launcher.')
    static = root / 'frontend/dist'
    if not (static / 'index.html').is_file():
        raise SystemExit('Build the frontend first.')
    release.mkdir(parents=True, exist_ok=True)
    files = []
    for source in sorted(static.rglob('*')):
        if not source.is_file():
            continue
        relative = source.relative_to(static)
        destination = release / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        files.append(relative.as_posix())
    config = {
        '$schema': 'https://openapi.vercel.sh/vercel.json',
        'version': 2,
        'framework': None,
        'buildCommand': '',
        'installCommand': '',
        'outputDirectory': '.',
        'routes': [
            {'src': '/api(/.*)?', 'dest': origin + '/api$1', 'headers': {'Cache-Control': 'private, no-store'}},
            {'src': '/internal(/.*)?', 'status': 404, 'dest': '/404.html'},
            {'src': '/assets/(.*)', 'headers': {'Cache-Control': 'public, max-age=31536000, immutable'}, 'continue': True},
            {'src': '/(.*)', 'headers': {'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin'}, 'continue': True},
            {'handle': 'filesystem'},
            {'src': '/(.*)', 'dest': '/index.html'},
        ],
    }
    (release / 'vercel.json').write_text(json.dumps(config, indent=2), encoding='utf-8')
    (release / '404.html').write_text('<!doctype html><title>Not found</title><h1>Not found</h1>', encoding='utf-8')
    files.extend(['vercel.json', '404.html'])
    manifest = []
    for index, name in enumerate(files):
        data = (release / name).read_bytes()
        manifest.append({'index': index, 'file': name, 'sha': hashlib.sha1(data).hexdigest(), 'size': len(data)})
    manifest_file.write_text(json.dumps(manifest), encoding='utf-8')
    print(json.dumps({'files': manifest, 'bytes': sum(item['size'] for item in manifest)}))
elif args.file is not None:
    manifest = json.loads(manifest_file.read_text(encoding='utf-8'))
    entry = manifest[args.file]
    source = (release / entry['file']).resolve()
    if not source.is_relative_to(release.resolve()):
        raise SystemExit('Invalid release file path')
    encoded = base64.b64encode(source.read_bytes()).decode()
    end = args.offset + args.length if args.length is not None else None
    print(json.dumps({'data': encoded[args.offset:end]}))
else:
    raise SystemExit('Use --prepare or --file INDEX')
