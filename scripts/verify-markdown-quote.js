"use strict";

// Offline validation only. The synthetic pin is never loaded by any lint gate.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const scripts = path.resolve(__dirname, "../skills/review-enforcer/scripts");
const { checkAttributedQuote, checkAttributedQuoteWithApproval } = require(path.join(scripts, "prepare-attributed-quote"));

const relativePath = "docs/sample.md";
const text = "フラミポを qztrouva に伝えて。⚽🦆";
const record = { sourceId: "資料", version: "v3", speaker: "甲", recipient: "乙", text };
const claim = { ...record, path: relativePath, line: 5 };
// A frozen synthetic record, not generated from the requested attribution.
const source = Buffer.from('{"sourceId":"資料","version":"v3","speaker":"甲","recipient":"乙","text":"フラミポを qztrouva に伝えて。⚽🦆"}');
const pin = Object.freeze({
  active: true, path: relativePath, line: 5, sourceId: "資料", version: "v3",
  sha256: "769205fedc1b849bee06f4ef5a32ae2a94d29fbf6aa08b25bc580c5db45b7359"
});
const lead = "甲 → 乙（資料@v3）";
const quote = "> " + text;
const prose = "🦆 qztrouva フラミポ";
const link = "[zqxokword](https://example.org/linkwrongspelling) と `codewrongspelling`";
const lines = [prose, "", lead, "", quote, "", prose, "", "> qztrouva", "", link, ""];
const document = lines.join("\n");
const request = { relativePath, bytes: Buffer.from(document), claim, source };
const rejected = {};
const args = process.argv.slice(2);
const japaneseOnly = args.length === 1 && args[0] === "--japanese-boundaries";
const fixedOnly = args.length === 1 && args[0] === "--fixed-source-entry";
const entryOnly = args.length === 1 && args[0] === "--entry-recheck";
assert.ok(fixedOnly || entryOnly || japaneseOnly || args.length === 0 || (args.length === 3 && args[0] === "--duck-fixed"),
  "Usage: node scripts/verify-markdown-quote.js [--fixed-source-entry | --entry-recheck | --japanese-boundaries | --duck-fixed <baseline.md> <preservation.json>]");
const duckRecords = args[0] === "--duck-fixed" ? readDuckFixedRecords(args[1], args[2]) : null;
function reject(name, reason, changes, approval = pin) {
  const item = { ...request, ...changes };
  const seen = [];
  const result = checkAttributedQuote(item, approval, (input) => seen.push(input));
  assert.equal(result.error, reason, name);
  assert.deepEqual(result.ranges, [], name);
  assert.deepEqual(seen, [item.bytes], name);
  rejected[name] = reason;
}

reject("self-approval", "missing-approval", { claim: { ...claim, verified: true, pin } }, null);
reject("revoked", "missing-approval", {}, { ...pin, active: false });
reject("unavailable", "source-digest", { source: undefined });
reject("digest", "source-digest", { source: Buffer.concat([source, Buffer.from("\n")]) });
reject("version", "source-version", { claim: { ...claim, version: "v4" } });
reject("other-source", "source-version", { claim: { ...claim, sourceId: "別" } });
for (const key of ["speaker", "recipient", "sourceId", "version", "line", "text"]) {
  reject("missing-" + key, "invalid-claim", { claim: { ...claim, [key]: undefined } });
}
for (const key of ["speaker", "recipient", "text"]) {
  reject("changed-" + key, "source-record", { claim: { ...claim, [key]: "別" } });
}
reject("renamed", "target-mismatch", { relativePath: "other.md" });
reject("moved-claim", "target-mismatch", { claim: { ...claim, line: 9 } });
reject("bad-utf8", "invalid-utf8", { bytes: Buffer.from([0xff]) });
reject("bom", "unsupported-layout", { bytes: Buffer.from("\uFEFF" + document) });
reject("hidden", "unsupported-layout", { bytes: Buffer.from(document.replace(prose, "<div hidden>") + "</div>") });
reject("wrong-lead", "invalid-block", { bytes: Buffer.from(document.replace("甲 → 乙", "乙 → 甲")) });
reject("moved-text", "invalid-block", { bytes: Buffer.from("\n" + document) });
for (const [name, replacement] of Object.entries({
  prose: text, inline: "「" + text + "」", table: "| " + quote + " |",
  nested: ">" + quote, code: "~~~\n" + quote + "\n~~~", comment: "<!-- " + quote + " -->",
  shortened: quote.slice(0, -2), appended: quote + "追記", lazy: quote + "\n続き", multiline: quote + "\n> 続き"
})) {
  reject(name, "invalid-block", { bytes: Buffer.from(document.replace(quote, replacement)) });
}
reject("duplicate", "duplicate-block", { bytes: Buffer.from(document + "\n" + quote) });
reject("duplicate-nested", "duplicate-block", { bytes: Buffer.from(document + "\n>" + quote) });

reject("earlier-link", "ambiguous-lines", { bytes: Buffer.from(document.replace(prose, "[確認](資料)")) });
reject("earlier-reference", "ambiguous-lines", { bytes: Buffer.from(document.replace(prose, "[確認]: 資料")) });

