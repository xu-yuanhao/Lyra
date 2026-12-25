const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const a = require("./office/dist/office.test-fixtures.cjs"),
  { request } = require("./office/service.cjs");
for (const [fmt, source, edit, get] of [
  ["docx", a.helloDocx, { index: 0 }, (d) => d.blocks[0].preview],
  [
    "xlsx",
    a.helloSheet,
    { cell: "A1", sheet: "Sheet1" },
    (d) => d.sheets[0].cells[0].value,
  ],
  [
    "pptx",
    a.helloDeck,
    { slide: 0, element: "e_2" },
    (d) => d.slides[0].elements[0].preview,
  ],
])
  test(fmt + " real read, write, reopen, stale edit", async (t) => {
    const dir = await fs.mkdtemp(
      path.join(require("node:os").tmpdir(), "lyra-test-"),
    );
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, "测试." + fmt);
    await fs.writeFile(file, source());
    const open = async () => require("./media.cjs")(file, await fs.stat(file));
    const first = await open(),
      second = await open();
    assert.equal(first.format, fmt);
    const value = "修改内容 / updated";
    await request(first.ticket, { ...edit, value });
    await assert.rejects(
      request(second.ticket, { ...edit, value: "overwrite" }),
    );
    assert.equal(get(await request((await open()).ticket)), value);
  });

test("Office limits and mismatched packages", async () => {
  await assert.rejects(
    require("./media.cjs")("large.xlsx", {
      size: 64 * 1024 * 1024 + 1,
      isFile: () => true,
    }),
  );
  await assert.rejects(
    require("./office/service.cjs").issue(
      "wrong.pptx",
      {},
      "pptx",
      a.helloDocx(),
    ),
  );
});
test("Excel formula is calculated and preserved through the desktop save path", async (t) => {
  const dir = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "lyra-formula-"),
  );
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "sheet.xlsx");
  await require("./office/dist/xlsx.cjs").applyXlsxFile(file, [
    { op: "create_xlsx" },
  ]);
  const doc = await require("./media.cjs")(file, await fs.stat(file));
  require("./office/service.cjs").bind(doc);
  const after = await request(doc.ticket, {
    sheet: "Sheet1",
    cell: "C2",
    value: "=1+2",
  });
  assert.equal(doc.ticket, after.ticket);
  assert.deepEqual((await request(after.ticket)).sheets[0].cells[0], {
    address: "C2",
    formula: "=1+2",
    value: 3,
  });
});

test("trusted Office batch creates and edits a document without partial writes", async (t) => {
  const dir = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "lyra-batch-"),
  );
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "new.docx");
  const run = (ops) => require("./office/batch.cjs")({ path: file, ops });
  await run([{ op: "create_docx", markdown: "Hello" }]);
  await run([
    { op: "set_text", block: 0, text: "Word" },
    { op: "set_header_footer", kind: "header", text: "Report" },
  ]);
  assert.equal((await run()).blocks[0].preview, "Word");
  const bytes = await fs.readFile(file);
  await assert.rejects(
    run([
      { op: "set_text", block: 0, text: "Partial" },
      { op: "set_text", block: 999, text: "Refused" },
    ]),
  );
  assert.deepEqual(await fs.readFile(file), bytes);
});
