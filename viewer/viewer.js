const statusEl = document.getElementById("status");
const counterEl = document.getElementById("counter");
const viewerEl = document.getElementById("viewer");

const SCALE = 1.4;

let sentences = [];
let current = -1;

const BULLET_RE = /^\s*([•▪◦○●*\-–]|\d+[.)]|[a-zA-Zа-яА-Я][.)])\s+/;
const SENTENCE_RE = /[^.!?]+[.!?]+["')\]]*\s*/g;

function splitIntoLines(items) {
  const lines = [];
  let cur = [];
  for (let i = 0; i < items.length; i++) {
    cur.push(i);
    if (items[i].hasEOL || i === items.length - 1) {
      lines.push(cur);
      cur = [];
    }
  }
  return lines;
}

function lineText(items, idxs) {
  return idxs.map((i) => items[i].str).join(" ").trim();
}

function splitSentencesInRange(items, idxs, boxes, used, out, pageIndex) {
  let text = "";
  const ranges = [];
  for (const i of idxs) {
    const str = items[i].str || "";
    const start = text.length;
    text += str;
    ranges.push({ start, end: text.length, i });
    text += items[i].hasEOL ? "\n" : " ";
  }

  function push(start, end) {
    const boxList = [];
    for (const r of ranges) {
      if (r.start < end && r.end > start && !used.has(r.i)) {
        boxList.push(boxes[r.i]);
        used.add(r.i);
      }
    }
    if (boxList.length) out.push({ pageIndex, boxes: boxList });
  }

  let m;
  let last = 0;
  SENTENCE_RE.lastIndex = 0;
  while ((m = SENTENCE_RE.exec(text)) !== null) {
    push(m.index, m.index + m[0].length);
    last = SENTENCE_RE.lastIndex;
  }
  if (last < text.length && text.slice(last).trim()) {
    push(last, text.length);
  }
}

function buildSentences(pageIndex, items, boxes, heights) {
  const lines = splitIntoLines(items);
  if (!lines.length) return [];

  const rounded = heights.map((h) => Math.round(h));
  const counts = {};
  for (const h of rounded) counts[h] = (counts[h] || 0) + 1;
  let bodySize = rounded[0];
  let bestCount = 0;
  for (const h in counts) {
    if (counts[h] > bestCount) {
      bestCount = counts[h];
      bodySize = Number(h);
    }
  }

  const out = [];
  const used = new Set();
  let pending = [];

  function flushPending() {
    if (pending.length) {
      splitSentencesInRange(items, pending, boxes, used, out, pageIndex);
      pending = [];
    }
  }

  for (const idxs of lines) {
    const txt = lineText(items, idxs);
    if (!txt) continue;

    const avgHeight = idxs.reduce((s, i) => s + heights[i], 0) / idxs.length;
    const isHeading = avgHeight > bodySize * 1.15;
    const isBullet = BULLET_RE.test(txt);

    if (isHeading || isBullet) {
      flushPending();
      splitSentencesInRange(items, idxs, boxes, used, out, pageIndex);
    } else {
      pending = pending.concat(idxs);
    }
  }
  flushPending();

  return out;
}

function highlight() {
  const s = sentences[current];
  if (!s) return;
  for (const box of s.boxes) box.classList.add("active");
  s.boxes[0].scrollIntoView({ block: "center", behavior: "smooth" });
  counterEl.textContent = `${current + 1} / ${sentences.length}`;
}

function unhighlight() {
  const s = sentences[current];
  if (!s) return;
  for (const box of s.boxes) box.classList.remove("active");
}

document.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  e.preventDefault();
  if (!sentences.length) return;
  unhighlight();
  if (e.shiftKey) current = Math.max(current - 1, 0);
  else current = Math.min(current + 1, sentences.length - 1);
  highlight();
}, true);

function makeBox(item, viewport, layer) {
  const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
  const angle = Math.atan2(tx[1], tx[0]);
  const fontHeight = Math.hypot(tx[2], tx[3]);
  const scaleX = Math.hypot(tx[0], tx[1]);

  let left, top;
  if (angle === 0) {
    left = tx[4];
    top = tx[5] - fontHeight;
  } else {
    left = tx[4] + fontHeight * Math.sin(angle);
    top = tx[5] - fontHeight * Math.cos(angle);
  }

  const box = document.createElement("div");
  box.className = "box";
  box.style.left = left + "px";
  box.style.top = top + "px";
  box.style.width = Math.max(item.width * scaleX, 1) + "px";
  box.style.height = fontHeight + "px";
  if (angle !== 0) box.style.transform = `rotate(${angle}rad)`;
  layer.appendChild(box);
  return { box, fontHeight };
}

async function main() {
  const params = new URLSearchParams(location.search);
  const fileUrl = params.get("file");
  if (!fileUrl) {
    statusEl.textContent = "File is not selected";
    return;
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdfjs/pdf.worker.min.js");

  statusEl.textContent = "Loading...";

  let pdf;
  try {
    pdf = await pdfjsLib.getDocument({ url: fileUrl }).promise;
  } catch (e) {
    statusEl.textContent = "Unable to open file. Check premission for file urls in settings";
    return;
  }

  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: SCALE });

    const box = document.createElement("div");
    box.className = "page";
    box.style.width = viewport.width + "px";
    box.style.height = viewport.height + "px";

    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    const layer = document.createElement("div");
    layer.className = "layer";

    box.appendChild(canvas);
    box.appendChild(layer);
    viewerEl.appendChild(box);

    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;

    const textContent = await page.getTextContent();
    const items = textContent.items;
    const boxes = [];
    const heights = [];
    for (const item of items) {
      const r = makeBox(item, viewport, layer);
      boxes.push(r.box);
      heights.push(r.fontHeight);
    }

    sentences = sentences.concat(buildSentences(n - 1, items, boxes, heights));
  }

  statusEl.textContent = "";
  if (sentences.length) {
    current = 0;
    highlight();
  }
}

main();
