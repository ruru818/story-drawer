"""Build a server-free demo of the author studio around the public sample.

    python scripts/build_static_demo.py dist/static-demo

Writes index.html (styles and scripts inlined) and sample.json. Chat, upload and
login are disabled in this build; everything else runs from the sample analysis.
"""

import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
MODULES = ["story-model.mjs", "storyline.js", "sky.js", "reader.js", "app.js"]
IMPORT = re.compile(r'^import\s*\{([^}]*)\}\s*from\s*"\./([^"]+)";\s*$', re.M)
EXPORT = re.compile(r"^export\s+(?:async\s+)?(function|const|let|class)\s+([A-Za-z_$][\w$]*)", re.M)


def var(name):
    return "__" + re.sub(r"\W", "_", name)


def bundle():
    parts = []
    for name in MODULES:
        code = (WEB / name).read_text(encoding="utf-8")
        head = []
        for names, source in IMPORT.findall(code):
            items = []
            for item in names.split(","):
                item = item.strip()
                if not item:
                    continue
                left, _, right = item.partition(" as ")
                items.append(f"{left.strip()}: {right.strip()}" if right else left.strip())
            head.append(f"const {{ {', '.join(items)} }} = {var(source)};")
        code = IMPORT.sub("", code)
        exported = [m.group(2) for m in EXPORT.finditer(code)]
        code = re.sub(r"^export\s+", "", code, flags=re.M)
        body = "\n".join(head) + "\n" + code
        if name == MODULES[-1]:
            parts.append(f"{{\n{body}\n}}")
        else:
            parts.append(f"const {var(name)} = (() => {{\n{body}\nreturn {{ {', '.join(exported)} }};\n}})();")
    return "\n".join(parts)


def page():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    fonts = re.search(r'<link\s+rel="stylesheet"\s+href="(https://fonts\.googleapis\.com[^"]+)"', html).group(1)
    body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
    css = (WEB / "app.css").read_text(encoding="utf-8")
    return (
        "<title>스토리드로어</title>\n"
        f'<link rel="preconnect" href="https://fonts.googleapis.com" />\n'
        f'<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n'
        f'<link rel="stylesheet" href="{fonts}" />\n'
        f"<style>\n{css}\n</style>\n{body}\n"
        '<script>window.SD_STATIC = { sample: "sample.json" };</script>\n'
        f'<script type="module">\n{bundle()}\n</script>\n'
    )


def main(out):
    sys.path.insert(0, str(ROOT))
    from sd.studio import sample

    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page(), encoding="utf-8")
    data = dict(sample())
    data["example"] = None
    (out / "sample.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(out / "index.html", out / "sample.json")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dist/static-demo")
