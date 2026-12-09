#!/usr/bin/env node
"use strict";

/**
 * Generates a synchronized tldraw (.tldr) + Markdown (.md) feature map
 * from a single JSON specification of harness tools.
 *
 * Usage:
 *   node build-map.cjs --input spec.json --out-prefix ./out/harness-tools [--expected-names names.txt]
 *
 * Dependencies (@tldraw/tlschema, @tldraw/store, @tldraw/utils) are resolved
 * from standard Node paths or from $TLDRAW_DEPS_DIR/node_modules
 * (default: /tmp/tool-feature-map-deps/node_modules).
 */

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const VALID_COLORS = new Set([
  "black",
  "grey",
  "light-violet",
  "violet",
  "blue",
  "light-blue",
  "yellow",
  "orange",
  "green",
  "light-green",
  "light-red",
  "red",
]);

const DEFAULT_PALETTE = [
  "violet",
  "blue",
  "orange",
  "red",
  "light-blue",
  "light-violet",
  "green",
  "yellow",
  "light-green",
  "grey",
  "light-red",
  "black",
];

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--input" || token === "-i") {
      args.input = argv[++i];
    } else if (token === "--out-prefix" || token === "-o") {
      args.outPrefix = argv[++i];
    } else if (token === "--expected-names" || token === "-e") {
      args.expectedNames = argv[++i];
    } else if (token === "--help" || token === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown argument: ${token}`);
    }
  }
  return args;
}

function loadTldrawDeps() {
  const depsDir = process.env.TLDRAW_DEPS_DIR || "/tmp/tool-feature-map-deps";
  const candidates = [
    () => require,
    () => createRequire(path.join(depsDir, "package.json")),
    () => createRequire("/tmp/tldr-gen/package.json"),
  ];

  for (const getReq of candidates) {
    try {
      const req = getReq();
      const tlschema = req("@tldraw/tlschema");
      const utils = req("@tldraw/utils");
      const store = req("@tldraw/store");
      return { tlschema, utils, store };
    } catch {
      // try next candidate
    }
  }

  console.error(
    [
      "Missing @tldraw packages (@tldraw/tlschema, @tldraw/store, @tldraw/utils).",
      "Install them in a temp directory without modifying the target repository:",
      "",
      `  mkdir -p ${depsDir} && cd ${depsDir} && npm init -y && npm install @tldraw/tlschema @tldraw/store @tldraw/utils`,
    ].join("\n")
  );
  process.exit(1);
}

function readExpectedNames(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return new Set();
  if (raw.startsWith("[")) {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("--expected-names JSON must be an array of strings.");
    }
    return new Set(parsed.map((s) => String(s).trim()).filter(Boolean));
  }
  return new Set(
    raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
  );
}

function labelsFor(lang) {
  if (lang === "en") {
    return {
      featureMapSuffix: "Tool Feature Map",
      toolsWord: "tools",
      categoriesWord: "categories",
      legendLabel: "Legend",
      inputsLabel: "Inputs",
      effectLabel: "Effect",
      overviewHeading: "Overview by category",
      totalLabel: "Total",
      colIndex: "#",
      colCategory: "Category",
      colCount: "Tools",
      colTool: "Tool",
      colTags: "Tags",
      colSummary: "What it does",
      colInputs: "Inputs",
      colEffect: "Effect / Scope",
      summaryMeta: (spec, total) => [
        `- **Total:** ${total} tools across ${spec.categories.length} categories${spec.breakdown ? ` (${spec.breakdown})` : ""}`,
        spec.repo ? `- **Repository:** \`${spec.repo}\`` : null,
        spec.commit ? `- **Commit:** \`${spec.commit}\`` : null,
        spec.date ? `- **Date (UTC):** ${spec.date}` : null,
      ].filter(Boolean),
    };
  }
  return {
    featureMapSuffix: "Feature Map de Ferramentas",
    toolsWord: "ferramentas",
    categoriesWord: "categorias",
    legendLabel: "Legenda",
    inputsLabel: "Entradas",
    effectLabel: "Efeito",
    overviewHeading: "Visão geral por categoria",
    totalLabel: "Total",
    colIndex: "#",
    colCategory: "Categoria",
    colCount: "Tools",
    colTool: "Ferramenta",
    colTags: "Tags",
    colSummary: "O que faz",
    colInputs: "Entradas",
    colEffect: "Efeito / Onde atua",
    summaryMeta: (spec, total) => [
      `- **Total:** ${total} ferramentas em ${spec.categories.length} categorias${spec.breakdown ? ` (${spec.breakdown})` : ""}`,
      spec.repo ? `- **Repositório:** \`${spec.repo}\`` : null,
      spec.commit ? `- **Commit:** \`${spec.commit}\`` : null,
      spec.date ? `- **Data (UTC):** ${spec.date}` : null,
    ].filter(Boolean),
  };
}

