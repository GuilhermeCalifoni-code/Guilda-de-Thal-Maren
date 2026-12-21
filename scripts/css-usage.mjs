/**
 * Rodada 3 — conservative legacy CSS audit.
 * Run from the repository root: node scripts/css-usage.mjs
 * The dry run records every class and selector. --apply writes only the
 * audited removal and staff-only extraction plan. No VTT CSS is parsed or edited.
 * Uses PostCSS (already installed by Vite) and the project's TypeScript parser.
 */
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import ts from "typescript";

const files = [
  "portal.css",
  "immersion.css",
  "game.css",
  "style.css",
  "home.css",
  "login.css",
  "codex.css",
];
const directory = process.env.CSS_USAGE_DIR || "shots/c-usage";
const output = join("src", "styles", "legacy-admin.css");
const apply = process.argv.includes("--apply");
if (apply && existsSync(output))
  throw new Error(
    "legacy-admin.css already exists; audit a clean baseline to avoid duplicating extracted rules.",
  );
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const evidence = new Map(),
  dynamic = new Map(),
  references = [];
const tokenPattern = /[a-zA-Z_][\w-]*/g;
const classPattern = /\.(-?[_a-zA-Z][\w-]*)/g;
const classes = (s) => [
  ...new Set([...s.matchAll(classPattern)].map((m) => m[1])),
];
const roots = files.map((filename) => ({
  filename,
  path: join("src", filename),
  root: postcss.parse(readFileSync(join("src", filename), "utf8"), {
    from: filename,
  }),
}));
const allClasses = new Set(
  roots.flatMap(({ root }) => {
    const result = [];
    root.walkRules((rule) => {
      if (!keyframe(rule)) result.push(...classes(rule.selector));
    });
    return result;
  }),
);
const staffFile = (f) =>
  /^src\/features\/(master|admin|accounts)\//.test(f) ||
  f === "src/features/usePortalFeature.tsx";
