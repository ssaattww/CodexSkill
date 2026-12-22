"use strict";
// Installed adapter. Its fixed sibling profile is managed separately from the
// checkout. Do not load this program/profile from a proposed change.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { withFixedSource } = require("./check-selected-fixed-source");
const { inspectQuote } = require("./check-selected-markdown");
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
    try {
      const d=descriptor();
      if (!d || !external(d.file) || sha(fs.readFileSync(d.file))!==d.sha256) return null;
      return JSON.stringify([d.generation,d.sha256,d.file]);
    } catch { return null; }
  }
  // A missing opt-in profile is ordinary mode. Once a profile was found,
  // loss of its backing record is an unmet declaration, not ordinary mode.
  try { fs.lstatSync(profile); } catch (e) { if (e.code==="ENOENT") return null; }
  try { if (!descriptor()) return null; } catch { /* configured but unreadable */ }
  const initial=current();
  const config = path.join(root,"tools/lint/markdown-targets.json");
  const before=fs.readFileSync(config);
  const claims=JSON.parse(before).quoteClaims;
  if (claims===undefined || (Array.isArray(claims) && !claims.length)) return null;
  const hook=request.mode==="hook";
  const files=hook ? request.files : run("list-markdown-targets.js",process.execPath,["--print0"]).stdout.split("\0").filter(Boolean);
  if(!Array.isArray(files)) return null;
  const python=request.python;
  const checkSpelling=fs.existsSync(path.join(root,"cspell.config.jsonc"));
  let versions;
  function version(read) {
    try {const value=read(); return typeof value==="string" && /^[0-9][0-9A-Za-z.+_-]{0,79}$/.test(value)?value:null;}
    catch {return null;}
  }
  function checkerVersions(){
    let py;
    try {py=JSON.parse(run("check-markdown-whitelist-sudachi.py",python,["--checker-versions"]).stdout);} catch {py=null;}
    return {parser:version(()=>require("@textlint/markdown-to-ast/package.json").version),
      yaml:version(()=>createRequire(path.join(root,"package.json"))("yaml/package.json").version),
      pyYaml:version(()=>py.pyYaml),
      cspell:checkSpelling?version(()=>{
        fs.accessSync(path.join(root,"node_modules/cspell/bin.mjs"));
        return JSON.parse(fs.readFileSync(path.join(root,"node_modules/cspell/package.json"))).version;
      }):"not-configured",
      sudachi:version(()=>py.sudachi), dictionary:{package:"sudachidict-core",version:version(()=>py.dictionary.version)}};
  }
  const reports=[], originals=new Map(), views=new Map();
  let rejected=false;
  const declared=Array.isArray(claims)?claims:[null];
  for(const [index,claim] of declared.entries()) {
    const file=claim?.path;
    if(hook && typeof file==="string" && !files.includes(file)) continue;
    const label = v => typeof v==="string" && /^[\p{L}\p{N}._-]{1,160}$/u.test(v) ? v : null;
    const info={index, sourceId:label(claim?.sourceId), sourceVersion:label(claim?.version), ranges:[]};
    reports.push(info);
    if(typeof file!=="string" || !files.includes(file) || !file.endsWith(".md") ||
        /[\\:\p{C}]/u.test(file) || file.split("/").some(p=>["",".",".."].includes(p))) {
      info.reason="invalid-target"; rejected=true; continue;
    }
    info.path=file;
    if (request.baseline.status===2) {info.reason="ordinary-check-unavailable";rejected=true;continue;}
    if (!initial) {info.reason="source-unavailable"; rejected=true; continue;}
    const full=path.join(root,file);
    try {
      if(fs.realpathSync(full)!==full) throw Error("not the selected file");
      if(!originals.has(file)) originals.set(file,fs.readFileSync(full));
    } catch {info.reason="invalid-target"; rejected=true; continue;}
    const body=views.has(file)?Buffer.from(views.get(file)):originals.get(file);
    versions??=checkerVersions();
    if (!versions.yaml || !versions.pyYaml || !versions.cspell || !versions.sudachi || !versions.dictionary.version || !versions.parser) {
      info.reason="checker-unavailable"; rejected=true; continue;
    }
    let quote;
    try {
      const inspect = reader => ({quote:inspectQuote(root,file,claim,reader,body,{python,checkSpelling})});
      quote = withFixedSource(root,claim,descriptor,inspect)().quote;
    } catch {info.reason="checker-unavailable"; rejected=true; continue;}
    if(quote.error || !quote.ranges.length) {info.reason=quote.error||"unverified";rejected=true;continue;}
    const chars=Array.from(body.toString("utf8"));
    for(const [lo,hi] of quote.ranges) for(let i=lo;i<hi;i++) chars[i]=" ";
    views.set(file,chars.join("")); info.reason="verified"; info.ranges=quote.ranges;
  }
  if(!reports.length) return null;
  const input=JSON.stringify([...views]);
  function failure(reason){
    for (const r of reports) {r.ranges=[];r.reason=reason;}
    return finish(request.baseline,true);
  }
  let filtered;
  try {
    if (!views.size && rejected) {
      filtered = request.baseline;
    } else if(hook){
      const args=["--files",...files];
      const w=run("check-markdown-whitelist.js",process.execPath,args);
      if(!equal(request.whitelist,w)) return failure("baseline-mismatch");
      filtered=run("check-markdown-whitelist.js",process.execPath,["--document-views",...args],input);
      if(filtered.status===0 && checkSpelling){
        for(const file of files){
          const args=["--no-color","--no-progress","--no-summary"];
          const v=views.get(file);
          const disk=run("run-cspell-markdown.js",process.execPath,[...args,file.startsWith("-")?"./"+file:file]);
          if(v!==undefined && !equal(disk,run("run-cspell-markdown.js",process.execPath,[...args,"stdin://"+file],originals.get(file)))) return failure("baseline-mismatch");
          const row=v===undefined?disk:run("run-cspell-markdown.js",process.execPath,[...args,"stdin://"+file],v);
          filtered.status=Math.max(filtered.status,row.status);
          filtered.stdout+=row.stdout; filtered.stderr+=row.stderr;
        }
      }
    } else {
      const cmd="check-markdown-whitelist-sudachi.py", args=["--list-unknown"];
      if(!equal(request.baseline,run(cmd,python,args))) return failure("baseline-mismatch");
      filtered=run(cmd,python,[...args,"--document-views"],input);
    }
  } catch { return failure("checker-unavailable"); }
  if(!fs.readFileSync(config).equals(before) || [...originals].some(([p,b])=>!fs.readFileSync(path.join(root,p)).equals(b))) return failure("input-changed");
  if (initial && current()!==initial) {
    filtered=request.baseline; rejected=true;
    for (const report of reports) { report.reason="source-not-current"; report.ranges=[]; }
  }
  return finish(filtered,rejected);
  function finish(filtered,rejected){
    const checkers=Object.fromEntries(["check-markdown-whitelist.js","check-markdown-whitelist-sudachi.py","run-cspell-markdown.js"].map(name=>[name,sha(fs.readFileSync(path.join(__dirname,name)))]));
    return {...filtered,status:rejected?Math.max(1,filtered.status):filtered.status, audit:{adapter:"fixed-source-consumer-v2", checkerSourceSha256:checkers, runtimeVersions:versions??checkerVersions(), declarations:reports, terminologyExit:filtered.status}};
  }
}
try { process.stdout.write(JSON.stringify(decide(JSON.parse(fs.readFileSync(0,"utf8"))))); }
catch { process.stdout.write("null"); }
