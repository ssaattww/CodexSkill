"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

// The installed caller (not the candidate repository or a CLI option) supplies
// the identity of the CURRENT catalogue for this repository. Null means that
// source freshness is unknown. A historical commit alone is not currentness.
// The fixed UTF-8 catalogue is an array of canonical public source records;
// entries contain no target path, line, approval flag, or per-use permission.
function readCurrent(root, currentCatalogue) {
  const descriptor = currentCatalogue();
  if (!descriptor || typeof descriptor.generation !== "string" || !descriptor.generation ||
      !/^[a-f0-9]{64}$/.test(descriptor.sha256) || !path.isAbsolute(descriptor.file)) return null;
  const relative = path.relative(fs.realpathSync(root), fs.realpathSync(descriptor.file));
  if (!(relative.startsWith(".." + path.sep) || relative === ".." || path.isAbsolute(relative))) return null;
  const bytes = fs.readFileSync(descriptor.file);
  if (digest(bytes) !== descriptor.sha256) return null;
  const records = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(records) || !Buffer.from(JSON.stringify(records)).equals(bytes)) return null;
  return { generation: descriptor.generation, sha256: descriptor.sha256, records };
}

// Returns a delivery function, never an already filtered asynchronous result.
// Call it synchronously at consumption time, including after invalidation.
function withFixedSource(root, claim, currentCatalogue, inspect) {
  const snapshot = () => { try { return readCurrent(root, currentCatalogue); } catch { return null; } };
  const first = claim === undefined ? null : snapshot();
  const same = (a, b) => a && b && a.generation === b.generation && a.sha256 === b.sha256;
  return () => {
    const fail = reason => {
      const result = inspect(() => null);
      if (result.quote?.error === "missing-approval") result.quote.error = reason;
      return result;
    };
    if (claim === undefined) return inspect(() => null);
    const fresh = snapshot();
    if (!same(first, fresh)) return fail("source-not-current");
    let refused;
    const result = inspect(key => {
      const matches = fresh.records.filter(r => r && r.sourceId === key.sourceId && r.version === key.version);
      if (matches.length !== 1) { refused = "source-not-unique-or-missing"; return null; }
      const source = Buffer.from(JSON.stringify(matches[0]));
      // Binding the already selected location is an internal range check,
      // not an individual-use approval. Independent bytes come from fresh.
      return { source, pin: { ...key, active: true, sha256: digest(source) } };
    });
    if (refused) result.quote.error = refused;
    if (result.quote?.ranges?.length && !same(fresh, snapshot())) return fail("source-not-current");
    return result;
  };
}

module.exports = { withFixedSource };
