"use strict";
// Run both real consumer entries against originals; the installation and source are synthetic.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const repo = path.resolve(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "quote-consumer-"));
const root = path.join(tmp, "consumer"), authority = path.join(tmp, "source.json");
const install=path.join(tmp,"installed"), scripts=path.join(install,"skills/review-enforcer/scripts");
const file = "docs/sample.md", sourceId = "資料", version = "v3", speaker = "甲", recipient = "乙";
const text = "フラミポを qztrouva に伝えて。⚽🦆";
const primary = Buffer.from('[{"sourceId":"資料","version":"v3","speaker":"甲","recipient":"乙","text":"フラミポを qztrouva に伝えて。⚽🦆"}]');
const original = Buffer.from("確認\n\n甲 → 乙（資料@v3）\n\n> " + text + "\n");
const claim = { sourceId, version, speaker, recipient, text, path: file, line: 5 };
const hash = b => crypto.createHash("sha256").update(b).digest("hex");
function at(p) { return path.join(root,p); }
function run(bin,args,input) {
  const r=spawnSync(bin,args,{cwd:root, input, encoding:"utf8"});
  if (r.error || r.status===null) throw Error(r.error || "interrupted");
  return r;
}
function put(p,data) { fs.mkdirSync(path.dirname(at(p)),{recursive:true}); fs.writeFileSync(at(p),data); }
function entries(name, configured=true, interrupt=false, python="python3") {
  const prof=path.join(scripts,"current-quote-source.json");
  const active=interrupt && fs.readFileSync(prof);
  const opt = configured ? ["--trusted-quote-install",install] : [];
  const event = name==="multi-edit" ? {cwd:root,hook_event_name:"PostToolUse",tool_name:"apply_patch",tool_input:{patch:"*** Begin Patch\n*** Update File: docs/sample.md\n*** Update File: docs/second.md\n*** End Patch"}} : { cwd:root, hook_event_name:"PostToolUse", tool_name:"Edit", tool_input:{file_path:at(file)} };
  const hook=run(python,[path.join(repo,"skills/markdown-word-checker/hooks/post_tool_use_markdown_lint.py"),...opt],JSON.stringify(event));
  assert.equal(hook.status,0,hook.stderr);
  const focused=JSON.parse(hook.stdout).hookSpecificOutput.additionalContext.markdownWordChecker;
  if (interrupt) { assert.equal(fs.existsSync(prof),false); fs.writeFileSync(prof,active); }
  const out=at("tools/lint/artifacts/"+name);
  const ci=run(python,[at("tools/lint/scripts/run_markdown_word_check.py"),"--mode","enforce","--scope","full","--output-dir",out,...opt]);
  if (interrupt) assert.equal(fs.existsSync(prof),false);
  const result=JSON.parse(fs.readFileSync(path.join(out,"result.json")));
  if(result.quote_audit){assert.ok(result.quote_audit.adapter); assert.ok(fs.existsSync(path.join(out,"ordinary.stderr.log")));}
  return {hAudit:focused.quote_audit,cAudit:result.quote_audit,original:result.ordinary_exit_code,effective:result.effective_exit_code,hook:focused.state, hookStreams:focused.commands.map(c=>[c.exit_status,c.stdout,c.stderr]), ciStatus:ci.status,
    ci:result.state, unknown:fs.readFileSync(path.join(out,"stdout.log"),"utf8"), violations:fs.readFileSync(path.join(out,"stderr.log"),"utf8")};
}
try {
  put(file,original); put("package.json",'{"private":true}'); put("cspell.config.jsonc",'{"language":"en","files":["**/*.md"]}');
  const target = {ignoreDirectories:["node_modules",".git"],ignoredPrefixes:["tools/lint/"],quoteClaims:[claim]};
  put("tools/lint/markdown-targets.json",JSON.stringify(target)); put("tools/lint/markdown-whitelist.yaml","entries:\n- term: zqxokword\n  description: 確認用\n");
  const lint=path.join(repo,"skills/review-enforcer/scripts");
  put("tools/lint/scripts/check-markdown-whitelist-sudachi.py",fs.readFileSync(path.join(lint,"check-markdown-whitelist-sudachi.py")));
  put("tools/lint/scripts/run_markdown_word_check.py",fs.readFileSync(path.join(repo,"skills/markdown-word-checker/templates/repo/tools/lint/scripts/run_markdown_word_check.py")));
  fs.symlinkSync(path.dirname(path.dirname(require.resolve("yaml/package.json"))),at("node_modules"),"junction");
  assert.equal(run("git",["init","-q"]).status,0);
  assert.equal(run("git",["-c","user.name=fixture","-c","user.email=fixture@example.invalid","commit","--allow-empty","-qm","fixture"]).status,0);

  fs.cpSync(lint,scripts,{recursive:true});
  const prof=path.join(scripts,"current-quote-source.json");
  function current(bytes,generation) {
    fs.writeFileSync(authority,bytes);
    fs.writeFileSync(prof,JSON.stringify({repository:fs.realpathSync(root),file:authority,sha256:hash(bytes),generation}));
  }
  const snapshots={};
  const baseline=snapshots.default=entries("default",false);
  assert.equal(baseline.hook,"failed gate"); assert.equal(baseline.ci,"needs_user_review");
  assert.equal(baseline.ciStatus,1);
  assert.deepEqual(entries("unconfigured"),baseline);
  current(primary,"1");
  const good=snapshots.configured=entries("configured");
  assert.equal(good.hook,"pass",JSON.stringify(good));
  assert.deepEqual([good.ci,good.ciStatus,good.unknown,good.violations],["pass",0,"",""]);
  assert.deepEqual([good.original,good.effective],[1,0]);
  assert.equal(good.cAudit.declarations[0].sourceId,sourceId);
  assert.ok(good.cAudit.declarations[0].ranges.length);
  assert.ok(Object.values(good.cAudit.checkerSourceSha256).every(v=>/^[a-f0-9]{64}$/.test(v)));
  assert.deepEqual(fs.readFileSync(at(file)),original);
  for(const audit of [good.hAudit[0],good.cAudit]) {
    const actual=audit.runtimeVersions;
    assert.equal(actual.cspell,JSON.parse(fs.readFileSync(at("node_modules/cspell/package.json"))).version);
    assert.equal(actual.parser,require("@textlint/markdown-to-ast/package.json").version);
    assert.equal(actual.yaml,JSON.parse(fs.readFileSync(at("node_modules/yaml/package.json"))).version);
    assert.equal(actual.pyYaml,run("python3",["-c","import yaml;print(yaml.__version__)"]).stdout.trim());
    const expected=JSON.parse(run("python3",["-c","import json; from importlib.metadata import version; print(json.dumps([version('SudachiPy'),version('SudachiDict-core')]))"]).stdout);
    assert.deepEqual([actual.sudachi,actual.dictionary.version],expected);
    assert.equal(actual.dictionary.package,"sudachidict-core");
  }
  put("-minutes.md","qzotherword\n");
  const dash=snapshots.otherDash=entries("other-dash");
  assert.equal(dash.hook,"pass");assert.equal(dash.ciStatus,1);
  assert.equal(dash.cAudit.declarations[0].reason,"verified");assert.match(dash.violations,/-minutes\.md/);assert.doesNotMatch(dash.violations,/qztrouva/);
  fs.unlinkSync(at("-minutes.md"));
  put(file,Buffer.concat([original,Buffer.from("\n"+"qzotherword\n".repeat(110))]));
  const large=snapshots.long=entries("long");
  assert.equal(large.hAudit[0].declarations[0].reason,"verified");assert.equal(large.hook,"failed gate");
  assert.match(large.hookStreams[1][2],/truncated/);assert.match(large.hookStreams.at(-1)[2],/truncated/);
  assert.doesNotMatch(large.hookStreams.at(-1)[2],/qztrouva/);assert.match(large.hookStreams.at(-1)[2],/qzotherword/);
  assert.equal(large.cAudit.declarations[0].reason,"verified");assert.doesNotMatch(large.violations,/qztrouva/);
  put(file,original);
  // Absolute interpreter reproduces a launcher started outside its activated venv.
  const py=run("python3",["-c","import sys;print(sys.executable)"]).stdout.trim();
  const savedPath=process.env.PATH;
  const shim=path.join(tmp,"command-path");fs.mkdirSync(shim);
  // Fail the PATH lookup deterministically without touching the selected interpreter.
  fs.writeFileSync(path.join(shim,"python3"),"#!/bin/sh\nexit 87\n",{mode:0o755});
  process.env.PATH=shim+path.delimiter+savedPath;
  try {
    assert.equal(run("python3",["--version"]).status,87);
    const venv=snapshots.venv=entries("venv-absolute",true,false,py);
    assert.equal(venv.hook,"pass");assert.equal(venv.ciStatus,0);
  } finally {process.env.PATH=savedPath;}
  const emptyVenv=path.join(tmp,"empty-venv");
  assert.equal(run(py,["-m","venv","--without-pip",emptyVenv]).status,0);
  const emptyPython=process.platform==="win32"?path.join(emptyVenv,"Scripts","python.exe"):path.join(emptyVenv,"bin","python");
  const noPy=snapshots.noPythonDeps=entries("no-python-deps",true,false,emptyPython);
  assert.equal(noPy.hAudit[0].declarations[0].reason,"checker-unavailable");
  assert.equal(noPy.cAudit.declarations[0].reason,"ordinary-check-unavailable");
  assert.equal(noPy.original,2);assert.equal(noPy.ciStatus,2);assert.equal(noPy.ci,"failed");
  for(const audit of [noPy.hAudit[0],noPy.cAudit]) assert.equal(audit.runtimeVersions.pyYaml,null);
  assert.match(noPy.violations,/missing|required|install/i);
  fs.renameSync(at("cspell.config.jsonc"),at("disabled.json"));
  const skipped=snapshots.noSpelling=entries("no-spelling");
  assert.equal(skipped.hook,"pass");assert.equal(skipped.ciStatus,0);
  for(const audit of [skipped.hAudit[0],skipped.cAudit]) assert.equal(audit.runtimeVersions.cspell,"not-configured");
  fs.renameSync(at("disabled.json"),at("cspell.config.jsonc"));
  // Isolated dependency tree: no writes to shared node_modules.
  const originalModules=fs.readlinkSync(at("node_modules"));
  fs.unlinkSync(at("node_modules"));fs.mkdirSync(at("node_modules"));
  fs.symlinkSync(path.join(originalModules,"yaml"),at("node_modules/yaml"),"junction");
  try {
    const unavailable=snapshots.noSpellExecutable=entries("checker-unavailable");
    for(const audit of [unavailable.hAudit[0],unavailable.cAudit]) {
      assert.equal(audit.declarations[0].reason,"checker-unavailable");assert.deepEqual(audit.declarations[0].ranges,[]);
      assert.equal(audit.runtimeVersions.cspell,null);
    }
    assert.equal(unavailable.hook,"failed gate");assert.equal(unavailable.ciStatus,1);
    assert.match(unavailable.violations,/qztrouva/);
  } finally {
    fs.unlinkSync(at("node_modules/yaml"));fs.rmdirSync(at("node_modules"));fs.symlinkSync(originalModules,at("node_modules"),"junction");
  }
  // Shadow the installed adapter's global yaml with a working checkout-local package
  // whose version metadata cannot identify a release. Never edit shared packages.
  fs.unlinkSync(at("node_modules"));fs.mkdirSync(at("node_modules"));
  fs.symlinkSync(path.join(originalModules,"cspell"),at("node_modules/cspell"),"junction");
  try {
    fs.cpSync(fs.realpathSync(path.join(originalModules,"yaml")),at("node_modules/yaml"),{recursive:true});
    const manifest=JSON.parse(fs.readFileSync(at("node_modules/yaml/package.json"))); delete manifest.version;
    put("node_modules/yaml/package.json",JSON.stringify(manifest));
    const missing=snapshots.noYamlVersion=entries("unknown-yaml-version");
    for(const audit of [missing.hAudit[0],missing.cAudit]) {
      assert.equal(audit.runtimeVersions.yaml,null);
      assert.equal(audit.runtimeVersions.pyYaml,good.cAudit.runtimeVersions.pyYaml);
      assert.equal(audit.declarations[0].reason,"checker-unavailable");assert.deepEqual(audit.declarations[0].ranges,[]);
    }
    assert.equal(missing.hook,"failed gate");assert.equal(missing.ciStatus,1);assert.match(missing.violations,/qztrouva/);
  } finally {
    fs.rmSync(at("node_modules/yaml"),{recursive:true});fs.unlinkSync(at("node_modules/cspell"));fs.rmdirSync(at("node_modules"));fs.symlinkSync(originalModules,at("node_modules"),"junction");
  }
  put(file,Buffer.concat([original,Buffer.from("\nqzotherword\n")]));
  const same=snapshots.sameFile=entries("same-file");
  assert.equal(same.hook,"failed gate"); assert.equal(same.ciStatus,1);
  assert.match(same.unknown,/qzotherword/); assert.doesNotMatch(same.unknown,/qztrouva/);
  put(file,original); put("docs/other.md","qzotherword\n");
  const other=snapshots.otherFile=entries("other-file");
  assert.equal(other.hook,"pass"); assert.equal(other.ciStatus,1);
  assert.match(other.unknown,/qzotherword/); assert.doesNotMatch(other.unknown,/qztrouva/);
  fs.unlinkSync(at("docs/other.md"));
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[{...claim,recipient:"丙"}]}));
  const wrong=entries("wrong-recipient"); assert.equal(wrong.ciStatus,1);assert.equal(wrong.violations,baseline.violations); assert.equal(wrong.hAudit[0].declarations[0].reason,"source-record");
  put(file,"確認\n"); put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[{path:file,line:5}]}));
  const invalid=snapshots.invalid=entries("invalid-quiet"); assert.equal(invalid.hook,"failed gate");assert.equal(invalid.ciStatus,1);assert.equal(invalid.original,0);assert.equal(invalid.effective,1);
  const secondRecord={sourceId:"別資料",version:"v2",speaker:"甲",recipient:"乙",text:"qzvalidate"};
  const secondClaim={...secondRecord,path:file,line:9};
  current(Buffer.from(JSON.stringify([...JSON.parse(primary),secondRecord])),"two");
  put(file,Buffer.concat([original,Buffer.from("\n甲 → 乙（別資料@v2）\n\n> qzvalidate\n")]));
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[claim,secondClaim]}));
  const two=snapshots.two=entries("two");assert.equal(two.ciStatus,0,JSON.stringify(two)); assert.equal(two.hook,"pass");assert.equal(two.cAudit.declarations.length,2);
  put(file,original);put("docs/second.md","確認\n\n甲 → 乙（別資料@v2）\n\n> qzvalidate\n");
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[claim,{...secondClaim,path:"docs/second.md",line:5}]}));
  const multi=snapshots.multi=entries("multi-edit");assert.equal(multi.hook,"pass",JSON.stringify(multi));assert.equal(multi.hAudit[0].declarations.length,2);assert.equal(multi.ciStatus,0);
  fs.unlinkSync(at("docs/second.md"));
  const only={...JSON.parse(primary)[0],text:"zqxokword"};
  current(Buffer.from(JSON.stringify([only])),"spelling");
  put(file,"確認\n\n甲 → 乙（資料@v3）\n\n> zqxokword\n");
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[{...claim,text:only.text}]}));
  put("cspell.config.jsonc",JSON.stringify({language:"en",files:["**/*.md"],flagWords:["zqxokword"]}));
  const alone=entries("spell-only-baseline",false), fixed=entries("spell-only");
  assert.equal(alone.hook,"failed gate");assert.equal(alone.hookStreams[1][0],0);assert.equal(fixed.hook,"pass",JSON.stringify(fixed));snapshots.cspellOnly=[alone,fixed];
  put("cspell.config.jsonc",JSON.stringify({language:"en",files:["**/*.md"]}));put(file,original);
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,authority:{file:authority,sha256:hash(primary)},trustedQuoteInstall:install}));
  fs.unlinkSync(prof); assert.deepEqual(entries("self-asserted"),baseline);
  current(Buffer.from("[]"),"2"); assert.equal(entries("withdrawn").violations,baseline.violations);
  current(primary,"before-interruption");
  // Test-only scheduler: withdraw after the real child finishes, but before the
  // installed adapter's final currentness read; never skip or fake its output.
  const observer=path.join(tmp,"interrupt.cjs");
  fs.writeFileSync(observer,`if (process.argv[1] === ${JSON.stringify(path.join(scripts,"check-consumer-quote.js"))}) {
    const cp=require("node:child_process"), original=cp.spawnSync;
    cp.spawnSync=function(cmd,args,options) {
      const result=original.call(this,cmd,args,options);
      const marker=args.includes("--list-unknown") ||
        (args[0].endsWith("run-cspell-markdown.js") && args.at(-1)==="docs/sample.md");
      if (marker) require("node:fs").rmSync(${JSON.stringify(prof)},{force:true});
      return result;
    }
  }`);
  const saved=process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS=[saved,'--require='+observer].filter(Boolean).join(' ');
  try { verifyUnavailable("withdrawn-mid-run",baseline,"source-not-current",true); }
  finally { if (saved===undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS=saved; }
  function verifyUnavailable(name,normal,reason,interrupt=false) {
    const actual=entries(name,true,interrupt);
    assert.equal(actual.hook,"failed gate"); assert.equal(actual.ciStatus,1);
    assert.equal(actual.ci,"needs_user_review");
    assert.equal(actual.unknown,normal.unknown); assert.equal(actual.violations,normal.violations);
    const stable=rows=>rows.map(row=>row.map(cell=>typeof cell==="string"?cell.replace(/ [\d.]+ms/g," TIME"):cell));
    assert.deepEqual(stable(actual.hookStreams.slice(0,-1)),stable(normal.hookStreams));
    for (const audit of [actual.hAudit[0],actual.cAudit]) {
      assert.equal(audit.declarations[0].reason,reason);
      assert.deepEqual(audit.declarations[0].ranges,[]);
      assert.equal(audit.terminologyExit,normal.ciStatus);
    }
    assert.equal(actual.original,normal.ciStatus);assert.equal(actual.effective,1);
    snapshots[name]=actual;
  }
  current(primary,"3"); fs.unlinkSync(authority); verifyUnavailable("missing",baseline,"source-unavailable");
  const quiet={...JSON.parse(primary)[0],text:"確認"};
  put(file,"確認\n\n甲 → 乙（資料@v3）\n\n> 確認\n");
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[{...claim,text:quiet.text}]}));
  const quietNormal=entries("quiet-default",false);
  assert.equal(quietNormal.hook,"pass");assert.equal(quietNormal.ciStatus,0);
  function configuredQuiet(){current(Buffer.from(JSON.stringify([quiet])),"quiet");}
  configuredQuiet(); const quietOk=entries("quiet-verified");assert.equal(quietOk.hook,"pass");assert.equal(quietOk.ciStatus,0);
  fs.unlinkSync(authority);verifyUnavailable("quiet-missing",quietNormal,"source-unavailable");
  configuredQuiet();fs.writeFileSync(authority,"[]");verifyUnavailable("quiet-changed",quietNormal,"source-unavailable");
  configuredQuiet();fs.writeFileSync(prof,"{");verifyUnavailable("quiet-unreadable-profile",quietNormal,"source-unavailable");
  configuredQuiet();
  process.env.NODE_OPTIONS=[saved,'--require='+observer].filter(Boolean).join(' ');
  try { verifyUnavailable("quiet-late",quietNormal,"source-not-current",true); }
  finally { if(saved===undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS=saved; }
  put("tools/lint/markdown-targets.json",JSON.stringify({}));configuredQuiet();fs.unlinkSync(authority);
  const no=entries("quiet-no-declaration");assert.equal(no.hook,"pass");assert.equal(no.ciStatus,0);assert.equal(no.cAudit,undefined);
  put(file,original);
  put("tools/lint/markdown-targets.json", JSON.stringify({})); current(primary,"4");
  assert.deepEqual(entries("no-claim"),baseline);
  console.log(JSON.stringify({snapshots,retained:["unconfigured","wrong-recipient","self-asserted","withdrawn","withdrawn-mid-run","missing","no-claim"]},null,2));
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
