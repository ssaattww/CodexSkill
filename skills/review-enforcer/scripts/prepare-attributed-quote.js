"use strict";

const { createHash } = require("node:crypto");
const { isUtf8 } = require("node:buffer");
const { locateTableQuote, expectedTableOutput } = require("./prepare-attributed-table-quote");
const engines = ["cspell", "whitelist", "sudachi"];

// Only the trusted caller supplies the pin. Never read it from a checkout,
// command-line flag, environment variable, document or declaration.
function checkAttributedQuote(request, pin, lint) {
  return checkAgainstBaseline(request, pin, lint, lint(request.bytes));
}

// A caller outside the proposed checkout must supply a synchronous,
// read-only lookup of the current approval and source together. This adapter
// does not authenticate the caller and never caches a previous decision.
function checkAttributedQuoteWithApproval({ relativePath, bytes, claim }, readApprovedRecord, lint, checkSpelling = true) {
  const baseline = lint(bytes);
  const keepOriginal = (error) => ({ results: baseline, ranges: [], error });
  if (claim === undefined) return keepOriginal(null);
  if (!isQuoteClaim(claim)) return keepOriginal("invalid-claim");
  if (!isMarkdownRelativePath(relativePath) || claim.path !== relativePath) {
    return keepOriginal("target-mismatch");
  }

  const key = { path: relativePath, line: claim.line, sourceId: claim.sourceId, version: claim.version };
  if (claim.cell !== undefined) key.cell = claim.cell;
  let approval;
  try {
    approval = readApprovedRecord(key);
  } catch {
    return keepOriginal("approval-unavailable");
  }
  if (approval === null) return keepOriginal("missing-approval");
  if (!approval?.pin) return keepOriginal("approval-unavailable");
  return checkAgainstBaseline({ relativePath, bytes, claim, source: approval.source },
    approval.pin, lint, baseline, checkSpelling);
}

function checkAgainstBaseline(request, pin, lint, baseline, checkSpelling = true) {
  const activeEngines = checkSpelling ? engines : engines.filter(name => name !== "cspell");
  const prepared = prepare(request, pin);
  if (!prepared.ranges.length) return { results: baseline, ranges: [], error: prepared.error };

  // On a table row, prove which individual baseline diagnostics are inside
  // the quote before letting any engine inspect the masked version.
  const expected = prepared.table && activeEngines.map((engine) => (
    expectedTableOutput(engine, baseline[engine], request.relativePath, prepared.table)
  ));
  if (expected?.some((result) => result === null)) {
    return { results: baseline, ranges: [], error: "ambiguous-diagnostics" };
  }

  // Link exclusions and configurable patterns can span lines. A mask must
  // never alter any other diagnostic, even if the Markdown AST was exact.
  const candidate = lint(prepared.input);
  for (const [index, engine] of activeEngines.entries()) {
    const after = candidate[engine];
    const preserved = expected
      ? after && ["stdout", "stderr", "status"].every((field) => after[field] === expected[index][field])
      : preservesProse(engine, baseline[engine], after, request.relativePath, prepared.quotedLines);
    if (!preserved) return { results: baseline, ranges: [], error: "diagnostics-changed" };
  }
  return { results: candidate, ranges: prepared.ranges, error: null };
}

function preservesProse(engine, before, after, relativePath, quotedLines) {
  const spell = engine === "cspell";
  const stream = spell ? "stdout" : "stderr";
  const other = spell ? "stderr" : "stdout";
  if (!before || !after || before[other] !== "" || after[other] !== ""
      || typeof before[stream] !== "string" || typeof after[stream] !== "string") return false;

  const prefix = (spell ? "" : "- ") + relativePath + ":";
  let expected = before[stream].split("\n").filter((line) => {
    if (!line.startsWith(prefix)) return true;
    const end = line.indexOf(":", prefix.length);
    return end === -1 || !quotedLines.has(line.slice(prefix.length, end));
  }).join("\n");
  if (!spell && /^Markdown whitelist violations:\r?\n$/.test(expected)) expected = "";
  return before.status === (before[stream] ? 1 : 0) && after.status === (expected ? 1 : 0)
    && after[stream] === expected;
}

