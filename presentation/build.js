// Story Drawer 발표 자료 생성기 (NVIDIA AI CAMPUS 양식 톤)
const pptxgen = require("pptxgenjs");
const path = require("path");
const fs = require("fs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const Fi = require("react-icons/fi");

const OUT = process.argv[2] || "story-drawer.pptx";
const DATA = require("./data.js");

const K = {
  black: "000000", ink: "1A1A1A", body: "333333", sub: "4A4A4A", gray: "8C8C8C",
  light: "B5B5B5", line: "D2D6CC", card: "F5F6F4", green: "76B900", greenBg: "F1F7E6",
  white: "FFFFFF", olive: "9BA294", red: "C0392B",
};
const FONT = "Arial";

async function icon(Comp, color, size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: String(size) }));
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + png.toString("base64");
}

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
  pres.title = "스토리드로어 발표자료";
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

  // 양식의 머리글 로고: "NVIDIA" 검정/흰색 + "AI CAMPUS" 초록
  function logoObj(dark) {
    return {
      text: {
        text: [
          { text: "NVIDIA ", options: { color: dark ? K.white : K.black } },
          { text: "AI CAMPUS", options: { color: K.green } },
        ],
        options: { x: dark ? 0.75 : 9.63, y: dark ? 0.66 : 0.36, w: 3.2, h: 0.3, fontSize: 13, bold: true, charSpacing: 1.5, align: dark ? "left" : "right", margin: 0, fontFace: FONT },
      },
    };
  }

  pres.defineSlideMaster({
    title: "COVER",
    background: { color: K.black },
    objects: [
      { text: { text: "K-디지털 트레이닝 AI 캠퍼스 · AI코어 엔지니어 AX과정 미니 프로젝트", options: { x: 0.75, y: 2.55, w: 11.5, h: 0.4, fontSize: 14, bold: true, color: K.green, margin: 0 } } },
      { rect: { x: 0.75, y: 5.95, w: 11.83, h: 0.01, fill: { color: K.body }, line: { color: K.body, width: 0.75 } } },
      { placeholder: { options: { name: "title", type: "title", x: 0.75, y: 3.05, w: 11.8, h: 1.1, fontSize: 44, bold: true, color: K.white, margin: 0, valign: "middle", align: "left" }, text: "" } },
      { placeholder: { options: { name: "subtitle", type: "body", x: 0.75, y: 4.25, w: 11.8, h: 1.2, fontSize: 20, color: K.line, margin: 0, valign: "top" }, text: "" } },
      { placeholder: { options: { name: "meta", type: "body", x: 0.75, y: 6.2, w: 11.83, h: 0.5, fontSize: 13, color: K.olive, margin: 0, valign: "middle" }, text: "" } },
    ],
  });

  pres.defineSlideMaster({
    title: "CONTENT",
    background: { color: K.white },
    objects: [
      { placeholder: { options: { name: "section", type: "body", x: 0.5, y: 0.4, w: 7.0, h: 0.3, fontSize: 12, bold: true, color: K.gray, margin: 0, valign: "middle" }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.92, w: 12.33, h: 0.7, fontSize: 32, bold: true, color: K.ink, margin: 0, valign: "middle", align: "left" }, text: "" } },
      { placeholder: { options: { name: "lead", type: "body", x: 0.5, y: 1.68, w: 12.33, h: 0.55, fontSize: 15, color: K.sub, margin: 0, valign: "top" }, text: "" } },
    ],
    slideNumber: { x: 0.5, y: 7.05, w: 2.0, h: 0.25, fontSize: 10, color: K.light, fontFace: FONT, margin: 0 },
  });

  pres.defineSlideMaster({
    title: "END",
    background: { color: K.black },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.75, y: 3.0, w: 11.5, h: 1.0, fontSize: 40, bold: true, color: K.white, margin: 0, valign: "middle", align: "left" }, text: "" } },
      { text: { text: "K-디지털 트레이닝 AI 캠퍼스 · AI코어 엔지니어 AX과정 미니 프로젝트", options: { x: 0.75, y: 4.05, w: 11.5, h: 0.35, fontSize: 14, bold: true, color: K.green, margin: 0 } } },
      { placeholder: { options: { name: "meta", type: "body", x: 0.75, y: 4.6, w: 11.5, h: 0.4, fontSize: 14, color: K.line, margin: 0 }, text: "" } },
    ],
  });

  const origAdd = pres.addSlide.bind(pres);
  pres.addSlide = (o) => {
    const sl = origAdd(o);
    const dark = o.masterName !== "CONTENT";
    sl.addText([
      { text: "NVIDIA ", options: { color: dark ? K.white : K.black } },
      { text: "AI CAMPUS", options: { color: K.green } },
    ], { x: dark ? 0.75 : 9.63, y: dark ? 0.66 : 0.36, w: 3.2, h: 0.3, fontSize: 13, bold: true, charSpacing: 1.5, align: dark ? "left" : "right", margin: 0, fontFace: FONT, isTextBox: true, objectName: "로고" });
    return sl;
  };
  // ---------- helpers ----------
  const content = (section, sectionLabel, title, lead) => {
    const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
    s.addText(sectionLabel, { placeholder: "section" });
    s.addText(title, { placeholder: "title" });
    if (lead) s.addText(lead, { placeholder: "lead" });
    return s;
  };
  const card = (s, x, y, w, h, fill = K.card, name) =>
    s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: K.body, width: 1 }, objectName: name });
  const badge = (s, x, y, label, w = 0.5) => {
    s.addShape(pres.shapes.RECTANGLE, { x, y, w, h: 0.32, fill: { color: K.green }, line: { color: K.green, width: 0.5 } });
    s.addText(label, { x, y, w, h: 0.32, fontSize: 11, bold: true, color: K.white, align: "center", valign: "middle", margin: 0, isTextBox: true });
  };
  const bullets = (items, opts = {}) =>
    items.map((t, i) => ({ text: t, options: { bullet: { indent: 12 }, breakLine: i < items.length - 1, paraSpaceAfter: opts.gap ?? 4 } }));
  const text = (s, t, o) => s.addText(t, Object.assign({ margin: 0, isTextBox: true, fontFace: FONT, valign: "top" }, o));
  const note = (s, t) => s.addNotes(t);

  const ic = {};
  for (const [k, c, col] of [
    ["book", Fi.FiBookOpen, K.green], ["upload", Fi.FiUploadCloud, K.green], ["db", Fi.FiDatabase, K.green],
    ["search", Fi.FiSearch, K.green], ["chat", Fi.FiMessageSquare, K.green], ["check", Fi.FiCheckCircle, K.green],
    ["map", Fi.FiShare2, K.green], ["user", Fi.FiUser, K.green], ["cpu", Fi.FiCpu, K.green], ["edit", Fi.FiEdit3, K.green],
    ["x", Fi.FiMinusCircle, K.gray], ["lock", Fi.FiLock, K.green], ["layers", Fi.FiLayers, K.green],
  ]) ic[k] = await icon(c, col);

  for (const t of ["표지", "목차", "01 프로젝트 개요", "02 문제 정의", "03 솔루션 설계", "04 구현 · 검증", "05 기대효과 · 확장성", "06 한계 · 회고", "마무리"]) pres.addSection({ title: t });
  for (const build of DATA.slides) await build({ pres, K, FONT, content, card, badge, bullets, text, note, ic, s: null });

  await pres.writeFile({ fileName: OUT });
  console.log("wrote", OUT);
})();
