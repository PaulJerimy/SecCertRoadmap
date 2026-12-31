"""Synchronize embedded public catalog snapshots; verify local standalone pages."""
from pathlib import Path
import argparse
import json
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
PAGES = ("security-certification-roadmap.html", "personal-roadmap-builder.html", "personal-certification-roadmap.html")
DATA = re.compile(r'(<script type="application/json" id="scr-data">)(.*?)(</script>)', re.S)
JS = re.compile(r'<script\b([^>]*)>(.*?)</script>', re.S | re.I)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='check catalog parity, links and JavaScript syntax without editing files')
    args = parser.parse_args()
    catalog = json.loads((ROOT / 'roadmap.json').read_text(encoding='utf-8'))
    blocks = catalog['blocks']
    ids = [b['id'] for b in blocks]
    assert len(ids) == len(set(ids)), 'Duplicate certification ID'
    encoded = json.dumps(catalog, separators=(',', ':'), ensure_ascii=False).replace('<', '\\u003c')
    for name in PAGES:
        path = ROOT / name
        text = path.read_text(encoding='utf-8')
        matches = list(DATA.finditer(text))
        assert len(matches) == 1, f'{name}: expected one catalog'
        if args.check:
            assert json.loads(matches[0][2]) == catalog, f'{name}: catalog snapshot differs; run sync-catalog.py'
            for ref in re.findall(r'(?:href|src)="(\./[^"#?]+)"', text):
                assert (ROOT / ref).is_file(), f'{name}: broken local reference {ref}'
        else:
            text = DATA.sub(lambda m: m[1] + encoded + m[3], text)
            count = len(blocks) - sum(b.get('label') == 'Programming Language' for b in blocks)
            text = re.sub(r'\d+ certifications listed \| January 2027', f'{count} certifications listed | January 2027', text)
            path.write_text(text, encoding='utf-8')
        if args.check and shutil.which('node'):
            with tempfile.TemporaryDirectory() as tmp:
                for i, (attrs, script) in enumerate(JS.findall(text)):
                    if 'application/json' in attrs or 'src=' in attrs:
                        continue
                    js_path = Path(tmp) / f'inline-{i}.js'
                    js_path.write_text(script, encoding='utf-8')
                    subprocess.run(['node','--check',str(js_path)], check=True)
        print(f'{name}: {len(blocks)} catalog entries, OK')
    if args.check and shutil.which('node'):
        subprocess.run(['node','--check',str(ROOT / 'roadmap-ui.js')], check=True)
    elif args.check:
        print('Node.js is unavailable; JavaScript syntax checks skipped.')

if __name__ == '__main__':
    main()
