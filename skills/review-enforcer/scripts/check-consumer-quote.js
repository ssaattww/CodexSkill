"use strict";
// Installed adapter. Its fixed sibling profile is managed separately from the
// checkout. Do not load this program/profile from a proposed change.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { prepareSelectedFixedSource } = require("./check-selected-markdown");
const sha = b => createHash("sha256").update(b).digest("hex");
const root = fs.realpathSync(process.cwd());
const external = p => { const rel = path.relative(root,fs.realpathSync(p)); return rel.startsWith(".."+path.sep) || path.isAbsolute(rel); };
function run(name, command, args, input) {
  const r = spawnSync(command,[path.join(__dirname,name), ...args],{cwd:root,input,encoding:"utf8"});
  if (r.error || ![0,1].includes(r.status)) throw Error("checker unavailable");
  return {status:r.status, stdout:r.stdout.replace(/\r\n/g,"\n"), stderr:r.stderr.replace(/\r\n/g,"\n")};
}
function equal(a,b) { return a.status===b.status && a.stdout===b.stdout && a.stderr===b.stderr; }
function decide(request) {
  if (!external(__filename)) return null;
  const profile = path.join(__dirname,"current-quote-source.json");
  function descriptor() {
    if (!external(profile)) return null;
    const value = JSON.parse(fs.readFileSync(profile));
    return value.repository===root ? value : null;
  }
  function current() {
    const d=descriptor();
    if (!d || !external(d.file) || sha(fs.readFileSync(d.file))!==d.sha256) return null;
    return JSON.stringify([d.generation,d.sha256,d.file]);
  }
  const initial=current();
  if (!initial) return null;
  const config = path.join(root,"tools/lint/markdown-targets.json");
  const before=fs.readFileSync(config);
  const claims=JSON.parse(before).quoteClaims;
  if (!Array.isArray(claims) || claims.length!==1) return null;
  const claim=claims[0], file=claim?.path;
  if (typeof file!=="string" || !file.endsWith(".md") || /[\\:\p{C}]/u.test(file)
      || file.startsWith("-") || file.split("/").some(p=>["",".",".."].includes(p))) return null;
  const full=path.join(root,file);
  if (fs.realpathSync(full)!==full) return null;
  const body=fs.readFileSync(full);
  if (request.mode==="hook" && (request.files?.length!==1 || request.files[0]!==file)) return null;
  const {quote}=prepareSelectedFixedSource([file],()=>null,{root,claim},descriptor)();
  if (quote?.error || !quote?.ranges.length) return null;
  const chars=Array.from(body.toString("utf8"));
  for (const [lo,hi] of quote.ranges) for(let i=lo;i<hi;i++) chars[i]=" ";
  const masked=Buffer.from(chars.join(""));
  let filtered;
  if(request.mode==="ci") {
    const inspect=input=>run("check-markdown-whitelist-sudachi.py","python3",["--list-unknown","--stdin",file],input);
    const single=inspect(body);
    // The entire run including its unknown counts must be explained. An
    // unrelated violation, glossary hit or incomplete diagnostic stays visible.
    if(!equal(request.baseline,single) || /more violations\n/.test(single.stderr)) return null;
    filtered=inspect(masked);
    if(filtered.stderr!==quote.results.sudachi.stderr.replace(/\r\n/g,"\n") || filtered.status!==quote.results.sudachi.status) return null;
  } else if(request.mode==="hook") {
    const ordinary=run("check-markdown-whitelist.js",process.execPath,["--files",file]);
    const single=run("check-markdown-whitelist.js",process.execPath,["--stdin",file],body);
    // Only refine a whitelist failure actually emitted by this hook, never a
    // truncated log, configuration error or another focused file's gate.
    if(single.status!==1 || !equal(ordinary,single) || !equal(request.baseline,single) ||
        /more violations\n/.test(single.stderr)) return null;
    const args=["--no-color","--no-progress","--no-summary"];
    const disk=run("run-cspell-markdown.js",process.execPath,[...args,file]);
    const stdin=run("run-cspell-markdown.js",process.execPath,[...args,"stdin://"+file],body);
    if(!equal(disk,stdin)) return null;
    const live=quote.results.whitelist.status ? quote.results.whitelist : quote.results.cspell;
    filtered={status:live.status, stdout:live.stdout, stderr:live.stderr};
  } else return null;
  if(!fs.readFileSync(config).equals(before) || !fs.readFileSync(full).equals(body) || current()!==initial) return null;
  return filtered;
}
try { process.stdout.write(JSON.stringify(decide(JSON.parse(fs.readFileSync(0,"utf8"))))); }
catch { process.stdout.write("null"); }
