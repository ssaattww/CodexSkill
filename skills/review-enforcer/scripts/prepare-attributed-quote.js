"use strict";

const { createHash } = require("node:crypto");
const { isUtf8 } = require("node:buffer");

// Only the trusted caller supplies the pin. Never read it from a checkout,
// command-line flag, environment variable, document or declaration.
function checkAttributedQuote(request, pin, lint) {
  return checkAgainstBaseline(request, pin, lint, lint(request.bytes));
}

// A caller outside the proposed checkout must supply a synchronous,
// read-only lookup of the current approval and source together. This adapter
// does not authenticate the caller and never caches a previous decision.
function checkAttributedQuoteWithApproval({ relativePath, bytes, claim }, readApprovedRecord, lint) {
  const baseline = lint(bytes);
  const keepOriginal = (error) => ({ results: baseline, range: null, error });
  if (claim === undefined) return keepOriginal(null);
  if (!isQuoteClaim(claim)) return keepOriginal("invalid-claim");
  if (!isMarkdownRelativePath(relativePath) || claim.path !== relativePath) {
    return keepOriginal("target-mismatch");
  }

  const key = { path: relativePath, line: claim.line, sourceId: claim.sourceId, version: claim.version };
  let approval;
  try {
    approval = readApprovedRecord(key);
  } catch {
    return keepOriginal("approval-unavailable");
  }
  if (approval === null) return keepOriginal("missing-approval");
  if (!approval?.pin) return keepOriginal("approval-unavailable");
  return checkAgainstBaseline({ relativePath, bytes, claim, source: approval.source },
    approval.pin, lint, baseline);
}

function checkAgainstBaseline(request, pin, lint, baseline) {
  const prepared = prepare(request, pin);
  if (!prepared.range) return { results: baseline, range: null, error: prepared.error };

  // Link exclusions and configurable patterns can span lines. A mask must
  // never alter any other diagnostic, even if the Markdown AST was exact.
  const candidate = lint(prepared.input);
  for (const engine of ["cspell", "whitelist", "sudachi"]) {
    if (!preservesProse(engine, baseline[engine], candidate[engine], request)) {
      return { results: baseline, range: null, error: "diagnostics-changed" };
    }
  }
  return { results: candidate, range: prepared.range, error: null };
}

function preservesProse(engine, before, after, { relativePath, claim }) {
  const spell = engine === "cspell";
  const stream = spell ? "stdout" : "stderr";
  const other = spell ? "stderr" : "stdout";
  if (!before || !after || before[other] !== "" || after[other] !== ""
      || typeof before[stream] !== "string" || typeof after[stream] !== "string") return false;

  const prefix = (spell ? "" : "- ") + relativePath + ":" + claim.line + ":";
  let expected = before[stream].split("\n").filter((line) => !line.startsWith(prefix)).join("\n");
  if (!spell && expected === "Markdown whitelist violations:\n") expected = "";
  return before.status === (before[stream] ? 1 : 0) && after.status === (expected ? 1 : 0)
    && after[stream] === expected;
}

