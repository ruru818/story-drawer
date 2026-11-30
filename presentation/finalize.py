"""pptxgenjs 결과를 한국어 발표용으로 다듬는다.

- 동아시아 글꼴 문자 집합을 중국어(-122)에서 한글(-127)로 바꾼다.
- 테마의 동아시아 글꼴과 한글 글꼴을 Noto Sans KR로 맞추고, 링크 색을 초록으로 바꾼다.
- --embed REG BOLD: 글꼴 파일(.fntdata, EOT)을 넣고 presentation.xml에 등록한다.
  글꼴 데이터는 Google Slides가 PowerPoint로 내보낼 때 쓰는 Noto Sans KR EOT를 그대로 쓴다.
- --embed-from PPTX: 같은 글꼴 데이터를 이미 담은 발표자료에서 가져온다.

사용: python3 finalize.py in.pptx out.pptx [--embed regular.fntdata bold.fntdata | --embed-from old.pptx]
"""
import re
import sys
import zipfile

FONT = "Noto Sans KR"
src, dst = sys.argv[1], sys.argv[2]
embed = sys.argv[sys.argv.index("--embed") + 1:] if "--embed" in sys.argv else None
if "--embed-from" in sys.argv:
    with zipfile.ZipFile(sys.argv[sys.argv.index("--embed-from") + 1]) as old:
        embed = [old.read(f"ppt/fonts/NotoSansKR-{w}.fntdata") for w in ("regular", "bold")]

zin = zipfile.ZipFile(src)
names = zin.namelist()
out = {}
for n in names:
    data = zin.read(n)
    if n.endswith(".xml") and (n.startswith("ppt/slides/") or n.startswith("ppt/slideLayouts/") or n.startswith("ppt/slideMasters/") or n.startswith("ppt/notesSlides/")):
        t = data.decode("utf-8")
        t = re.sub(r'(<a:ea typeface="[^"]*" pitchFamily="\d+" )charset="-122"', r'\1charset="-127"', t)
        data = t.encode("utf-8")
    elif n.startswith("ppt/theme/") and n.endswith(".xml"):
        t = data.decode("utf-8")
        t = t.replace('<a:ea typeface=""/>', f'<a:ea typeface="{FONT}"/>')
        t = t.replace('<a:font script="Hang" typeface="맑은 고딕"/>', f'<a:font script="Hang" typeface="{FONT}"/>')
        # 어두운 배경에서도 보이도록 링크 색을 초록으로
        t = re.sub(r"<a:hlink>.*?</a:hlink>", '<a:hlink><a:srgbClr val="76B900"/></a:hlink>', t)
        t = re.sub(r"<a:folHlink>.*?</a:folHlink>", '<a:folHlink><a:srgbClr val="76B900"/></a:folHlink>', t)
        data = t.encode("utf-8")
    out[n] = data

if embed:
    reg, bold = (p if isinstance(p, bytes) else open(p, "rb").read() for p in embed)
    out["ppt/fonts/NotoSansKR-regular.fntdata"] = reg
    out["ppt/fonts/NotoSansKR-bold.fntdata"] = bold
    ct = out["[Content_Types].xml"].decode("utf-8")
    if 'Extension="fntdata"' not in ct:
        ct = ct.replace("<Default ", '<Default Extension="fntdata" ContentType="application/x-fontdata"/><Default ', 1)
    out["[Content_Types].xml"] = ct.encode("utf-8")
    rels = out["ppt/_rels/presentation.xml.rels"].decode("utf-8")
    font_rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/font"
    rels = rels.replace("</Relationships>",
        f'<Relationship Id="rIdFont1" Type="{font_rel}" Target="fonts/NotoSansKR-regular.fntdata"/>'
        f'<Relationship Id="rIdFont2" Type="{font_rel}" Target="fonts/NotoSansKR-bold.fntdata"/></Relationships>')
    out["ppt/_rels/presentation.xml.rels"] = rels.encode("utf-8")
    pres = out["ppt/presentation.xml"].decode("utf-8")
    lst = (f'<p:embeddedFontLst><p:embeddedFont><p:font typeface="{FONT}"/>'
           '<p:regular r:id="rIdFont1"/><p:bold r:id="rIdFont2"/></p:embeddedFont></p:embeddedFontLst>')
    pres = re.sub(r"(<p:notesSz [^>]*/>)", r"\1" + lst, pres, count=1)
    pres = pres.replace(' saveSubsetFonts="1"', ' embedTrueTypeFonts="1" saveSubsetFonts="1"', 1)
    out["ppt/presentation.xml"] = pres.encode("utf-8")
    names += ["ppt/fonts/NotoSansKR-regular.fntdata", "ppt/fonts/NotoSansKR-bold.fntdata"]

with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, out[n])
print("wrote", dst)
