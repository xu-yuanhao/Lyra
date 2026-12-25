const fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const generated = {};
for (const entry of fs.readdirSync("src", {
  recursive: true,
  withFileTypes: true,
})) {
  if (!entry.isFile()) continue;
  const name = (entry.parentPath + "/" + entry.name).replaceAll("\\", "/");
  const code = fs.readFileSync(name, "utf8");
  if (
    /^src\/(components\/(ui|ai-elements)\/|hooks\/(use-mobile|use-highlighted-code)\.ts$|lib\/(utils\.ts|highlighter\.tsx)$|index\.css$)/.test(
      name,
    )
  ) {
    generated[name] = crypto
      .createHash("sha256")
      .update(code.replaceAll("\r\n", "\n"))
      .digest("hex");
    continue;
  }
  assert.doesNotMatch(
    code,
    /<\s*(button|input|select|option|textarea|dialog|details|summary)\b|\bstyle\s*=|dangerouslySetInnerHTML|(?:from\s*|import\s*\(|require\s*\()\s*['"](?:electron|node:|fs|path|child_process|net|.*\.cjs)|\b(?:ipcRenderer|process|fetch|XMLHttpRequest|WebSocket|localStorage|indexedDB)\b/,
    name,
  );
  assert.doesNotMatch(
    code,
    /\boverflow(?:-[xy])?-(?:auto|scroll)\b|\bscrollbar-(?:thin|none)\b|::-webkit-scrollbar/,
    name + " 请复用官方 Scroll Area",
  );
  if (name !== "src/citation.tsx") assert.doesNotMatch(code, /<\s*a\b/, name);
  else assert.equal((code.match(/<a\s/g) || []).length, 1);
  if (!/^src\/(index|settings)\.tsx$/.test(name))
    assert.doesNotMatch(code, /\bwindow\b/, name);
}
const baseline = "official.json";
const preset = require("./components.json");
assert.equal(preset.style, "base-rhea");
assert.equal(preset.iconLibrary, "lucide");
assert.equal(preset.menuAccent, "subtle");
assert.equal(preset.menuColor, "default");
assert.equal(preset.tailwind.css, "src/index.css");
assert.equal(preset.tailwind.baseColor, "neutral");
assert.equal(preset.tailwind.cssVariables, true);
for (const file of ["src/theme.css", "src/window.css"]) {
  generated[file] = crypto
    .createHash("sha256")
    .update(fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n"))
    .digest("hex");
}
assert.match(
  fs.readFileSync("src/shared.tsx", "utf8"),
  /import ["']\.\/theme\.css["']/,
);
const composition = require("./ui-composition.cjs");
assert.deepEqual(generated, JSON.parse(fs.readFileSync(baseline)));
console.log("官方组件和样式基线通过，业务层边界扫描通过");

// Static coverage only. window-test.cjs exercises the actual rendered paths.
const patterns = require("./ui-patterns.json");
const reachable = new Set();
function visit(name) {
  if (reachable.has(name)) return;
  const file = "src/" + name + ".tsx";
  if (!fs.existsSync(file)) return;
  reachable.add(name);
  const source = fs.readFileSync(file, "utf8");
  const entry = patterns[name];
  assert.ok(
    entry?.sources.some((url) => url.startsWith("https://ui.shadcn.com/")) &&
      entry.adaptation,
    file,
  );
  // Component titles are data. Native hover titles in product markup must use Hint.
  const parse = require("prettier/plugins/babel").parsers["babel-ts"];
  function checkTitle(node) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "JSXOpeningElement") {
      const title = node.attributes.find((a) => a.name?.name === "title");
      if (title && title.value?.expression?.name !== "undefined")
        assert.ok(
          ["DialogHeading", "CommandDialog", "TerminalGroup"].includes(
            node.name.name,
          ),
          file + " 请用统一 Tooltip",
        );
    }
    for (const v of Object.values(node))
      if (Array.isArray(v)) v.forEach(checkTitle);
      else checkTitle(v);
  }
  checkTitle(parse.parse(source, { filepath: file }).program);
  const tree = composition(file, source);
  // Verify the shared shell independently of each page's recorded snapshot.
  const elements = tree.map((line) => line.trim());
  if (name === "workspace-page" || name === "index") {
    assert.equal(
      elements.filter((tag) => tag.split(" ")[0] === "NavigationTrigger")
        .length,
      1,
      file + " 应只有一个共享侧栏入口",
    );
  }
  if (name !== "navigation-trigger") {
    assert.ok(
      !elements.some((tag) => tag.split(" ")[0] === "SidebarTrigger"),
      file + " 请使用共享导航入口",
    );
  }
  const sidebars = elements.filter((tag) => /^Sidebar(?: |$)/.test(tag));
  for (const sidebar of sidebars) {
    assert.match(
      sidebar,
      /\bvariant="floating"/,
      file + " 请使用产品统一的浮动导航",
    );
  }
  if (sidebars.length && name !== "index") {
    for (const role of [
      "WorkspacePage",
      "WorkspaceContent",
      "WorkspaceHeader",
    ]) {
      assert.ok(
        elements.some((tag) => tag.split(" ")[0] === role),
        file + " 缺少共享工作区布局 " + role,
      );
    }
  }
  assert.deepEqual(
    tree,
    entry.composition,
    file + " 官方组合有变化，逐项核对来源与差异",
  );
  for (const component of entry.uses) {
    assert.match(
      source,
      new RegExp("<" + component + "(?=[\\s/>])"),
      file + ": " + component,
    );
  }
  for (const [, child] of source.matchAll(
    /(?:from\s+|import\(\s*)["']\.\/([^"']+)["']/g,
  ))
    visit(child);
}
for (const file of fs
  .readdirSync(".")
  .filter((file) => file.endsWith(".html"))) {
  for (const [, name] of fs
    .readFileSync(file, "utf8")
    .matchAll(/src=["']\.?\/src\/([^"']+)\.tsx["']/g))
    visit(name);
}
assert.ok(reachable.size);
assert.deepEqual([...reachable].sort(), Object.keys(patterns).sort());
console.log("已核对入口可达的 UI 模块及组合声明", reachable.size);
const inventory = require("./ai-elements.json");
for (const [slug, [moduleName, evidence]] of Object.entries(inventory)) {
  assert.ok(evidence?.trim(), slug);
  if (moduleName === null) continue;
  assert.ok(reachable.has(moduleName), slug);
  assert.ok(
    patterns[moduleName].sources.includes(
      "https://ui.shadcn.com/docs/ai-elements/base/" + slug,
    ),
    slug,
  );
}
console.log("已核对 AI Elements 登记与入口", Object.keys(inventory).length);

// The two desktop bundles must always ship equivalent catalogs.
const zh=require("./zh.json"), en=require("./en.json");
assert.deepEqual(Object.keys(zh).sort(),Object.keys(en).sort());
for(const key of Object.keys(zh)){
 const vars=s=>(s.match(/{{\w+}}/g)??[]).sort();
 assert.ok(zh[key].trim() && en[key].trim(),key);
 assert.deepEqual(vars(zh[key]),vars(en[key]),key);
}
for(const name of reachable){
 const code=fs.readFileSync("src/"+name+".tsx","utf8");
 const parse=require("prettier/plugins/babel").parsers["babel-ts"];
 function check(node){
  if(!node||typeof node.type!=="string")return;
  if(["StringLiteral","JSXText","TemplateElement"].includes(node.type))
    assert.doesNotMatch(node.value?.cooked??node.value??"",/\p{Script=Han}/u,name+" 请将文案加入语言资源");
  for(const value of Object.values(node))Array.isArray(value)?value.forEach(check):check(value);
 }
 check(parse.parse(code,{filepath:name+".tsx"}).program);
}
console.log("双语资源与插值检查通过",Object.keys(en).length);