const root = fs.mkdtempSync(path.join(os.tmpdir(), "quote-check-"));
function run(file, args, input) {
  const command = file.endsWith(".py") ? "python3" : process.execPath;
  const result = spawnSync(command, [path.join(scripts, file), ...args], { cwd: root, encoding: "utf8", input });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const checks = {
  cspell: ["run-cspell-markdown.js", ["--no-color", "--no-progress", "--no-summary"]],
  whitelist: ["check-markdown-whitelist.js", []],
  sudachi: ["check-markdown-whitelist-sudachi.py", []]
};
function lint(input) {
  const outcomes = {};
  for (const [name, [script, flags]] of Object.entries(checks)) {
    const args = name === "cspell" ? [...flags, "stdin://" + relativePath] : ["--stdin", relativePath];
    outcomes[name] = run(script, args, input);
  }
  return outcomes;
}

function select(bytes) {
  fs.writeFileSync(path.join(root, relativePath), bytes);
  const selected = run("list-markdown-targets.js", ["--files", "ignored.md", relativePath]);
  assert.deepEqual(selected, { status: 0, stdout: relativePath + "\n", stderr: "" });
}

function verify(inputLines, eol, onlyQuote) {
  const bytes = Buffer.from(inputLines.join(eol));
  select(bytes);
  const normal = checkAttributedQuote({ relativePath, bytes }, undefined, lint);
  assert.deepEqual(normal.ranges, []);
  assert.equal(normal.error, null);
  assertUnchangedLints({ ...request, bytes }, normal.results, { ...pin, active: false }, "missing-approval");
  assertUnchangedLints({ ...request, bytes, source: undefined }, normal.results, pin, "source-digest");
  const seen = [];
  const approved = checkAttributedQuote({ ...request, bytes }, pin, (input) => {
    seen.push(input);
    return lint(input);
  });
  assert.equal(approved.error, null);
  assert.equal(approved.ranges.length, 1);
  const [range] = approved.ranges;
  assert.equal(Array.from(bytes.toString()).slice(...range).join(""), text);
  assert.deepEqual(seen, [bytes, Buffer.from(bytes.toString().replace(text, " ".repeat(Array.from(text).length)))]);
  const evidence = { range, results: {} };
  for (const [name, [script, flags]] of Object.entries(checks)) {
    const spell = name === "cspell";
    const before = run(script, spell ? [...flags, relativePath] : ["--files", relativePath]);
    assert.equal(before.status, 1, JSON.stringify(before));
    assert.deepEqual(normal.results[name], before);
    const after = approved.results[name];
    assert.equal(after.status, onlyQuote ? 0 : 1, JSON.stringify(after));
    assert.match(before.stdout + before.stderr, /docs\/sample\.md:5:.*qztrouva/);
    if (onlyQuote) {
      assert.equal(after.stdout + after.stderr, "");
    } else {
      for (const stream of ["stdout", "stderr"]) {
        assert.equal(after[stream], before[stream].split("\n").filter((line) => !line.includes("docs/sample.md:5:")).join("\n"));
      }
      if (spell) {
        for (const location of ["1:4", "7:4", "9:3"]) assert.ok(after.stdout.includes(relativePath + ":" + location + " "));
      } else {
        for (const line of [1, 7]) assert.ok(after.stderr.includes(relativePath + ":" + line + ": 'フラミポ'"));
      }
    }
    evidence.results[name] = { before, after };
  }
  if (onlyQuote) {
    // Windows Sudachi writes CRLF diagnostics even when the document uses LF.
    const windowsBaseline = { ...normal.results, sudachi: {
      ...normal.results.sudachi, stderr: normal.results.sudachi.stderr.replace(/\r?\n/g, "\r\n")
    } };
    const replayed = checkAttributedQuote({ ...request, bytes }, pin,
      (input) => input.equals(bytes) ? windowsBaseline : approved.results);
    assert.deepEqual(replayed, approved, "quote-only Sudachi output with CRLF");
  }
  assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), bytes);
  return evidence;
}

function readPinnedFile(file, sha256, label) {
  let bytes;
  try {
    bytes = fs.readFileSync(file);
  } catch (error) {
    throw new Error(label + ": cannot read fixed record (" + error.code + ")");
  }
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, label + ": SHA-256 mismatch");
  return bytes.toString("utf8");
}

function readDuckFixedRecords(baselineFile, preservationFile) {
  const version = "f5482ab85d49832a21ef6029d6aa3354f6c7c4f4";
  const baseline = readPinnedFile(baselineFile, "5ab0a5ed7b9f97ce4ccd6e3090f1e803800925107c2ca786eb06d6467d332807", "Duck baseline");
  const preservation = JSON.parse(
    readPinnedFile(preservationFile, "ed62f9bb59316f0e107ba18e98d89b633179c763ea00ec1c1e6490c4cb75b071", "Duck preservation report")
  );
  assert.equal(preservation.baseline_sha, version);
  assert.equal(preservation.file, "feedback-points/feedback-points.md");
  assert.equal(preservation.original_quotes.length, 2);
  const rows = baseline.split(/\r?\n/);
  return ["FP-001", "FP-002"].map((id, index) => {
    const row = rows.findIndex((line) => line.startsWith("| " + id + " |"));
    assert.notEqual(row, -1, id);
    const cell = rows[row].split("|").at(-2).trim();
    // The approved, pinned historical cell records a user instruction and
    // its date, not a recipient. Do not infer one from the quoted text.
    const matched = /^user instruction \d{4}-\d{2}-\d{2}: (「[^「」]+」)$/u.exec(cell);
    assert.ok(matched && matched[1] === preservation.original_quotes[index], id + ": quotation mismatch");
    return { id, version, speaker: "利用者", text: matched[1].slice(1, -1), sourceLine: row + 1 };
  });
}

function assertUnchangedLints(item, baseline, approval, reason) {
  let calls = 0;
  const actual = checkAttributedQuote(item, approval, (provided) => {
    assert.deepEqual(provided, item.bytes);
    calls++;
    return baseline;
  });
  assert.equal(calls, 1);
  assert.deepEqual(actual, { results: baseline, error: reason, ranges: [] });
  assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), item.bytes);
}

function verifyWarningsOnLines(baseline, lines, count) {
  return Object.fromEntries(Object.entries(baseline).map(([name, { status, stdout, stderr }]) => {
    assert.equal(status, 1);
    const diagnostics = (stdout + stderr).split("\n");
    const counts = lines.map((line) => diagnostics.filter(
      (row) => row.includes(relativePath + ":" + line + ":") && row.includes("qztrouva")).length);
    assert.deepEqual(counts, lines.map(() => count), name);
    return [name, { status, unknownWordCounts: counts }];
  }));
}

function verifySameLineTable() {
  const bytes = Buffer.from([prose, "", lead, "", "| 引用 | 本文 |", "| --- | --- |",
    "| 「" + text + "」 | qztrouva |", ""].join("\n"));
  select(bytes);
  const baseline = lint(bytes);
  assertUnchangedLints({ ...request, bytes, claim: { ...claim, line: 7 } },
    baseline, { ...pin, line: 7 }, "invalid-block");
  return { decision: "invalid-block", engineResults: verifyWarningsOnLines(baseline, [7], 2) };
}

