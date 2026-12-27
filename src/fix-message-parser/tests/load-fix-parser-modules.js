const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

module.exports = function load() {
  const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const template = read("fix-message-parser.template.html");
  const ctx = vm.createContext({ TextEncoder, TextDecoder, console });
  for (const file of ["text-utils", "i18n-ui-language-vi-en"]) {
    vm.runInContext(read("../data-workbench/js/core/" + file + ".js"), ctx);
  }
  vm.runInContext(read("../one-editor/js/log/log-merge-timeline-pure.js"), ctx);
  for (const [, file] of template.matchAll(/@include (js\/(?!ui\/|i18n\/)\S+\.js)/g)) {
    vm.runInContext(read(file), ctx, { filename: file });
  }
  return (expr, view) => {
    if (view) vm.runInContext(read("js/ui/" + view + ".js"), ctx);
    return vm.runInContext(expr, ctx);
  };
};
