"""Package just the site, with a new offline cache key for each release."""
import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).parent
files = ['index.html', 'manifest.webmanifest', 'style.css', 'icon.svg', 'sheets.svg',
         'app.js', 'worker.js', 'reader.js', 'document.js', 'images.js',
         'vendor/viewer.js', 'vendor/LICENSE', 'vendor/Manrope-LICENSE', 'vendor/manrope.ttf']
files += [f'icon-{size}.png' for size in (180,192,512)]
files += [f'{name}.{ext}' for name in ('flow','cloud','map') for ext in ('webp','drawio')]
with ZipFile('Folio.zip', 'w', compression=ZIP_DEFLATED) as dest:
    version = hashlib.sha256()
    for path in files:
        data = (root/path).read_bytes()
        version.update(data)
        dest.writestr(path, data)
    sw = (root/'sw.js').read_text()
    version.update(sw.encode())
    assert "'v1'" in sw
    dest.writestr('sw.js',sw.replace("'v1'",repr(version.hexdigest()[:16])))