function verifyDuckFixedRecords(records) {
  const bytes = Buffer.from(["| 引用 | 本文 |", "| --- | --- |",
    ...records.map((record) => "| 「" + record.text + "」 | qztrouva |"), ""].join("\n"));
  select(bytes);
  const baseline = lint(bytes);
  const findings = records.map(({ id, version, speaker, text, sourceLine }, index) => {
    const claim = { path: relativePath, line: 3 + index, sourceId: id, version, speaker, text };
    assertUnchangedLints({ relativePath, bytes, claim }, baseline, undefined, "missing-approval");
    return { id, sourceLine, exactTextMatch: true, recipientRecorded: false, decision: "missing-approval" };
  });
  return { findings, engineResults: verifyWarningsOnLines(baseline, [3, 4], 1) };
}

function verifyApprovalLifecycle() {
  const bytes = Buffer.from(["確認", "", lead, "", quote].join("\n"));
  select(bytes);
  const baseline = lint(bytes);
  assert.ok(Object.values(baseline).every(result => result.status === 1));
  const item = { ...request, bytes };
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "quote-approval-"));
  const snapshot = path.join(directory, "approval.json");
  const data = { pin, source: source.toString("base64") };
  const key = { path: relativePath, line: claim.line, sourceId: claim.sourceId, version: claim.version };

  function readCurrent() {
    let raw;
    try {
      raw = fs.readFileSync(snapshot, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
    const saved = JSON.parse(raw);
    return { pin: saved.pin, source: saved.source === undefined ? undefined : Buffer.from(saved.source, "base64") };
  }

  function check(item, reason, { lookup = true, mask = false, ordinary = baseline } = {}) {
    const lookups = [];
    const order = [];
    const checked = checkAttributedQuoteWithApproval(item, (query) => {
      lookups.push(query);
      order.push("read");
      return readCurrent();
    }, (input) => {
      order.push(input.equals(item.bytes) ? "original" : "masked");
      return lint(input);
    });
    assert.deepEqual(lookups, lookup ? [key] : []);
    assert.deepEqual(order, ["original", ...(lookup ? ["read"] : []), ...(mask ? ["masked"] : [])]);
    assert.equal(checked.error, reason);
    if (mask) {
      assert.equal(checked.ranges.length, 1);
      assert.equal(Array.from(bytes.toString()).slice(...checked.ranges[0]).join(""), text);
      assert.ok(Object.values(checked.results).every(result => result.status === 0 && !result.stdout && !result.stderr));
    } else {
      assert.deepEqual(checked.ranges, []);
      assert.deepEqual(checked.results, ordinary);
    }
    assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), item.bytes);
    return { reason, range: checked.ranges[0] ?? null, order,
      status: Object.fromEntries(Object.entries(checked.results).map(([name, result]) => [name, result.status])) };
  }

  try {
    fs.writeFileSync(snapshot, JSON.stringify(data));
    const approved = check(item, null, { mask: true });
    fs.unlinkSync(snapshot);
    const removed = check(item, "missing-approval");
    fs.writeFileSync(snapshot, JSON.stringify({ ...data, pin: { ...pin, active: false } }));
    const revoked = check(item, "missing-approval");
    fs.writeFileSync(snapshot, "{");
    const unreadable = check(item, "approval-unavailable");
    const noClaim = check({ relativePath, bytes }, null, { lookup: false });
    const wrongPath = check({ ...item, claim: { ...claim, path: "docs/other.md" } }, "target-mismatch", { lookup: false });
    fs.writeFileSync(snapshot, JSON.stringify({ pin }));
    const noSource = check(item, "source-digest");
    fs.writeFileSync(snapshot, JSON.stringify(data));
    const restored = check(item, null, { mask: true });
    fs.unlinkSync(snapshot);
    const cleanText = "確認しました";
    const cleanBytes = Buffer.from(["確認", "", lead, "", "> " + cleanText].join("\n"));
    select(cleanBytes);
    const clean = lint(cleanBytes);
    assert.ok(Object.values(clean).every(result => result.status === 0));
    const cleanButUnapproved = check({ ...item, bytes: cleanBytes, claim: { ...claim, text: cleanText } },
      "missing-approval", { ordinary: clean });
    return { approved, removed, revoked, unreadable, noClaim, wrongPath, noSource, restored, cleanButUnapproved };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function verifyMultilineQuote() {
  const words = ["フラミポを qztrouva に伝えて。⚽🦆","ネロミポを qzdrivon に伝えて。🦆"];
  const approvedSource = Buffer.from('{"sourceId":"複数行資料","version":"v1","speaker":"甲","recipient":"乙","text":"フラミポを qztrouva に伝えて。⚽🦆\\nネロミポを qzdrivon に伝えて。🦆"}');
  const identity = { sourceId: "複数行資料", version: "v1", speaker: "甲", recipient: "乙" };
  const approval = { ...pin, sourceId: identity.sourceId, version: identity.version,
    sha256: "392e892712957ff4a88aa11c34ef309d02a726d869a13923ae5bd0276e07eebc" };
  const tableText = "| フラミポ qztrouva | ネロミポ qzdrivon |\n| --- | --- |\n| 確認 | qztrouva |";
  const tableSource = Buffer.from('{"sourceId":"表資料","version":"v1","speaker":"甲","recipient":"乙","text":"| フラミポ qztrouva | ネロミポ qzdrivon |\\n| --- | --- |\\n| 確認 | qztrouva |"}');
  const tableIdentity = { ...identity, sourceId: "表資料" };
  const tableApproval = { ...approval, sourceId: tableIdentity.sourceId,
    sha256: "ccae1ccafba1a64a07cb370812b92fd121a1868bc37c34ddd8564ebf0c47ea6a" };
  const label = "甲 → 乙（複数行資料@v1）";
  const block = words.map(word => "> " + word);
  const lines = [prose, "", label, "", ...block, "", prose, "", "> qztrouva", ""];
  const bytes = Buffer.from(lines.join("\n"));
  const declaration = { ...identity, path: relativePath, line: 5, text: words.join("\n") };

  function approved(input, firstLine) {
    select(input);
    const passes = [];
    const declared = { ...declaration, line: firstLine };
    const result = checkAttributedQuoteWithApproval({ relativePath, bytes: input, claim: declared },
      (key) => {
        assert.deepEqual(key, { path: relativePath, line: firstLine, sourceId: identity.sourceId, version: identity.version });
        return { pin: { ...approval, line: firstLine }, source: approvedSource };
      }, (raw) => {
        const checked = lint(raw);
        passes.push({ raw, checked });
        return checked;
      });
    assert.equal(result.error, null);
    assert.equal(passes.length, 2);
    assert.deepEqual(passes[0].raw, input);
    const original = input.toString("utf8");
    const physicalRows = original.match(/[^\n]*(?:\n|$)/g);
    const expected = words.map((word, index) => {
      const before = physicalRows.slice(0, firstLine - 1 + index).join("") + "> ";
      const start = Array.from(before).length;
      return [start, start + Array.from(word).length];
    });
    assert.deepEqual(result.ranges, expected);
    const masked = Array.from(original);
    for (const [start, end] of expected) masked.fill(" ", start, end);
    assert.deepEqual(passes[1].raw, Buffer.from(masked.join("")));
    assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), input);

    const evidence = {};
    const at = (message, line) => message.includes(relativePath + ":" + line + ":");
    for (const [name, before] of Object.entries(passes[0].checked)) {
      const after = result.results[name];
      assert.equal(before.status, 1);
      assert.equal(after.status, 1);
      for (const [stream, data] of [["stdout", before.stdout], ["stderr", before.stderr]]) {
        assert.equal(after[stream], data.split("\n").filter(line => !at(line, firstLine) && !at(line, firstLine + 1)).join("\n"));
      }
      const old = (before.stdout + before.stderr).split("\n");
      const saved = (after.stdout + after.stderr).split("\n");
      assert.ok(old.some(message => at(message, firstLine) && message.includes("qztrouva")));
      assert.ok(old.some(message => at(message, firstLine + 1) && message.includes("qzdrivon")));
      const outsideLines = [firstLine - 4, firstLine + 3, firstLine + 5];
      assert.ok(outsideLines.every(line => saved.some(message => at(message, line) && message.includes("qztrouva"))));
      evidence[name] = { outsideLines, before, after };
    }
    return { ranges: result.ranges, diagnostics: evidence };
  }

  function refused(raw, reason, approvedPin = approval, claim = declaration, source = approvedSource) {
    select(raw);
    const baseline = lint(raw);
    assertUnchangedLints({ relativePath, bytes: raw, claim, source }, baseline, approvedPin, reason);
    const status = Object.fromEntries(Object.entries(baseline).map(([name, result]) => {
      assert.equal(result.status, 1);
      return [name, result.status];
    }));
    return { reason, ranges: [], status, originalDiagnosticsRetained: true };
  }

  const eol = approved(bytes, 5);
  const crlf = approved(Buffer.from(lines.join("\r\n")), 5);
  assert.deepEqual(eol.diagnostics, crlf.diagnostics);
  const moved = Buffer.from("\n" + bytes.toString());
  const movedWithNewApproval = approved(moved, 6);
  const replace = replacement => Buffer.from(bytes.toString().replace(block.join("\n"), replacement.join("\n")));
  const tail = extra => Buffer.from(bytes.toString() + "\n" + extra.join("\n") + "\n");
  return {
    lf: eol,
    crlfRanges: crlf.ranges,
    movedWithNewApproval,
    refused: {
      moved: refused(moved, "invalid-block"),
      movedDeclaration: refused(moved, "target-mismatch", approval, { ...declaration, line: 6 }),
      duplicate: refused(tail(block), "duplicate-block"),
      duplicateInList: refused(tail(["- " + block[0], "  " + block[1]]), "duplicate-block"),
      nested: refused(replace(block.map(row => "> " + row)), "invalid-block"),
      lazy: refused(replace([block[0], words[1]]), "invalid-block"),
      edited: refused(replace([block[0], block[1] + " 追記"]), "invalid-block"),
      additionalParagraph: refused(replace([block[0], ">", block[1]]), "invalid-block"),
      tableInsideQuote: refused(Buffer.from([prose, "", "甲 → 乙（表資料@v1）", "",
        ...tableText.split("\n").map(row => "> " + row), "", prose, ""].join("\n")),
        "invalid-block", tableApproval, { ...declaration, ...tableIdentity, text: tableText }, tableSource)
    }
  };
}

