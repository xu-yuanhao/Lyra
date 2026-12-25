const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Worker } = require("node:worker_threads");
const { zipSync, strToU8 } = require("fflate");

test("PowerPoint uses presentation order and excludes unreferenced slides", async () => {
  const bytes = zipSync({
    "ppt/presentation.xml": strToU8(
      '<p:presentation xmlns:p="urn:slides" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="300" r:id="second"/><p:sldId id="301" r:id="first"/></p:sldIdLst></p:presentation>',
    ),
    "ppt/_rels/presentation.xml.rels": strToU8(
      '<Relationships xmlns="urn:rels"><Relationship Id="first" Target="slides/slide1.xml"/><Relationship Id="second" Target="/ppt/slides/slide2.xml"/></Relationships>',
    ),
    ...Object.fromEntries(
      [1, 2, 3].map((n) => [
        "ppt/slides/slide" + n + ".xml",
        strToU8('<a:p xmlns:a="urn:slide"><a:t>Slide ' + n + "</a:t></a:p>"),
      ]),
    ),
  });
  const data = await new Promise((resolve, reject) => {
    const worker = new Worker(require.resolve("./document-worker.cjs"), {
      workerData: { bytes, format: "pptx" },
    });
    worker.once("message", resolve);
    worker.once("error", reject);
  });
  assert.deepEqual(
    JSON.parse(Buffer.from(data)).pages.map((page) => page.rows[0][0]),
    ["Slide 2", "Slide 1"],
  );
});
