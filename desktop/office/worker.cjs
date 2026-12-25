const {
  workerData: { format, bytes, change },
  parentPort,
} = require("node:worker_threads");
const type = format[0].toUpperCase() + format.slice(1);
async function run() {
  const lib = require("./dist/" + format + ".cjs");
  const read = lib["read" + type + "Bytes"];
  const doc = await read(bytes);
  if (!change) return { doc };
  const { value, index, slide, element, sheet, cell } = change;
  if (typeof value !== "string" || value.length > 1000000) throw Error();
  let op;
  if (
    format === "docx" &&
    doc.blocks.some(
      (b) => b.index === index && ["heading", "paragraph"].includes(b.type),
    )
  )
    op = { op: "set_text", block: index, text: value };
  if (
    format === "pptx" &&
    doc.slides.some(
      (s) =>
        s.index === slide &&
        s.elements.some((e) => e.id === element && e.type === "shape"),
    )
  )
    op = { op: "set_text", slide, element, text: value };
  if (
    format === "xlsx" &&
    doc.sheets.some((s) => s.name === sheet) &&
    /^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(cell)
  ) {
    const num =
      /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) &&
      value.replace(/\D/g, "").length <= 15;
    op = value.startsWith("=")
      ? { op: "set_formula", sheet, cell, formula: value }
      : {
          op: "set_cell",
          sheet,
          cell,
          value: num
            ? Number(value)
            : value.startsWith("'")
              ? value.slice(1)
              : value,
        };
  }
  if (!op) throw Error();
  const result = await lib["apply" + type + "Bytes"](bytes, [op]);
  if (!result.applied || result.bytes.length > 64 * 1024 * 1024) throw Error();
  await read(result.bytes);
  return { bytes: result.bytes };
}
run()
  .then((r) => parentPort.postMessage(r))
  .catch(() => parentPort.postMessage(null));