function verifyAttributedTable() {
  const approvedSource = Buffer.from('{"sourceId":"表資料","version":"v1","speaker":"甲","recipient":"乙","text":"quotervax"}');
  const tableClaim = { path: relativePath, line: 3, cell: 2, sourceId: "表資料", version: "v1",
    speaker: "甲", recipient: "乙", text: "quotervax" };
  const tablePin = { active: true, path: relativePath, line: 3, cell: 2, sourceId: "表資料", version: "v1",
    sha256: "78784c03b738771a47ea314782f9e0f7a3ff631cf99256a69552c465c0c5626c" };
  const row = "| 🦆 leftrvax | prervax 「quotervax」 postrvax | 甲 → 乙（表資料@v1） | 「othervax」 |";
  const tableLines = ["| 左 | 引用 | 帰属 | 別件 |", "| --- | --- | --- | --- |", row, "", "> quotervax", ""];
  const bytes = Buffer.from(tableLines.join("\n"));
  const request = { relativePath, bytes, claim: tableClaim, source: approvedSource };
  const at = (message, line, token) => message.includes(relativePath + ":" + line + ":") && message.includes(token);

  function accepted(input) {
    select(input);
    const passes = [];
    const result = checkAttributedQuoteWithApproval({ relativePath, bytes: input, claim: tableClaim }, (key) => {
      assert.deepEqual(key, { path: relativePath, line: 3, cell: 2, sourceId: "表資料", version: "v1" });
      return { pin: tablePin, source: approvedSource };
    }, (provided) => {
      const output = lint(provided);
      passes.push({ provided, output });
      return output;
    });
    assert.equal(result.error, null);
    assert.equal(passes.length, 2);
    assert.deepEqual(passes[0].provided, input);
    const contents = input.toString("utf8");
    const start = Array.from(contents.slice(0, contents.indexOf("「quotervax」") + 1)).length;
    assert.deepEqual(result.ranges, [[start, start + 9]]);
    const scalars = Array.from(contents);
    scalars.fill(" ", start, start + 9);
    assert.deepEqual(passes[1].provided, Buffer.from(scalars.join("")));
    assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), input);

    const original = passes[0].output;
    for (const [name, before] of Object.entries(original)) {
      const after = result.results[name];
      const diagnosticLines = (after.stdout + after.stderr).split("\n");
      assert.equal(before.status, 1, name);
      assert.equal(after.status, 1, name);
      const removed = (before.stdout + before.stderr).split("\n").filter(line => at(line, 3, "quotervax"));
      assert.equal(removed.length, 1, name);
      for (const stream of ["stdout", "stderr"]) {
        assert.equal(after[stream], before[stream].split("\n").filter(line => !at(line, 3, "quotervax")).join("\n"), name);
      }
      for (const word of ["leftrvax", "prervax", "postrvax", "othervax"]) {
        assert.ok(diagnosticLines.some(line => at(line, 3, word)), name + ": " + word);
      }
      assert.ok(diagnosticLines.some(line => at(line, 5, "quotervax")), name);
    }
    return { ranges: result.ranges, original, masked: result.results };
  }

  function refusal(item, reason, pin = tablePin) {
    select(item.bytes);
    const original = lint(item.bytes);
    assertUnchangedLints(item, original, pin, reason);
    assert.ok(Object.values(original).every(result => result.status === 1));
    return { reason, originalDiagnosticsRetained: true };
  }

  function withRow(replacement) {
    return { ...request, bytes: Buffer.from(tableLines.map((line, i) => i === 2 ? replacement : line).join("\n")) };
  }

  const lf = accepted(bytes);
  const crlf = accepted(Buffer.from(tableLines.join("\r\n")));
  assert.deepEqual(crlf.original, lf.original);
  assert.deepEqual(crlf.masked, lf.masked);
  // The report's line endings are independent of the Markdown file's line endings.
  const windowsSudachi = results => ({ ...results, sudachi: {
    ...results.sudachi, stderr: results.sudachi.stderr.replace(/\r?\n/g, "\r\n")
  } });
  const before = windowsSudachi(lf.original);
  const after = windowsSudachi(lf.masked);
  const replay = masked => checkAttributedQuote(request, tablePin, input => input.equals(bytes) ? before : masked);
  assert.deepEqual(replay(after), { results: after, ranges: lf.ranges, error: null });
  const changedEnding = { ...after, sudachi: {
    ...after.sudachi, stderr: after.sudachi.stderr.replace(/(leftrvax[^\r\n]*)\r\n/, "$1\n")
  } };
  assert.deepEqual(replay(changedEnding), { results: before, ranges: [], error: "diagnostics-changed" });
  const refused = {
    repeatedInSameCell: refusal(withRow(row.replace("postrvax", "quotervax")), "ambiguous-diagnostics"),
    repeatedInNeighbor: refusal(withRow(row.replace("leftrvax", "quotervax")), "ambiguous-diagnostics"),
    ambiguousJapaneseStem: refusal(withRow(row.replace("postrvax", "フラミポ").replace("leftrvax", "フラミポレーション")), "ambiguous-diagnostics"),
    wrongCell: refusal(request, "target-mismatch", { ...tablePin, cell: 3 }),
    missingAttribution: refusal(withRow(row.replace("甲 → 乙", "乙 → 甲")), "invalid-block"),
    twoInOneCell: refusal(withRow(row.replace("postrvax", "postrvax「othervax」")), "invalid-block"),
    inlineMarkup: refusal(withRow(row.replace("postrvax", "**postrvax**")), "invalid-block"),
    priorLink: refusal({
      ...request, bytes: Buffer.from("[資料](https://example.org/source)\n\n" + bytes.toString()),
      claim: { ...tableClaim, line: 5 }
    }, "ambiguous-lines", { ...tablePin, line: 5 })
  };

  select(bytes);
  const missingColumn = { ...lf.original, cspell: { ...lf.original.cspell,
    stdout: lf.original.cspell.stdout.replace(/(docs\/sample\.md:3:)\d+( - Unknown word \(quotervax\))/, "$1$2") } };
  assert.notEqual(missingColumn.cspell.stdout, lf.original.cspell.stdout);
  assertUnchangedLints(request, missingColumn, tablePin, "ambiguous-diagnostics");
  const truncated = { ...lf.original, whitelist: { ...lf.original.whitelist,
    stderr: lf.original.whitelist.stderr + "- ... 1 more violations\n" } };
  assertUnchangedLints(request, truncated, tablePin, "ambiguous-diagnostics");
  const changedOutside = { ...lf.masked, whitelist: { ...lf.masked.whitelist,
    stderr: lf.masked.whitelist.stderr.split("\n").filter(line => !at(line, 3, "postrvax")).join("\n") } };
  assert.notEqual(changedOutside.whitelist.stderr, lf.masked.whitelist.stderr);
  let calls = 0;
  const rejected = checkAttributedQuote(request, tablePin, (provided) => {
    if (calls++ === 0) {
      assert.deepEqual(provided, bytes);
      return lf.original;
    }
    assert.notDeepEqual(provided, bytes);
    return changedOutside;
  });
  assert.equal(calls, 2);
  assert.deepEqual(rejected, { results: lf.original, ranges: [], error: "diagnostics-changed" });
  return { lf, crlfRanges: crlf.ranges, refused, simulatedDiagnostics: {
    missingColumn: "ambiguous-diagnostics",
    truncated: "ambiguous-diagnostics",
    changedOutside: rejected.error
  } };
}