function prepare({ relativePath, bytes, claim, source }, pin) {
  const unchanged = (error) => ({ ranges: [], error });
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
      || claim.cell !== pin.cell || !isMarkdownRelativePath(relativePath)) {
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
  const attribution = speaker + " → " + recipient + "（" + sourceId + "@" + version + "）";
  if (claim.cell !== undefined) {
    const table = locateTableQuote(document, markdown, claim, attribution);
    if (!table) return unchanged("invalid-block");
    const throughRow = markdown.slice(0, table.rowStart + table.row.length);
    if (/\][(:]|[\u0085\p{Zl}\p{Zp}]/u.test(throughRow)) return unchanged("ambiguous-lines");
    return { ...maskSourceSpans(markdown, [table.span.map((offset) => table.rowStart + offset)]), table, error: null };
  }

  const blocks = document.children;
  const index = blocks.findIndex((b) => b.type === "BlockQuote" && b.loc.start.line === line);
  const lead = blocks[index - 1];
  const block = blocks[index];
  if (index < 1 || lead.raw !== attribution || paragraphText(lead) !== attribution
      || lead.loc.start.column !== 0 || block.loc.start.column !== 0
      || block.children.length !== 1 || paragraphText(block.children[0]) !== text
      || (lead.range[0] !== 0 && !/\n\r?\n$/.test(markdown.slice(0, lead.range[0])))
      || !/^\r?\n\r?\n$/.test(markdown.slice(lead.range[1], block.range[0]))
      || !/^(?:\r?\n(?:\r?\n|$)|$)/.test(markdown.slice(block.range[1]))) {
    return unchanged("invalid-block");
  }
  // Retain the physical line endings. Every line must have an explicit
  // prefix and exactly match its corresponding line in the approved record.
  const rows = block.raw.split(/(\r?\n)/);
  const originalLines = text.split("\n");
  if (rows.length !== 2 * originalLines.length - 1
      || !originalLines.every((wording, index) => rows[index * 2] === "> " + wording)) {
    return unchanged("invalid-block");
  }
  // A raw HTML container can hide an otherwise top-level paragraph. Also
  // reject repeated quotations inside containers such as lists and quotes.
  const pending = [document];
  let occurrences = 0;
  while (pending.length) {
    const node = pending.pop();
    if (node.type === "Html" || node.type === "HtmlBlock") return unchanged("unsupported-layout");
    if (node.type === "BlockQuote" && node.children.some((child) => paragraphText(child) === text)) occurrences++;
    for (const child of node.children || []) pending.push(child);
  }
  if (occurrences !== 1) return unchanged("duplicate-block");

  const [blockStart, blockEnd] = block.range;
  const [start, end] = block.children[0].range;
  if (markdown.slice(...lead.range) !== attribution || markdown.slice(blockStart, blockEnd) !== block.raw
      || markdown.slice(0, blockStart).split("\n").length !== line
      || block.loc.end.line !== line + originalLines.length - 1
      || start !== blockStart + 2 || end !== blockEnd) {
    return unchanged("range-mismatch");
  }
  // The JS checker strips code before removing link destinations, which
  // can also remove newlines. Even a visible ')' may not close a link.
  // Trust its line number only when no such opener precedes the line end.
  if (/\][(:]/.test(markdown.slice(0, end))) return unchanged("ambiguous-lines");

  return maskQuoteRows(markdown, blockStart, rows, line);
}

function maskQuoteRows(markdown, rowStart, rows, firstLine) {
  const sourceSpans = [];
  const quotedLines = new Set();
  for (let i = 0; i < rows.length; i += 2) {
    const end = rowStart + rows[i].length;
    quotedLines.add(String(firstLine + sourceSpans.length));
    sourceSpans.push([rowStart + 2, end]);
    rowStart = end + (rows[i + 1]?.length ?? 0);
  }
  return { ...maskSourceSpans(markdown, sourceSpans), quotedLines, error: null };
}

function maskSourceSpans(markdown, spans) {
  const chunks = [];
  const ranges = [];
  let cursor = 0;
  let scalarOffset = 0;
  for (const [start, end] of spans) {
    const prefix = markdown.slice(cursor, start);
    const length = Array.from(markdown.slice(start, end)).length;
    const scalarStart = scalarOffset + Array.from(prefix).length;
    scalarOffset = scalarStart + length;
    ranges.push([scalarStart, scalarOffset]);
    chunks.push(prefix, " ".repeat(length));
    cursor = end;
  }
  chunks.push(markdown.slice(cursor));
  return { input: Buffer.from(chunks.join("")), ranges };
}

function isQuoteClaim(claim) {
  return !!claim && [claim.speaker, claim.recipient, claim.sourceId, claim.version].every(isLabel)
    && typeof claim.text === "string" && claim.text.split("\n").every(isSingleLine)
    && Number.isSafeInteger(claim.line) && claim.line >= 3
    && (claim.cell === undefined || (Number.isSafeInteger(claim.cell) && claim.cell >= 1 && !claim.text.includes("\n")));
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

function paragraphText(node) {
  if (node.type !== "Paragraph" || node.children.length !== 1 || node.children[0].type !== "Str") return null;
  return node.children[0].value.replace(/\r\n/g, "\n");
}

module.exports = { checkAttributedQuote, checkAttributedQuoteWithApproval };
