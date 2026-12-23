"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");

// The hook supplies only its already-selected batch. The optional single-document
// route is for a trusted in-process caller; the CLI cannot populate its inputs.
function checkSelectedMarkdown(files, ordinary, quotation, currentCatalogue) {
  if (currentCatalogue !== undefined) return prepareSelectedFixedSource(files, ordinary, quotation, currentCatalogue)();
  const normal = ordinary();
  if (!quotation || quotation.claim === undefined) return { normal, quote: null };
  if (files.length !== 1 || files[0] !== quotation.claim?.path) {
    return { normal, quote: { ranges: [], error: "target-mismatch" } };
  }
  const { root, claim, readApprovedRecord } = quotation;
  const relativePath = files[0];
  if (!relativePath.endsWith(".md") || /[\\:\p{C}]/u.test(relativePath)
      || relativePath.split("/").some(part => ["", ".", ".."].includes(part))) {
    return { normal, quote: { ranges: [], error: "target-mismatch" } };
  }
  try {
    return { normal, quote: inspectQuote(root, relativePath, claim, readApprovedRecord) };
  } catch {
    return { normal, quote: { ranges: [], error: "quote-check-unavailable" } };
  }
}

function inspectQuote(root, relativePath, claim, readApprovedRecord, bytes = fs.readFileSync(path.join(root, relativePath)),
  {python = "python3", checkSpelling = true} = {}) {
  const lint = input => {
    const run = (command, script, args) => {
      const result = spawnSync(command, [path.join(__dirname, script), ...args],
        { cwd: root, input, encoding: "utf8" });
      if (result.error || ![0,1].includes(result.status)) throw result.error || new Error("lint interrupted");
      if (result.status === 1 && (script === "run-cspell-markdown.js"
          ? result.stderr !== "" : !result.stderr.startsWith("Markdown whitelist violations:"))) {
        throw new Error("checker failed without producing expected diagnostics");
      }
      return { status: result.status, stdout: result.stdout, stderr: result.stderr };
    };
    return {
      ...(checkSpelling ? {cspell: run(process.execPath, "run-cspell-markdown.js", ["--no-color", "--no-progress", "--no-summary", "stdin://" + relativePath])} : {}),
      whitelist: run(process.execPath, "check-markdown-whitelist.js", ["--stdin", relativePath]),
      sudachi: run(python, "check-markdown-whitelist-sudachi.py", ["--stdin", relativePath])
    };
  };
  return require("./prepare-attributed-quote").checkAttributedQuoteWithApproval(
    { relativePath, bytes, claim }, readApprovedRecord, lint, checkSpelling);
}

if (require.main === module) {
  if (process.argv[2] !== "--files" || process.argv.length < 4) throw new Error("Expected --files and selected Markdown paths");
  checkSelectedMarkdown(process.argv.slice(3), () => require("./check-markdown-whitelist"));
}

// Only the external caller supplies the configured catalogue in a separate
// argument. A declaration (third argument) cannot name its own authority.
function prepareSelectedFixedSource(files, ordinary, quotation, currentCatalogue) {
  if (quotation?.claim === undefined) return () => ({ normal: ordinary(), quote: null });
  const { root, claim } = quotation;
  return require("./check-selected-fixed-source").withFixedSource(root, claim, currentCatalogue,
    reader => checkSelectedMarkdown(files, ordinary, { root, claim, readApprovedRecord: reader }));
}

module.exports = { inspectQuote, checkSelectedMarkdown, prepareSelectedFixedSource };
