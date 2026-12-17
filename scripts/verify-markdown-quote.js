"use strict";

// Offline validation only. The synthetic pin is never loaded by any lint gate.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const scripts = path.resolve(__dirname, "../skills/review-enforcer/scripts");
const { prepareAttributedQuote } = require(path.join(scripts, "prepare-attributed-quote"));

const relativePath = "docs/sample.md";
const text = "フラミポを qztrouva に伝えて。⚽🦆";
const record = { sourceId: "資料", version: "v3", speaker: "甲", recipient: "乙", text };
const claim = { ...record, path: relativePath, line: 5 };
const source = Buffer.from(JSON.stringify(record));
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
function reject(name, reason, changes, approval = pin) {
  const item = { ...request, ...changes };
  const result = prepareAttributedQuote(item, approval);
  assert.equal(result.error, reason, name);
  assert.equal(result.range, null, name);
  assert.equal(result.input, item.bytes, name);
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
function verify(inputLines, eol, onlyQuote) {
  const bytes = Buffer.from(inputLines.join(eol));
  fs.writeFileSync(path.join(root, relativePath), bytes);
  const selected = run("list-markdown-targets.js", ["--files", "ignored.md", relativePath]);
  assert.deepEqual(selected, { status: 0, stdout: relativePath + "\n", stderr: "" });
  const normal = prepareAttributedQuote({ relativePath, bytes });
  assert.deepEqual(normal, { input: bytes, range: null, error: null });
  const approved = prepareAttributedQuote({ ...request, bytes }, pin);
  assert.equal(approved.error, null);
  const chars = Array.from(bytes.toString());
  assert.equal(chars.slice(...approved.range).join(""), text);
  assert.equal(approved.input.toString(), bytes.toString().replace(text, " ".repeat(Array.from(text).length)));
  const evidence = { range: approved.range, results: {} };
  for (const [name, [script, flags]] of Object.entries(checks)) {
    const spell = name === "cspell";
    const stdin = spell ? [...flags, "stdin://" + relativePath] : ["--stdin", relativePath];
    const before = run(script, spell ? [...flags, relativePath] : ["--files", relativePath]);
    assert.equal(before.status, 1, JSON.stringify(before));
    assert.deepEqual(run(script, stdin, normal.input), before);
    const after = run(script, stdin, approved.input);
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
  assert.deepEqual(fs.readFileSync(path.join(root, relativePath)), bytes);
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
  const lf = verify(lines, "\n", false);
  const crlf = verify(lines, "\r\n", false);
  assert.deepEqual(lf.results, crlf.results);
  const only = verify(["確認", "", lead, "", quote], "\n", true);
  console.log(JSON.stringify({ rejected, lf, crlfRange: crlf.range, only }, null, 2));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