function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function escMd(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function validateSpec(spec, expectedNames) {
  if (!spec || typeof spec !== "object") {
    throw new Error("Input JSON must be an object.");
  }
  if (!spec.harness || typeof spec.harness !== "string") {
    throw new Error('Input JSON requires a string field "harness".');
  }
  if (!Array.isArray(spec.categories) || spec.categories.length === 0) {
    throw new Error('Input JSON requires a non-empty array "categories".');
  }

  const seen = new Set();
  const dupes = [];
  let total = 0;

  for (let ci = 0; ci < spec.categories.length; ci++) {
    const cat = spec.categories[ci];
    if (!cat.name || !Array.isArray(cat.tools) || cat.tools.length === 0) {
      throw new Error(`Category #${ci} must have a non-empty "name" and "tools" array.`);
    }
    if (cat.color && !VALID_COLORS.has(cat.color)) {
      throw new Error(
        `Category "${cat.name}" has invalid tldraw color "${cat.color}". Valid: ${[...VALID_COLORS].join(", ")}`
      );
    }
    for (const tool of cat.tools) {
      if (!tool.name || !tool.summary) {
        throw new Error(`Every tool in "${cat.name}" requires "name" and "summary".`);
      }
      if (seen.has(tool.name)) dupes.push(tool.name);
      seen.add(tool.name);
      total++;
    }
  }

  if (dupes.length) {
    throw new Error(`Duplicate tools in spec: ${JSON.stringify(dupes)}`);
  }

  if (expectedNames) {
    const missing = [...expectedNames].filter((n) => !seen.has(n));
    const extra = [...seen].filter((n) => !expectedNames.has(n));
    if (missing.length || extra.length) {
      throw new Error(
        `Tool parity mismatch! missing=${JSON.stringify(missing)} extra=${JSON.stringify(extra)}`
      );
    }
  }

  return { total, uniqueCount: seen.size };
}

function makeRichText(paragraphs) {
  return {
    type: "doc",
    content: paragraphs.map((runs) => ({
      type: "paragraph",
      content: runs
        .filter((run) => run.text && run.text.length > 0)
        .map((run) => {
          const node = { type: "text", text: run.text };
          if (run.marks && run.marks.length) {
            node.marks = run.marks.map((type) => ({ type }));
          }
          return node;
        }),
    })),
  };
}

function estimateCardHeight(tool, L) {
  const charsPerLine = 54;
  const lines = (text) => Math.max(1, Math.ceil(String(text || "").length / charsPerLine));
  const head = tool.tags ? `${tool.name}   ${tool.tags}` : tool.name;
  let totalLines = lines(head) + lines(tool.summary);
  if (tool.inputs) totalLines += lines(`${L.inputsLabel}: ${tool.inputs}`);
  if (tool.effect) totalLines += lines(`${L.effectLabel}: ${tool.effect}`);
  return Math.max(136, 36 + totalLines * 22);
}

function buildTldr(spec, total, L, deps) {
  const { createTLSchema, createShapeId } = deps.tlschema;
  const { getIndexAbove } = deps.utils;
  const { Store } = deps.store;

  let lastIndex = null;
  const nextIndex = () => {
    lastIndex = getIndexAbove(lastIndex);
    return lastIndex;
  };

  const schema = createTLSchema();
  const pageId = "page:tools";
  const titleText = spec.title || `${spec.harness} — ${L.featureMapSuffix}`;
  const subtitleParts = [
    `${total} ${L.toolsWord}${spec.breakdown ? ` (${spec.breakdown})` : ""}`,
    `${spec.categories.length} ${L.categoriesWord}`,
    spec.repo ? spec.repo : null,
    spec.commit ? spec.commit : null,
    spec.date ? spec.date : null,
  ].filter(Boolean);

  const legendLine =
    Array.isArray(spec.legend) && spec.legend.length > 0
      ? `${L.legendLabel}: ${spec.legend.map((item) => `${item.tag} ${item.meaning}`).join(" · ")}`
      : null;

  const records = [
    {
      id: "document:document",
      typeName: "document",
      gridSize: 10,
      name: titleText,
      meta: {},
    },
    {
      id: pageId,
      typeName: "page",
      name: `${L.featureMapSuffix} (${total})`,
      index: "a1",
      meta: {},
    },
    {
      id: createShapeId("title"),
      typeName: "shape",
      type: "text",
      x: 0,
      y: -170,
      rotation: 0,
      index: nextIndex(),
      parentId: pageId,
      isLocked: false,
      opacity: 1,
      props: {
        color: "black",
        size: "xl",
        font: "sans",
        textAlign: "start",
        w: 1700,
        autoSize: true,
        scale: 1,
        richText: makeRichText([[{ text: titleText, marks: ["bold"] }]]),
      },
      meta: {},
    },
    {
      id: createShapeId("subtitle"),
      typeName: "shape",
      type: "text",
      x: 0,
      y: -105,
      rotation: 0,
      index: nextIndex(),
      parentId: pageId,
      isLocked: false,
      opacity: 1,
      props: {
        color: "grey",
        size: "m",
        font: "sans",
        textAlign: "start",
        w: 1900,
        autoSize: true,
        scale: 1,
        richText: makeRichText(
          legendLine
            ? [[{ text: subtitleParts.join(" · ") }], [{ text: legendLine, marks: ["italic"] }]]
            : [[{ text: subtitleParts.join(" · ") }]]
        ),
      },
      meta: {},
    },
  ];

  const CARD_W = 540;
  const PAD_X = 20;
  const PAD_TOP = 36;
  const PAD_BOTTOM = 22;
  const CARD_GAP = 14;
  const COL_GAP = 20;
  const FRAME_GAP_X = 56;
  const FRAME_GAP_Y = 64;

  const frames = spec.categories.map((cat, catIdx) => {
    const color = cat.color || DEFAULT_PALETTE[catIdx % DEFAULT_PALETTE.length];
    const cols = cat.columns || (cat.tools.length >= 12 ? 2 : 1);
    const frameW = PAD_X * 2 + cols * CARD_W + (cols - 1) * COL_GAP;
    const perCol = Math.ceil(cat.tools.length / cols);
    const colHeights = Array(cols).fill(PAD_TOP);
    const placements = [];

    cat.tools.forEach((tool, idx) => {
      const col = Math.floor(idx / perCol);
      const h = estimateCardHeight(tool, L);
      const x = PAD_X + col * (CARD_W + COL_GAP);
      const y = colHeights[col];
      placements.push({ tool, idx, x, y, w: CARD_W, h });
      colHeights[col] += h + CARD_GAP;
    });

    const frameH = Math.max(...colHeights) - CARD_GAP + PAD_BOTTOM;
    return { cat, color, cols, catIdx, frameW, frameH, placements };
  });

  const singleFrames = frames.filter((f) => f.cols === 1);
  const wideFrames = frames.filter((f) => f.cols > 1);

  const singleColW = CARD_W + PAD_X * 2;
  const numCols = Math.min(3, Math.max(1, singleFrames.length));
  const gridCols = Array(numCols).fill(0);
  const colX = Array.from({ length: numCols }, (_, c) => c * (singleColW + FRAME_GAP_X));

  for (const item of singleFrames) {
    let bestCol = 0;
    for (let c = 1; c < numCols; c++) {
      if (gridCols[c] < gridCols[bestCol]) bestCol = c;
    }
    item.x = colX[bestCol];
    item.y = gridCols[bestCol];
    gridCols[bestCol] += item.frameH + FRAME_GAP_Y;
  }

  let wideX = singleFrames.length > 0 ? colX[numCols - 1] + singleColW + FRAME_GAP_X : 0;
  let wideY = 0;
  for (const item of wideFrames) {
    item.x = wideX;
    item.y = wideY;
    wideY += item.frameH + FRAME_GAP_Y;
  }

  for (const item of frames) {
    const frameId = createShapeId(`frame-${item.catIdx}`);
    records.push({
      id: frameId,
      typeName: "shape",
      type: "frame",
      x: item.x,
      y: item.y,
      rotation: 0,
      index: nextIndex(),
      parentId: pageId,
      isLocked: false,
      opacity: 1,
      props: {
        w: item.frameW,
        h: item.frameH,
        name: `${item.cat.name} (${item.cat.tools.length})`,
        color: item.color,
      },
      meta: {},
    });

    for (const p of item.placements) {
      const paragraphs = [
        p.tool.tags
          ? [
              { text: p.tool.name, marks: ["bold"] },
              { text: `   ${p.tool.tags}`, marks: ["code"] },
            ]
          : [{ text: p.tool.name, marks: ["bold"] }],
        [{ text: p.tool.summary }],
      ];
      if (p.tool.inputs) {
        paragraphs.push([
          { text: `${L.inputsLabel}: `, marks: ["bold"] },
          { text: p.tool.inputs },
        ]);
      }
      if (p.tool.effect) {
        paragraphs.push([
          { text: `${L.effectLabel}: `, marks: ["bold"] },
          { text: p.tool.effect },
        ]);
      }

      records.push({
        id: createShapeId(`tool-${item.catIdx}-${p.idx}`),
        typeName: "shape",
        type: "geo",
        x: p.x,
        y: p.y,
        rotation: 0,
        index: nextIndex(),
        parentId: frameId,
        isLocked: false,
        opacity: 1,
        props: {
          geo: "rectangle",
          dash: "solid",
          url: "",
          w: p.w,
          h: p.h,
          growY: 0,
          scale: 1,
          flipX: false,
          flipY: false,
          labelColor: "black",
          color: item.color,
          fill: "semi",
          size: "s",
          font: "sans",
          align: "start",
          verticalAlign: "middle",
          richText: makeRichText(paragraphs),
        },
        meta: {},
      });
    }
  }

  for (const rec of records) {
    schema.validateRecord(null, rec, "initialize", null);
  }

  const store = new Store({ schema, props: {} });
  store.put(records);
  const serialized = store.getStoreSnapshot();

  const tldr = {
    tldrawFileFormatVersion: 1,
    schema: serialized.schema,
    records: Object.values(serialized.store),
  };

  const checkStore = new Store({ schema, props: {} });
  checkStore.loadStoreSnapshot({
    store: Object.fromEntries(tldr.records.map((r) => [r.id, r])),
    schema: tldr.schema,
  });

  return tldr;
}

function buildMarkdown(spec, total, L) {
  const titleText = spec.title || `${spec.harness} — ${L.featureMapSuffix}`;
  const out = [];

  out.push(`# ${titleText}`, "");
  out.push(...L.summaryMeta(spec, total), "");

  if (Array.isArray(spec.legend) && spec.legend.length > 0) {
    out.push(`## ${L.legendLabel}`, "");
    for (const item of spec.legend) {
      out.push(`- \`${item.tag}\` — ${item.meaning}`);
    }
    out.push("");
  }

  out.push(`## ${L.overviewHeading}`, "");
  out.push(`| ${L.colIndex} | ${L.colCategory} | ${L.colCount} |`);
  out.push("|---:|---|---:|");
  spec.categories.forEach((cat, idx) => {
    const heading = `${cat.name} (${cat.tools.length})`;
    out.push(`| ${idx + 1} | [${escMd(cat.name)}](#${slugify(heading)}) | ${cat.tools.length} |`);
  });
  out.push(`| | **${L.totalLabel}** | **${total}** |`, "");

  for (const cat of spec.categories) {
    out.push(`## ${cat.name} (${cat.tools.length})`, "");
    out.push(`| ${L.colTool} | ${L.colTags} | ${L.colSummary} | ${L.colInputs} | ${L.colEffect} |`);
    out.push("|---|---|---|---|---|");
    for (const tool of cat.tools) {
      const tagsCell = tool.tags ? `\`${escMd(tool.tags)}\`` : "—";
      out.push(
        `| \`${escMd(tool.name)}\` | ${tagsCell} | ${escMd(tool.summary)} | ${escMd(tool.inputs || "—")} | ${escMd(tool.effect || "—")} |`
      );
    }
    out.push("");
  }

  return out.join("\n");
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.input || !args.outPrefix) {
    console.log(
      "Usage: node build-map.cjs --input <spec.json> --out-prefix <dir/prefix> [--expected-names <names.txt|names.json>]"
    );
    process.exit(args.help ? 0 : 1);
  }

  const spec = JSON.parse(fs.readFileSync(args.input, "utf8"));
  const expectedNames = args.expectedNames ? readExpectedNames(args.expectedNames) : null;
  const { total } = validateSpec(spec, expectedNames);

  const lang = spec.lang === "en" ? "en" : "pt";
  const L = labelsFor(lang);
  const deps = loadTldrawDeps();

  const tldr = buildTldr(spec, total, L, deps);
  const md = buildMarkdown(spec, total, L);

  const tldrPath = `${args.outPrefix}.tldr`;
  const mdPath = `${args.outPrefix}.md`;
  fs.mkdirSync(path.dirname(path.resolve(tldrPath)), { recursive: true });

  fs.writeFileSync(tldrPath, JSON.stringify(tldr, null, 2), "utf8");
  fs.writeFileSync(mdPath, md, "utf8");

  const tldrKb = Math.round(fs.statSync(tldrPath).size / 1024);
  const parityNote = expectedNames ? ` (parity ${total}/${expectedNames.size} OK)` : "";
  console.log(
    `Generated ${tldrPath} (${tldrKb} KB, ${tldr.records.length} records) and ${mdPath} — ${total} tools across ${spec.categories.length} categories${parityNote}. Store round-trip PASSED.`
  );
}

main();