// These exported portal helpers have actual JSX consumers only in the staff
// screens or usePortalFeature. Checked below, rather than trusting imports.
const staffHelpers = new Set([
  "Banner",
  "Empty",
  "FormBox",
  "Stats",
  "Dialog",
  "MissionCard",
]);
const sources = walk("src").filter(
  (f) =>
    /\.(tsx|ts|mjs|js)$/.test(f) &&
    !f.endsWith(".d.ts") &&
    !f.endsWith(".d.mts"),
);
const parsed = sources.map((f) => ({
  f,
  sf: ts.createSourceFile(
    f,
    readFileSync(f, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    f.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  ),
}));
for (const { f, sf } of parsed) {
  if (staffFile(f) || f === "src/components/portal.tsx") continue;
  const inspect = (n) => {
    if (
      (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) &&
      staffHelpers.has(n.tagName.getText(sf))
    )
      staffHelpers.delete(n.tagName.getText(sf));
    ts.forEachChild(n, inspect);
  };
  inspect(sf);
}
const add = (map, key, value) => {
  const list = map.get(key) || [];
  if (
    !list.some(
      (x) =>
        x.file === value.file &&
        x.line === value.line &&
        x.helper === value.helper,
    )
  )
    list.push(value);
  map.set(key, list);
};
function helperOf(node) {
  for (let n = node.parent; n; n = n.parent)
    if (ts.isFunctionDeclaration(n) && n.name) return n.name.text;
  return undefined;
}
function keyframe(rule) {
  for (let p = rule.parent; p; p = p.parent)
    if (p.type === "atrule" && /(^|-)keyframes$/i.test(p.name)) return true;
  return false;
}
for (const { f, sf } of parsed) {
  const visit = (node) => {
    const helper = helperOf(node);
    const source = {
      file: f,
      line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
      ...(helper ? { helper } : {}),
      staff:
        staffFile(f) ||
        (f === "src/components/portal.tsx" && staffHelpers.has(helper)),
    };
    // Literal classes, conditionals, concat fragments, template chunks and even
    // selector strings/class props elsewhere in the source are all evidence.
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const value = node.text;
      const tokens = [...value.matchAll(tokenPattern)].map((m) => m[0]);
      for (const token of tokens)
        if (allClasses.has(token)) add(evidence, token, source);
      const parent = node.parent;
      const concat =
        ts.isBinaryExpression(parent) &&
        parent.operatorToken.kind === ts.SyntaxKind.PlusToken;
      if (
        (concat && parent.left === node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node)
      ) {
        // Concatenation after a non-whitespace token is a prefix, not proof of a
        // literal class. Protect every CSS class matching that potential prefix.
        const prefix = value.match(/([a-zA-Z_][\w-]*)$/)?.[1];
        if (prefix)
          for (const name of allClasses)
            if (name.startsWith(prefix) && name !== prefix)
              add(dynamic, name, { ...source, prefix });
      }
      // Also protect suffix construction, such as foo + "-selected".
      if (
        (concat && parent.right === node) ||
        ts.isTemplateTail(node) ||
        ts.isTemplateMiddle(node)
      ) {
        const suffix = value.match(/^([-_][\w-]+)/)?.[1];
        if (suffix)
          for (const name of allClasses)
            if (name.endsWith(suffix) && name !== suffix)
              add(dynamic, name, { ...source, prefix: "*" + suffix });
      }
    }
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(sf) === "className" &&
      node.initializer &&
      ts.isJsxExpression(node.initializer)
    ) {
      references.push({
        ...source,
        expression: node.initializer.expression?.getText(sf) ?? "",
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}
// Preserve classes used outside TSX too, e.g. the document root (if any).
const html = readFileSync("index.html", "utf8");
for (const m of html.matchAll(/\bclass\s*=\s*["']([^"']*)["']/g))
  for (const token of m[1].match(tokenPattern) || [])
    if (allClasses.has(token))
      add(evidence, token, { file: "index.html", line: 1, staff: false });
const usage = Object.fromEntries(
  [...allClasses].sort().map((name) => {
    const refs = evidence.get(name) || [],
      uncertain = dynamic.get(name) || [];
    const status = uncertain.length ? "doubt" : refs.length ? "used" : "unused";
    return [
      name,
      {
        status,
        references: refs,
        dynamic: uncertain,
        staffOnly:
          refs.length > 0 && refs.every((r) => r.staff) && !uncertain.length,
      },
    ];
  }),
);
// Selector proof: only required top-level classes, or all positive :is/:where
// alternatives, can establish that a selector is impossible/staff-only.
// :not, :has, attribute strings and unsupported/escaped syntax are not proof.
function positiveProof(selector, predicate) {
  if (selector.includes("\\") || selector.includes("/*")) return false;
  let quote = "",
    bracket = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (quote) {
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "[") {
      bracket++;
      continue;
    }
    if (ch === "]") {
      bracket--;
      continue;
    }
    if (bracket) continue;
    if (ch === ".") {
      const name = selector.slice(i + 1).match(/^-?[_a-zA-Z][\w-]*/)?.[0];
      if (name && predicate(name)) return true;
    }
    if (ch === "(") {
      let depth = 1,
        end = i + 1,
        q = "";
      for (; end < selector.length; end++) {
        const k = selector[end];
        if (q) {
          if (k === q) q = "";
          continue;
        }
        if (k === '"' || k === "'") {
          q = k;
          continue;
        }
        if (k === "(") depth++;
        if (k === ")" && !--depth) break;
      }
      const pseudo = selector.slice(0, i).match(/:([a-z-]+)$/i)?.[1];
      if (["is", "where"].includes(pseudo) && end < selector.length) {
        const branches = postcss.list.comma(selector.slice(i + 1, end));
        if (
          branches.length &&
          branches.every((branch) => positiveProof(branch, predicate))
        )
          return true;
      }
      i = end;
    }
  }
  return false;
}
// Guard the selector proof itself against falsely deleting a live alternative
// or a rule that applies when an unused class is absent.
const absent = (name) => name === "gone" || name === "gone-too";
if (
  !positiveProof(".present .gone", absent) ||
  !positiveProof(":is(.gone, .gone-too) > p", absent) ||
  positiveProof(".present:not(.gone)", absent) ||
  positiveProof(":is(.gone, .present)", absent) ||
  positiveProof('[data-name=".gone"]', absent) ||
  positiveProof(".present:has(.gone)", absent)
)
  throw new Error("Selector proof safety checks failed.");
const isStaff = (name) =>
  ["room-master", "room-admin", "room-accounts"].includes(name) ||
  usage[name]?.staffOnly;
const plan = [],
  writes = [],
  movedRoot = postcss.root();
movedRoot.append(
  postcss.comment({
    text: "CSS legado exclusivo da Sala dos Mestres, Administração e Gestão de acessos. Remover na rodada em que essas telas forem redesenhadas.",
  }),
);
function cloneInContext(rule, selects, root) {
  let child = rule.clone({ selector: selects.join(",\n") });
  for (let p = rule.parent; p && p.type !== "root"; p = p.parent) {
    if (p.type !== "atrule")
      throw Error("Unsupported nested rule: " + rule.selector);
    const wrapper = p.clone({ nodes: [] });
    wrapper.append(child);
    child = wrapper;
  }
  root.append(child);
}
function prune(root) {
  root.walkAtRules((a) => {
    if (
      a.nodes &&
      a.nodes.length === 0 &&
      ["media", "supports", "container"].includes(a.name)
    )
      a.remove();
  });
}
for (const { filename, root, path } of roots) {
  const original = readFileSync(path);
  const remove = [],
    move = [],
    keep = [];
  root.walkRules((rule) => {
    if (keyframe(rule)) return;
    const survivors = [],
      staff = [];
    for (const selector of rule.selectors) {
      const names = classes(selector),
        unused = names.filter((n) => usage[n]?.status === "unused"),
        doubtful = names.filter((n) => usage[n]?.status === "doubt");
      const entry = {
        file: filename,
        line: rule.source.start.line,
        selector,
        classes: names,
      };
      if (
        !doubtful.length &&
        positiveProof(selector, (n) => usage[n]?.status === "unused")
      ) {
        remove.push({
          ...entry,
          reason: "required unused class or all positive alternatives unused",
          unused,
        });
      } else if (positiveProof(selector, isStaff)) {
        // This mobile textarea rule originally followed the shared
        // .dashboard textarea { font: inherit } in portal.css. Moving it
        // before that shared rule changes the textarea's computed font size
        // and height. Keep the original precedence by using its real dashboard
        // ancestor; no value changes, and no effect on non-staff screens.
        const preserveMobileTextarea =
          filename === "portal.css" &&
          selector === ".portal-form textarea" &&
          rule.parent.type === "atrule" &&
          rule.parent.name === "media" &&
          rule.parent.params.replace(/\s/g, "") === "(max-width:500px)" &&
          rule.nodes.some(
            (n) =>
              n.type === "decl" && n.prop === "font-size" && n.value === "16px",
          );
        const relocated = preserveMobileTextarea
          ? ".dashboard .portal-form textarea"
          : selector;
        staff.push(relocated);
        move.push({
          ...entry,
          reason:
            "required staff-only class or all positive alternatives staff-only",
          ...(preserveMobileTextarea
            ? {
                relocatedSelector: relocated,
                cascadeReason:
                  "Preserve original mobile font-size precedence over .dashboard textarea after extraction.",
              }
            : {}),
        });
      } else {
        survivors.push(selector);
        keep.push({
          ...entry,
          reason: doubtful.length
            ? "dynamic class: preserve entire selector"
            : unused.length
              ? "no required unused class (negative/conditional/compound selector)"
              : "used/shared or dynamic",
          ...(doubtful.length ? { doubtful } : {}),
        });
      }
    }
    if (staff.length) cloneInContext(rule, staff, movedRoot);
    // Keep original formatting for untouched nodes.
    if (survivors.length !== rule.selectors.length) {
      if (survivors.length) rule.selectors = survivors;
      else rule.remove();
    }
  });
  prune(root);
  const next = root.toString();
  plan.push({
    file: path,
    beforeBytes: original.length,
    afterBytes: Buffer.byteLength(next),
    remove,
    move,
    keep,
  });
  writes.push([path, next]);
}
if (
  plan.some((f) =>
    f.remove.some((x) => x.classes.some((c) => usage[c]?.status === "doubt")),
  )
)
  throw Error("Audited removal contains a doubtful class.");
mkdirSync(directory, { recursive: true });
const report = {
  files: plan,
  classes: usage,
  constructionExpressions: references,
  staffHelpers: [...staffHelpers],
  staffCssBytes: Buffer.byteLength(movedRoot.toString() + "\n"),
  note: "Class evidence is conservative; selectors containing dynamically assembled classes are kept (or relocated intact for staff only). Only required absent classes make a selector impossible. VTT excluded.",
};
writeFileSync(
  join(directory, "report.json"),
  JSON.stringify(report, null, 2) + "\n",
);
const counts = (s) => Object.values(usage).filter((v) => v.status === s).length;
console.log(
  "Classes:",
  counts("used"),
  "used,",
  counts("unused"),
  "unused,",
  counts("doubt"),
  "doubt",
);
for (const p of plan)
  console.log(
    p.file,
    p.beforeBytes,
    "→",
    p.afterBytes,
    "bytes;",
    p.remove.length,
    "selectors remove;",
    p.move.length,
    "staff-only;",
  );
console.log(
  "Staff stylesheet:",
  report.staffCssBytes,
  "bytes; dynamic:",
  Object.entries(usage)
    .filter(([, v]) => v.status === "doubt")
    .map(([k]) => k)
    .join(", "),
);
if (apply) {
  for (const [path, content] of writes) writeFileSync(path, content);
  writeFileSync(output, movedRoot.toString() + "\n");
}