function verifyJapaneseBoundaries() {
  const source = Buffer.from('{"sourceId":"資料","version":"v1","speaker":"甲","recipient":"乙","text":"フラミポ qztrouva"}');
  const claim = { path: relativePath, line: 3, cell: 2, sourceId: "資料", version: "v1",
    speaker: "甲", recipient: "乙", text: "フラミポ qztrouva" };
  const pin = { active: true, path: relativePath, line: 3, cell: 2, sourceId: "資料", version: "v1",
    sha256: "ca86a0bffad9b077c7a4a57b349ab91468a4bed6b7ea81603c7719f6322add11" };
  const outside = "クラスタリングアルゴリズム";
  const cases = [
    ["distinct", outside, null],
    ["embeddedStem", outside + "とフラミポレーション", "ambiguous-diagnostics"],
    ["repeatedSurface", outside + "とフラミポ", "ambiguous-diagnostics"],
    ["halfwidthSurface", outside + "とﾌﾗﾐﾎﾟ", "ambiguous-diagnostics"]
  ];
  const counts = {};
  for (const [label, right, expectedError] of cases) {
    // Long compounds touch the quotation marks; neither spaces nor fixed
    // assumptions about how the two Japanese checkers split a compound help.
    const row = "| 高速カメラ | マイクロサービスアーキテクチャ「" + claim.text + "」" + right
      + "を比較 | 甲 → 乙（資料@v1） | extqzword を記録 |";
    const bytes = Buffer.from(["| 対象 | 記録 | 帰属 | 備考 |", "| --- | --- | --- | --- |",
      row, "", "フラミポと qztrouva を記録。", ""].join("\n"));
    select(bytes);
    const passes = [];
    const result = checkAttributedQuote({ relativePath, bytes, claim, source }, pin, (input) => {
      if (!passes.length) assert.deepEqual(input, bytes, label);
      const out = lint(input);
      passes.push(out);
      return out;
    });
    assert.equal(result.error, expectedError, label);
    assert.equal(passes.length, expectedError === null ? 2 : 1, label);
    if (expectedError !== null) {
      assert.deepEqual(result, { error: expectedError, ranges: [], results: passes[0] });
    } else {
      assert.equal(result.ranges.length, 1, label);
      const [start, end] = result.ranges[0];
      assert.equal(Array.from(bytes.toString()).slice(start, end).join(""), claim.text);
    }
    counts[label] = {};
    for (const [engine, before] of Object.entries(passes[0])) {
      const after = result.results[engine];
      const lines = (before.stdout + before.stderr).split("\n");
      const spell = engine === "cspell";
      const isQuoted = line => line.includes(relativePath + ":3:") && (spell
        ? line.endsWith(" - Unknown word (qztrouva)") : /: '(フラミポ|qztrouva)' /.test(line));
      // Independent oracle: cspell finds only the Latin token. Neither checker
      // may remove the same words on line 5 or ordinary prose from line 3.
      if (expectedError === null) {
        assert.equal(lines.filter(isQuoted).length, spell ? 1 : 2, engine);
        for (const stream of ["stdout", "stderr"]) {
          assert.equal(after[stream], before[stream].split("\n").filter(line => !isQuoted(line)).join("\n"), engine);
        }
        const ordinary = spell ? ["extqzword"] : engine === "whitelist"
          ? ["カメラ", "マイクロサービスアーキテクチャ", outside]
          : ["カメラ", "マイクロサービス", "アーキテクチャ", "クラスタリング", "アルゴリズム"];
        for (const word of ordinary) assert.ok(lines.some(line => line.includes(relativePath + ":3:")
          && line.includes(spell ? "(" + word + ")" : "'" + word + "'")), engine + ": " + word);
        assert.ok(lines.some(line => line.includes(relativePath + ":5:")), engine);
      }
      assert.equal(before.status, 1, engine);
      assert.equal(after.status, 1, engine);
      const count = value => (value.stdout + value.stderr).split("\n").filter(line => line.includes(relativePath + ":")).length;
      counts[label][engine] = [count(before), count(after)];
    }
  }
  return counts;
}

