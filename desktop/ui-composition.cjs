const parser = require("prettier/plugins/babel").parsers["babel-ts"];
module.exports = function composition(file, source) {
  const result = [];
  const code = (node) =>
    source.slice(node.start, node.end).replace(/\s+/g, " ");
  function visit(node, depth = 0) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "JSXOpeningElement") {
      const props = node.attributes.filter(
        (p) =>
          p.type === "JSXSpreadAttribute" ||
          /^(href|target|rel|linkSafety|components|remarkPlugins|delay|closeDelay|className|variant|size|align|side|orientation|inset|collapsible|appearance|color|radius|theme|sideOffset|alignOffset|alignItemWithTrigger|modal|closeOnClick|autoFocus|openOnHover|trapFocus|initialFocus|finalFocus|dismissible|loop|closeOnEscape)$/.test(
            p.name.name,
          ),
      );
      result.push(
        "  ".repeat(depth) + [code(node.name), ...props.map(code)].join(" "),
      );
    }
    for (const [key, value] of Object.entries(node)) {
      const level =
        depth + Number(node.type === "JSXElement" && key === "children");
      if (Array.isArray(value)) for (const child of value) visit(child, level);
      else visit(value, level);
    }
  }
  visit(parser.parse(source, { filepath: file }).program);
  return result;
};
