"use strict";

// Validation-only recipient for asynchronous lint results. No hook, CLI or CI
// imports this file. The current-generation reader is an external assumption.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

function diagnosticView(readCurrent) {
  let last;
  function current() {
    try { return readCurrent(); } catch { return null; }
  }
  function matches(token, snapshot) {
    return snapshot && snapshot.entries.has(token.key) &&
      snapshot.generation === token.generation && snapshot.document === token.document;
  }
  return {
    publish(token, filtered) {
      if (!matches(token, current())) return false;
      last = { token, filtered };
      return true;
    },
    // The caller supplies the unfiltered diagnostics for the current document,
    // never the diagnostics from the previous (possibly filtered) display.
    read(ordinary) {
      return last && matches(last.token, current()) ? last.filtered : ordinary;
    }
  };
}

test("withdrawing a quotation restores ordinary diagnostics before delayed lint finishes", async () => {
  // Reuse the existing public-entry fixture's real checker output. It contains
  // no production records. In particular, nothing is granted by this receiver.
  const measured = JSON.parse(execFileSync(process.execPath,
    [path.join(__dirname, "verify-markdown-quote.js"), "--entry-recheck"], { encoding: "utf8" }));
  const ordinary = measured.revoked;
  const filtered = measured.active;
  assert.notDeepEqual(ordinary, filtered);
  assert.deepEqual(measured.activeThenRevokedCounts, { cspell: [2, 3], whitelist: [4, 6], sudachi: [4, 6] });

  const key = "existing-synthetic-fixture";
  const old = { generation: 1, document: measured.documentSha256, key };
  let snapshot = { generation: 1, document: old.document, entries: new Set([key]) };
  let disconnected = false;
  const view = diagnosticView(() => {
    if (disconnected) throw Error("current generation unavailable");
    return snapshot;
  });
  assert.equal(view.publish(old, filtered), true);
  assert.deepEqual(view.read(ordinary), filtered);

  let release;
  const delayed = new Promise(resolve => { release = resolve; }).then(() => view.publish(old, filtered));
  snapshot = { generation: 2, document: old.document, entries: new Set() };
  // No withdrawal event has yet reached this view. A fresh read still sees
  // the empty authority. This does not model a stale provider as current.
  assert.deepEqual(view.read(ordinary), ordinary);
  release();
  assert.equal(await delayed, false);
  assert.deepEqual(view.read(ordinary), ordinary);
  assert.equal(view.publish({ ...old, generation: 2 }, filtered), false);
  assert.deepEqual(view.read(ordinary), ordinary);
  disconnected = true;
  assert.equal(view.publish(old, filtered), false);
  assert.deepEqual(view.read(ordinary), ordinary);
  disconnected = false;
  snapshot = { generation: 3, document: old.document, entries: new Set([key]) };
  assert.equal(view.publish(old, filtered), false);
  assert.deepEqual(view.read(ordinary), ordinary);
  snapshot = { ...snapshot, document: "different-revision" };
  assert.equal(view.publish({ ...old, generation: 3 }, filtered), false);
  assert.equal(view.read(ordinary), ordinary);
});