function checkGuard(opening, wording, lastLine, sha256, expectedError, passes) {
  const bytes = Buffer.from([opening, "", lead, "", "> " + wording, "", lastLine, ""].join("\n"));
  const input = {
    relativePath, bytes, claim: { ...claim, text: wording },
    source: Buffer.from(JSON.stringify({ ...record, text: wording }))
  };
  select(bytes);
  const calls = [];
  const checked = checkAttributedQuote(input, { ...pin, sha256 }, (provided) => {
    if (!calls.length) assert.deepEqual(provided, bytes);
    const result = lint(provided);
    calls.push(result);
    return result;
  });
  assert.equal(calls.length, passes);
  assert.equal(checked.error, expectedError);
  assert.equal(checked.ranges.length, expectedError === null ? 1 : 0);
  assert.deepEqual(checked.results, calls[0]);
  assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), bytes);
  // Keep the existing single-line evidence format comparable to the frozen report.
  const { ranges, ...decision } = checked;
  return { checked: { ...decision, range: ranges[0] ?? null }, masked: calls[1] };
}

const replyDigest = "5e6e43feb60292a364b439cd92bdb7379dcc6c5b3f0697b8c6a0665ffb047cab";
function verifyProseGuard(opening, expectedError) {
  const { checked, masked } = checkGuard(opening, "(確認しました)", "extqzword)",
    replyDigest,
    expectedError, expectedError === "ambiguous-lines" ? 1 : 2);
  for (const result of Object.values(checked.results)) {
    assert.equal(result.status, 1);
    assert.match(result.stdout + result.stderr, /extqzword/);
  }
  if (expectedError === "diagnostics-changed") assert.equal(masked.cspell.status, 0);
  return checked;
}

function verifyShiftedWarning() {
  const { checked } = checkGuard("[確認](資料 `)`", "(確認しました)", "確認\n~~~\nexample)\n~~~",
    replyDigest, "ambiguous-lines", 1);
  const { cspell, whitelist, sudachi } = checked.results;
  assert.equal(cspell.status, 1);
  assert.match(cspell.stdout, /docs\/sample\.md:9:1 .*example/);
  // This is line 9. The existing JS checker reports it on the quote line.
  assert.equal(whitelist.status, 1);
  assert.match(whitelist.stderr, /docs\/sample\.md:5: 'example'/);
  assert.equal(sudachi.status, 0);
  return checked;
}

function verifyDirective(nextLine) {
  const { checked } = checkGuard("確認", "LocalWords: extqzword", nextLine,
    "bed0221280f5c0dd59addd1f78f618b73d9965aece296d962b302980ddcfcfd7", "invalid-claim", 1);
  const spell = checked.results.cspell;
  assert.equal(spell.status, 1);
  assert.match(spell.stdout, /docs\/sample\.md:5:3 .*Local/);
  assert.doesNotMatch(spell.stdout, /docs\/sample\.md:7:/);
  if (nextLine === "extqzword") {
    for (const other of ["whitelist", "sudachi"]) {
      assert.match(checked.results[other].stderr, /docs\/sample\.md:7: 'extqzword'/);
    }
  }
  return checked;
}

