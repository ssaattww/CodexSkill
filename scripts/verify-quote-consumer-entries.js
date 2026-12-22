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
function entries(name, configured=true, interrupt=false) {
  const prof=path.join(scripts,"current-quote-source.json");
  const active=interrupt && fs.readFileSync(prof);
  const opt = configured ? ["--trusted-quote-install",install] : [];
  const event = { cwd:root, hook_event_name:"PostToolUse", tool_name:"Edit", tool_input:{file_path:at(file)} };
  const hook=run("python3",[path.join(repo,"skills/markdown-word-checker/hooks/post_tool_use_markdown_lint.py"),...opt],JSON.stringify(event));
  assert.equal(hook.status,0,hook.stderr);
  const focused=JSON.parse(hook.stdout).hookSpecificOutput.additionalContext.markdownWordChecker;
  if (interrupt) { assert.equal(fs.existsSync(prof),false); fs.writeFileSync(prof,active); }
  const out=at("tools/lint/artifacts/"+name);
  const ci=run("python3",[at("tools/lint/scripts/run_markdown_word_check.py"),"--mode","enforce","--scope","full","--output-dir",out,...opt]);
  if (interrupt) assert.equal(fs.existsSync(prof),false);
  const result=JSON.parse(fs.readFileSync(path.join(out,"result.json")));
  return {hook:focused.state, hookStreams:focused.commands.map(c=>[c.exit_status,c.stdout,c.stderr]), ciStatus:ci.status,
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
  assert.deepEqual(fs.readFileSync(at(file)),original);
  put(file,Buffer.concat([original,Buffer.from("\nqzotherword\n")]));
  const same=snapshots.sameFile=entries("same-file");
  assert.equal(same.hook,"failed gate"); assert.equal(same.ciStatus,1);
  assert.match(same.unknown,/qzotherword/); assert.doesNotMatch(same.unknown,/qztrouva/);
  put(file,original); put("docs/other.md","qzotherword\n");
  const other=snapshots.otherFile=entries("other-file");
  assert.equal(other.hook,"pass"); assert.equal(other.ciStatus,1);
  assert.match(other.unknown,/qzotherword/); assert.match(other.unknown,/qztrouva/);
  fs.unlinkSync(at("docs/other.md"));
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,quoteClaims:[{...claim,recipient:"丙"}]}));
  assert.deepEqual(entries("wrong-recipient"),baseline);
  put("tools/lint/markdown-targets.json",JSON.stringify({...target,authority:{file:authority,sha256:hash(primary)},trustedQuoteInstall:install}));
  fs.unlinkSync(prof); assert.deepEqual(entries("self-asserted"),baseline);
  current(Buffer.from("[]"),"2"); assert.deepEqual(entries("withdrawn"),baseline);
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
  try { assert.deepEqual(entries("withdrawn-mid-run",true,true),baseline); }
  finally { if (saved===undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS=saved; }
  current(primary,"3"); fs.unlinkSync(authority); assert.deepEqual(entries("missing"),baseline);
  put("tools/lint/markdown-targets.json", JSON.stringify({})); current(primary,"4");
  assert.deepEqual(entries("no-claim"),baseline);
  console.log(JSON.stringify({snapshots,retained:["unconfigured","wrong-recipient","self-asserted","withdrawn","withdrawn-mid-run","missing","no-claim"]},null,2));
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
