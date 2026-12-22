"use strict";

// A table claim identifies an explicit body row and cell. Require a plain
// literal row so positions can be verified against the source, not just an AST.
function locateTableQuote(document, markdown, { line, cell, text }, attribution) {
  const table = document.children.find((node) => node.type === "Table"
    && node.loc.start.line < line && node.loc.end.line >= line);
  const row = table?.children.slice(1).find((node) => node.type === "TableRow" && node.loc.start.line === line);
  if (!row || row.loc.start.column !== 0 || !row.raw.startsWith("|") || !row.raw.endsWith("|")) return null;
  const [rowStart, rowEnd] = row.range;
  if (row.loc.end.line !== line || markdown.slice(rowStart, rowEnd) !== row.raw
      || markdown.slice(0, rowStart).split("\n").length !== line || markdown.split(/\r?\n/)[line - 1] !== row.raw
      || /[\p{C}\p{Zl}\p{Zp}]/u.test(row.raw) || /(?:c?spell|spell-?checker|LocalWords)\s*:/i.test(row.raw)) return null;

  const cells = row.raw.slice(1, -1).split("|");
  if (cells.length !== row.children.length || cells.length !== table.children[0].children.length
      || cell >= cells.length || cells[cell].trim() !== attribution) return null;

  let cursor = rowStart + 1;
  let quoteStart;
  for (const [index, raw] of cells.entries()) {
    const value = raw.trim();
    const children = row.children[index].children;
    if (!value) {
      if (children.length !== 0) return null;
    } else {
      const node = children[0];
      const start = cursor + raw.indexOf(value);
      if (children.length !== 1 || node.type !== "Str" || node.value !== value || node.raw !== value
          || node.range[0] !== start || node.range[1] !== start + value.length) return null;
      if (index === cell - 1) {
        const quote = /^([^「」]*)「([^「」]+)」[^「」]*$/u.exec(value);
        if (!quote || quote[2] !== text) return null;
        quoteStart = start + quote[1].length + 1 - rowStart;
      }
    }
    cursor += raw.length + 1;
  }
  if (quoteStart === undefined || hasRawHtml(document)) return null;
  return { line, row: row.raw, rowStart, span: [quoteStart, quoteStart + text.length] };
}

function hasRawHtml(document) {
  const pending = [document];
  while (pending.length) {
    const node = pending.pop();
    if (node.type === "Html" || node.type === "HtmlBlock") return true;
    for (const child of node.children || []) pending.push(child);
  }
  return false;
}

function expectedTableOutput(engine, before, path, table) {
  const spell = engine === "cspell";
  const output = spell ? before?.stdout : before?.stderr;
  const other = spell ? before?.stderr : before?.stdout;
  if (typeof output !== "string" || other !== "" || before.status !== (output ? 1 : 0)) return null;
  const prefix = (spell ? "" : "- ") + path + ":" + table.line + ":";
  const [quoteStart, quoteEnd] = table.span;
  const kept = [];
  for (const raw of output.split(/(?<=\n)/)) {
    const line = raw.replace(/\r?\n$/, "");
    if (/^- \.\.\. \d+ more violations$/.test(line)) return null;
    if (line.startsWith(prefix)) {
      const span = identifyDiagnostic(engine, line.slice(prefix.length), table.row);
      if (!span) return null;
      if (span[0] >= quoteStart && span[1] <= quoteEnd) continue;
      if (span[1] > quoteStart && span[0] < quoteEnd) return null;
    }
    kept.push(raw);
  }
  let contents = kept.join("");
  if (!spell && /^Markdown whitelist violations:\r?\n$/.test(contents)) contents = "";
  return { status: contents ? 1 : 0, stdout: spell ? contents : "", stderr: spell ? "" : contents };
}

function identifyDiagnostic(engine, description, row) {
  if (engine === "cspell") {
    const printed = /^([1-9]\d*) - Unknown word \(([A-Za-z]+)\)$/.exec(description);
    if (!printed) return null;
    const start = Number(printed[1]) - 1;
    const end = start + printed[2].length;
    return Number.isSafeInteger(start) && row.slice(start, end) === printed[2] ? [start, end] : null;
  }
  const printed = (engine === "whitelist"
    ? /^ '([^']+)' is not in tools\/lint\/markdown-whitelist\.yaml\.$/u
    : /^ '([^']+)' \((english|katakana)\) is not in tools\/lint\/markdown-whitelist\.yaml\.$/u).exec(description);
  if (!printed) return null;

  // Both checkers print the original surface form, not their normalized key.
  // Infer a position only for a supported spelling that occurs once, including
  // as a substring of a longer word. Never guess between repeated stems.
  const [, token, printedKind] = printed;
  const kind = /^[A-Za-z]+$/u.test(token) ? "english" : /^[ァ-ヺー・]+$/u.test(token) ? "katakana" : null;
  if (!kind || (printedKind && printedKind !== kind)) return null;
  const start = row.indexOf(token);
  return start >= 0 && row.indexOf(token, start + 1) === -1 ? [start, start + token.length] : null;
}

module.exports = { locateTableQuote, expectedTableOutput };