function verifyEntryRecheck() {
  // The change belongs to an external test record, not to the Markdown file.
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "quote-entry-record-"));
  const snapshot = path.join(directory, "approval.json");
  const helper = path.resolve(scripts, "../../markdown-word-checker/hooks/post_tool_use_markdown_lint.py");
  const original = Buffer.from([prose, "", lead, "", quote, "", prose, ""].join("\n"));
  const other = "docs/other.md";
  fs.writeFileSync(path.join(root, "package.json"), '{"private":true}');
  fs.writeFileSync(path.join(root, other), "別の文書です。\n");
  select(original);

  function hook(edited, ...affected) {
    const result = spawnSync("python3", [helper, ...affected.flatMap(file => ["--recheck-file", file])], {
      cwd: root, encoding: "utf8", input: JSON.stringify({
        hook_event_name: "PostToolUse", tool_name: "Edit", cwd: root, tool_input: { file_path: edited }
      })
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).hookSpecificOutput.additionalContext.markdownWordChecker;
  }

  const { checkSelectedMarkdown } = require(path.join(scripts, "check-selected-markdown"));
  const ordinaryGate = () => run("check-markdown-whitelist.js", ["--files", relativePath]);
  function inspect(active) {
    fs.writeFileSync(snapshot, JSON.stringify({ pin: { ...pin, active }, source: source.toString("base64") }));
    assert.equal(hook(snapshot).state, "skip");
    const entry = hook(snapshot, relativePath);
    assert.equal(entry.state, "failed gate");
    assert.deepEqual(entry.target_files, [relativePath]);
    const selected = entry.commands[0].stdout.trimEnd().split("\n");
    assert.deepEqual(selected, [relativePath]);
    const bytes = fs.readFileSync(path.join(root, selected[0]));
    assert.deepEqual(bytes, original);
    assert.match(entry.commands[1].command, /check-selected-markdown\.js/);
    const { normal, quote: checked } = checkSelectedMarkdown(selected, ordinaryGate, {
      root, claim, readApprovedRecord() {
        const current = JSON.parse(fs.readFileSync(snapshot, "utf8"));
        return { pin: current.pin, source: Buffer.from(current.source, "base64") };
      }
    });
    assert.equal(normal.stderr, entry.commands[1].stderr);
    assert.equal(normal.status, entry.commands[1].exit_status);
    return { checked, normalGate: entry.commands[1].stderr };
  }

  try {
    const on = inspect(true);
    const off = inspect(false);
    assert.equal(on.checked.error, null);
    assert.equal(on.checked.ranges.length, 1);
    assert.equal(off.checked.error, "missing-approval");
    assert.deepEqual(off.checked.ranges, []);
    const baseline = lint(original);
    assert.deepEqual(off.checked.results, baseline);
    for (const [readApprovedRecord, error] of [
      [() => null, "missing-approval"],
      [() => { throw Error("reader unavailable"); }, "approval-unavailable"],
      [() => ({ pin, source: undefined }), "source-digest"]
    ]) {
      const { normal, quote: checked } = checkSelectedMarkdown([relativePath], ordinaryGate,
        { root, claim, readApprovedRecord });
      assert.equal(normal.stderr, off.normalGate);
      assert.equal(normal.status, 1);
      assert.deepEqual(checked, { results: baseline, ranges: [], error });
    }
    assert.equal(on.normalGate, off.normalGate);
    assert.equal(off.normalGate, baseline.whitelist.stderr);
    const counts = {};
    for (const engine of Object.keys(baseline)) {
      const stream = engine === "cspell" ? "stdout" : "stderr";
      const all = baseline[engine][stream].split("\n");
      const quoted = line => line.includes(relativePath + ":5:");
      const proseLines = all.filter(line => !quoted(line));
      assert.ok(all.some(quoted) && [1, 7].every(n => proseLines.some(x => x.includes(relativePath + ":" + n + ":"))));
      assert.deepEqual(on.checked.results[engine], { ...baseline[engine], [stream]: proseLines.join("\n") });
      counts[engine] = [on.checked.results[engine], off.checked.results[engine]]
        .map(result => result[stream].split("\n").filter(line => line.includes(relativePath + ":")).length);
    }
    const clean = hook(other);
    assert.equal(clean.state, "pass");
    fs.writeFileSync(path.join(root, other), "qzmixedword2\n"); // vocabulary ignores numeric identifiers
    const ordinary = hook(other);
    assert.equal(ordinary.state, "failed gate");
    assert.match(ordinary.commands[2].stdout, /qzmixedword/i);
    const mixed = hook(other, relativePath, relativePath);
    assert.deepEqual(mixed.target_files, [other, relativePath]);
    assert.deepEqual(mixed.commands.slice(0, 2), ordinary.commands.slice(0, 2));
    assert.equal(mixed.commands[2].command, ordinary.commands[2].command);
    assert.equal(mixed.commands[2].exit_status, ordinary.commands[2].exit_status);
    assert.equal(mixed.commands[2].stdout, ordinary.commands[2].stdout);
    assert.equal(mixed.commands[3].stdout, relativePath + "\n");
    assert.equal(hook(snapshot, "ignored.md").state, "skip");
    const external = path.join(directory, "external.md");
    fs.writeFileSync(external, original);
    assert.equal(hook(snapshot, external).state, "skip");
    return { withoutExplicitTarget: "skip", withExplicitTarget: "failed gate", quoteErrorAfterRevocation: off.checked.error,
      documentSha256: createHash("sha256").update(original).digest("hex"), activeThenRevokedCounts: counts,
      outsideDiagnosticsUnchanged: true, mixedTargets: mixed.target_files, unrelatedCleanDocument: clean.state,
      mixedOrdinaryCspell: { status: ordinary.commands[2].exit_status, stdout: ordinary.commands[2].stdout },
      active: on.checked.results, revoked: off.checked.results };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function verifyFixedSourceEntry() {
  const { checkSelectedMarkdown, prepareSelectedFixedSource } = require(path.join(scripts, "check-selected-markdown"));
  const external = fs.mkdtempSync(path.join(os.tmpdir(), "quote-public-records-"));
  try {
    let serial = 0, current;
    const file = path.join(external, "records.json");
    const sha = bytes => createHash("sha256").update(bytes).digest("hex");
    function publish(records) {
      const bytes = Buffer.from(JSON.stringify(records));
      fs.writeFileSync(file, bytes);
      current = { file, sha256: sha(bytes), generation: String(++serial) };
    }
    const original = Buffer.from([prose, "", lead, "", quote, "", prose, ""].join("\n"));
    select(original);
    const normal = lint(original);
    const ordinary = () => run("check-markdown-whitelist.js", ["--files", relativePath]);
    // No declaration: both public entries run the ordinary checker exactly
    // once at consumption time, without ever consulting the catalogue.
    const expectedOrdinary = ordinary();
    assert.equal(expectedOrdinary.status, 1);
    for (const quotation of [undefined, null, {}]) {
      for (const queued of [false, true]) {
        let runs = 0, reads = 0;
        const args = [[relativePath], () => { runs++; return ordinary(); }, quotation,
          () => { reads++; throw Error("unexpected source read"); }];
        let outcome;
        if (queued) {
          const deliver = prepareSelectedFixedSource(...args);
          assert.deepEqual([runs, reads], [0, 0]);
          outcome = deliver();
        } else outcome = checkSelectedMarkdown(...args);
        assert.deepEqual(outcome, { normal: expectedOrdinary, quote: null });
        assert.deepEqual([runs, reads], [1, 0]);
      }
    }
    const start = (requested = claim, reader = () => current) =>
      prepareSelectedFixedSource([relativePath], ordinary, { root, claim: requested }, reader);
    const rejected = {};
    function full(name, output, reason) {
      assert.deepEqual(output.quote, { results: normal, ranges: [], error: reason }, name);
      assert.equal(output.normal.stderr, normal.whitelist.stderr);
      rejected[name] = reason;
    }
    publish([JSON.parse(source)]); // Existing synthetic public primary record; no target or approval bit.
    const delivery = start();
    const pass = delivery();
    assert.deepEqual(checkSelectedMarkdown([relativePath], ordinary, { root, claim }, () => current), pass);
    assert.equal(pass.quote.error, null);
    assert.equal(pass.quote.ranges.length, 1);
    assert.deepEqual(pass.quote.results, checkAttributedQuote({ ...request, bytes: original }, pin, lint).results);
    full("wrong-recipient", start({ ...claim, recipient: "丙" })(), "source-record");
    full("no-recipient", start({ ...claim, recipient: "" })(), "invalid-claim");
    full("unknown", start({ ...claim, sourceId: "別" })(), "source-not-unique-or-missing");
    const local = path.join(root, "forged.json");
    fs.copyFileSync(file, local);
    full("candidate-source", start(claim, () => ({ ...current, file: local }))(), "source-not-current");
    full("unproven-digest", start(claim, () => ({ ...current, sha256: "0".repeat(64) }))(), "source-not-current");
    const old = start();
    publish([]);
    full("withdrawn-before-delivery", old(), "source-not-current");
    full("empty-catalogue", start()(), "source-not-unique-or-missing");
    publish([JSON.parse(source)]);
    full("old-after-readd", old(), "source-not-current");
    let reads = 0;
    full("withdrawn-during-lint", start(claim, () => { if (++reads === 3) publish([]); return current; })(), "source-not-current");
    publish([JSON.parse(source), JSON.parse(source)]);
    full("duplicate-source", start()(), "source-not-unique-or-missing");
    publish([{ ...JSON.parse(source), recipient: "" }]);
    full("source-missing-recipient", start()(), "source-record");
    full("unavailable", start(claim, () => { throw Error("offline"); })(), "source-not-current");
    return { ranges: pass.quote.ranges, rejected };
  } finally {
    fs.rmSync(external, { recursive: true, force: true });
  }
}

function verifySelectedCases() {
  if (fixedOnly) return verifyFixedSourceEntry();
  if (entryOnly) return verifyEntryRecheck();
  if (japaneseOnly) return verifyJapaneseBoundaries();
  const lf = verify(lines, "\n", false);
  const crlf = verify(lines, "\r\n", false);
  assert.deepEqual(lf.results, crlf.results);
  const only = verify(["確認", "", lead, "", quote], "\n", true);
  const linkGuard = verifyProseGuard("[確認](資料", "ambiguous-lines");
  const shifted = verifyShiftedWarning();
  const control = verifyProseGuard("確認", null);
  const directive = verifyDirective("extqzword");
  const directiveAlone = verifyDirective("確認");
  fs.writeFileSync(path.join(root, "cspell.config.jsonc"), JSON.stringify({
    language: "en", files: ["**/*.md"], ignoreRegExpList: ["/>\\s+extqzword/g"]
  }));
  const patternGuard = verifyProseGuard("確認", "diagnostics-changed");
  const evidence = { rejected, lf, crlfRange: crlf.range, only, linkGuard, shifted, control,
    patternGuard, directive, directiveAlone, sameLineTable: verifySameLineTable(),
    approvalLifecycle: verifyApprovalLifecycle(), multiline: verifyMultilineQuote(), table: verifyAttributedTable(),
    japaneseBoundaries: verifyJapaneseBoundaries() };
  if (duckRecords) evidence.duckFixed = verifyDuckFixedRecords(duckRecords);
  return evidence;
}

try {
  fs.mkdirSync(path.join(root, "tools/lint"), { recursive: true });
  fs.mkdirSync(path.join(root, "docs"));
  fs.symlinkSync(path.dirname(path.dirname(require.resolve("yaml/package.json"))), path.join(root, "node_modules"), "junction");
  fs.writeFileSync(path.join(root, "ignored.md"), quote);
  fs.writeFileSync(path.join(root, "tools/lint/markdown-targets.json"), '{"ignoredPrefixes":["ignored.md"]}');
  fs.writeFileSync(path.join(root, "tools/lint/markdown-whitelist.yaml"), "entries:\n- term: zqxokword\n  description: 確認用\n");
  fs.writeFileSync(path.join(root, "cspell.config.jsonc"), '{"language":"en","files":["**/*.md"]}');

  console.log(JSON.stringify(verifySelectedCases(), null, 2));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