function prepare({ relativePath, bytes, claim, source }, pin) {
  const unchanged = (error) => ({ range: null, error });
  if (claim === undefined && source === undefined && pin === undefined) return unchanged(null);
  if (!pin || pin.active !== true) return unchanged("missing-approval");
  if (!isQuoteClaim(claim)) return unchanged("invalid-claim");
  if (claim.sourceId !== pin.sourceId || claim.version !== pin.version) return unchanged("source-version");
  if (!Buffer.isBuffer(source) || createHash("sha256").update(source).digest("hex") !== pin.sha256) {
    return unchanged("source-digest");
  }

  // One canonical UTF-8 record. Compare bytes, not parsed fields from
  // potentially different records, duplicate JSON keys or normalized text.
  const { sourceId, version, speaker, recipient, text, line } = claim;
  const record = JSON.stringify({ sourceId, version, speaker, recipient, text });
  if (!source.equals(Buffer.from(record))) return unchanged("source-record");
  if (relativePath !== pin.path || relativePath !== claim.path || line !== pin.line
      || !isMarkdownRelativePath(relativePath)) {
    return unchanged("target-mismatch");
  }
  if (!Buffer.isBuffer(bytes) || !isUtf8(bytes)) return unchanged("invalid-utf8");
  const markdown = bytes.toString("utf8");
  if (markdown.startsWith("\uFEFF") || /\r(?!\n)/.test(markdown)) return unchanged("unsupported-layout");

  let document;
  try {
    document = require("@textlint/markdown-to-ast").parse(markdown);
  } catch {
    return unchanged("parser-unavailable");
  }
  const blocks = document.children;
  const index = blocks.findIndex((b) => b.type === "BlockQuote" && b.loc.start.line === line);
  const attribution = speaker + " → " + recipient + "（" + sourceId + "@" + version + "）";
  const lead = blocks[index - 1];
  const block = blocks[index];
  if (index < 1 || !plainParagraph(lead, attribution) || lead.loc.start.column !== 0
      || block.loc.start.column !== 0 || block.raw !== "> " + text
      || block.children.length !== 1 || !plainParagraph(block.children[0], text)
      || (lead.range[0] !== 0 && !/\n\r?\n$/.test(markdown.slice(0, lead.range[0])))
      || !/^\r?\n\r?\n$/.test(markdown.slice(lead.range[1], block.range[0]))
      || !/^(?:\r?\n(?:\r?\n|$)|$)/.test(markdown.slice(block.range[1]))) {
    return unchanged("invalid-block");
  }
  // A raw HTML container can hide an otherwise top-level paragraph. Also
  // reject repeated quotations inside containers such as lists and quotes.
  const pending = [document];
  let occurrences = 0;
  while (pending.length) {
    const node = pending.pop();
    if (node.type === "Html" || node.type === "HtmlBlock") return unchanged("unsupported-layout");
    if (node.type === "BlockQuote" && node.children.some((c) => c.raw === text)) occurrences++;
    for (const child of node.children || []) pending.push(child);
  }
  if (occurrences !== 1) return unchanged("duplicate-block");

  const [start, end] = block.children[0].range;
  if (markdown.slice(...lead.range) !== attribution || markdown.slice(...block.range) !== block.raw
      || start !== block.range[0] + 2 || end !== block.range[1] || markdown.slice(start, end) !== text) {
    return unchanged("range-mismatch");
  }
  // The JS checker strips code before removing link destinations, which
  // can also remove newlines. Even a visible ')' may not close a link.
  // Trust its line number only when no such opener precedes the line end.
  if (/\][(:]/.test(markdown.slice(0, end))) return unchanged("ambiguous-lines");

  const before = markdown.slice(0, start);
  const offset = Array.from(before).length;
  const length = Array.from(text).length;
  return {
    input: Buffer.from(before + " ".repeat(length) + markdown.slice(end)),
    range: [offset, offset + length],
    error: null
  };
}

function isQuoteClaim(claim) {
  return !!claim && [claim.speaker, claim.recipient, claim.sourceId, claim.version].every(isLabel)
    && isSingleLine(claim.text) && Number.isSafeInteger(claim.line) && claim.line >= 3;
}

function isMarkdownRelativePath(path) {
  return typeof path === "string" && path.endsWith(".md") && !/[\\:\p{C}]/u.test(path)
    && !path.split("/").some((part) => ["", ".", ".."].includes(part));
}

function isLabel(value) {
  return typeof value === "string" && /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(value);
}

function isSingleLine(text) {
  return typeof text === "string" && text.length > 0 && text.trim() === text
    && !/[\p{C}\p{Zl}\p{Zp}]/u.test(text) && !/(?:c?spell|spell-?checker|LocalWords)\s*:/i.test(text);
}

function plainParagraph(node, text) {
  return node.type === "Paragraph" && node.raw === text && node.children.length === 1
    && node.children[0].type === "Str" && node.children[0].value === text;
}

module.exports = { checkAttributedQuote, checkAttributedQuoteWithApproval };
