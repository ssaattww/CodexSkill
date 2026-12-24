# スキル階層設計

## 目的

Codex向け親／sub-agent flowと、利用者が親となるChatGPT chat worker flowを一元的に定義する。

実装、レビュー、レポート生成の意味論は親runtimeに依存しないcore Skillとして定義し、CodexとChatGPTはruntime wrapperからそれらを呼び出す。

この設計書をSkill hierarchyの正本とし、`skills/design/skill-hierarchy-design.md`と同一内容に保つ。

## 実行方式

- `親が実行`: Codex親agentがSkillを直接実行する。
- `親が呼び出し、sub-agentが実行`: Codex親agentがSkillを通じてsub-agentへ実作業を委譲する。
- `利用者が親としてChatGPT chatで実行`: 利用者が独立chatを起動し、そのchatが指定wrapper Skillを直接実行する。
- `runtime非依存Skillとして実行`: 親またはwrapperから渡されたcontextを使用し、Codex親、sub-agent、ChatGPT chat固有の制御を持たずに実作業を行う。

ChatGPT wrapperは別workerまたはsub-agentを起動しない。Codex向けwrapperとChatGPT向けwrapperは別の実行系として扱うが、実装、レビュー、レポートの意味論は同じcore Skillを使用する。

## Skill依存アーキテクチャ

```text
親非依存core Skill
├─ work-context-manager
├─ manual-reproduction-investigator
├─ implementation-worker
├─ review-worker
└─ report-writer

runtime wrapper
├─ Codex
│  ├─ implementation-executor
│  ├─ review-enforcer
│  └─ report-output-manager
└─ ChatGPT
   ├─ chat-implementation-worker
   ├─ chat-review-worker
   ├─ chat-report-writer
   └─ chat-handoff-manager
```

### Consumer repository の Skill 参照

consumer repository からこの checkout の Skill を開発時に参照する場合、consumer 側の `.agents/skills` を CodexSkill checkout の `skills/` へ向けるディレクトリ symlink とする。OS 固有の `ln -s` や `mklink` を手順へ直接埋め込まず、`python scripts/link_consumer_skills.py <consumer-repo>` を共通入口として使う。

consumer repository には CodexSkill checkout 自身またはその配下を指定できない。既存の `.agents` は consumer repository 内にある実ディレクトリだけを許可し、symlink、junction、その他の reparse point、非ディレクトリは拒否する。

同じ target を指す既存 symlink への再実行は成功として扱う。既存の実ディレクトリ、実ファイル、または別 target を指す symlink は自動置換しない。`.agents` の準備または symlink 作成に失敗した場合は、原因を標準エラーへ出力して非0で終了する。Windows で symlink 作成権限が拒否された場合は、管理者権限または Developer Mode が必要であることを明示し、copy や junction へ自動 fallback しない。

この consumer 側 symlink は CodexSkill repository の外側に作成する参照であり、CodexSkill repository 内の symlink を拒否する repository validation 契約を緩和しない。

### Core Skill

- `work-context-manager`
  - authority、scope、target identity、development policy、validation target、current-HEAD CI evidence、write boundaryを解決する
  - 実tool capabilityから`verification_capability`を`local_execution_available`または`remote_ci_only`として解決する
- `manual-reproduction-investigator`
  - 以前できた動作が現在できないとき、手動で成功を再現し、その成功に必要だった変更を比較試行で絞る。担当選定・実装・レポート保存は既存の担当に残す。
- `implementation-worker`
  - initial implementationとreview follow-upを実行する
  - routeに共通のvalidation evidenceを返し、runtime別のCI待機規則を保持しない
- `review-worker`
  - initial review、fix verification、independent final reviewを実行する
  - closure前のrequired-action completeness matrixを確認し、不足したfindingをclosure reviewへ渡さない
- `report-writer`
  - evidenceの意味を変えずにreportと簡易PR commentを生成する

全core SkillはCodex親、Codex sub-agent、ChatGPT親chatのいずれにも依存しない。

### Runtime wrapper

Codex wrapperはsub-agent dispatch、reviewer identity、normal review continuity、一度だけのfresh independent reviewerと同reviewerによるbounded closure、report path reservation identity、phase-specific report persistence、completion gateを所有する。

ChatGPT wrapperはcurrent-chat permission、connector、repository／PR persistence、chat continuity、cross-chat handoffを所有する。

### Astra承認の責務境界（Issue #67）

Astra対応は既存のCodex dispatch体系を拡張し、新しいSkill、core dependency、ChatGPT配布Skillを追加しない。詳細設計はrepositoryの`design/astra-escalation-design.md`と`design/adaptive-agent-assignment-design.md`、実行contractの正本は`sub-agent-task-manager`内の`references/astra-escalation.md`とする。

- `sub-agent-task-manager`が同一taskでの既存モデル実行・blocker証拠、Astra high限定、費用通知、scope付き承認、operationごとのgrant消費と失効を所有する。
- 通常defaultはLuna／Terra／Solを維持する。Astraは自動floorやavailability fallbackではなく、適格性確認後のproposalとする。
- 既定の承認は`single_turn`。明示的に選択された`task_until_completion`だけが同一task/scopeの継続を許可する。
- `codex-delegation-executor`はtask-local evidenceとgrant履歴をtask managerへ渡し、分割された別task/agentへ承認を継承しない。承認待ちやspawn拒否を親のAstra実行／`codex exec`で迂回しない。
- `review-enforcer`は既存Astra reviewerへの追加依頼、retry、work-starting resume、bounded closureの前にtask managerの`authorization_only`[^authorization-only]を呼ぶ。同じagentの再利用でも承認gateは省略しない。
- 担当者の同一性・継続性と独立レビューの終了条件は `review-enforcer` が管理する。

[^authorization-only]: `authorization_only` は、既存のAstra担当に依頼する操作だけについて承認結果を返す手順。実行設定の選び直し、起動、担当交代、報告の予約は行わない。
- 親は承認確認・single-turn grant消費・要求送信を直列化し、結果不明の送信や失敗後に同じgrantを再利用しない。poll、wait、結果取得は新規実行に含めない。
- `development-orchestrator`はapproval／capability stopを尊重し、継続・handoff・次taskへの移行でgrantを拡大しない。
- `report-output-manager`のparent-owned `Dispatch profile`へ`astra_authorization.schema_version: 1`を保存する。判定責務はtask managerに残し、deferred attestation中は親側evidenceとして保持する。
- role/default-role、full-history継承、availability置換、既存agent再利用でも同じgateを適用する。runtime profileが非公開なら`applied: null`を維持し、事前安全確認を省略しない。

既存Sol `xhigh/max`の承認・同一reviewer再利用規則、ChatGPT wrapperのsub-agent起動禁止、配布ZIP構成、core Skillのレビュー意味論は変更しない。
## #69の用語・文章品質レビュー（履歴）

Issue #69では`document-wording-review`を追加してChatGPT配布を9スキルへ拡張した履歴がある。ただし、#73の基準である#68取り込み後のcurrent mainには同Skillと関連配布変更が存在せず、`scripts/build_chatgpt_worker_skills.py`も4 wrapper + 4 coreの8スキルを配布する。#73は利用者が明示した#70復元だけを対象とし、#69の欠落内容は復元しない。

したがって現在のChatGPT配布契約は8スキルとする。#69の文書品質レビューを再導入する場合は、別scopeでSkill本体、caller、配布builder、設計を同時に復元・検証する。

## ChatGPTの2つの作業経路

Issue #70では既存のChatGPT wrapperを拡張し、通常チャット内の経路とRemote Desktop Commanderで利用者のPCを使う経路を提供した。#70時点の配布は8スキルだった。その後#69統合時には9スキルへ拡張した履歴があるが、#73の基準である#68取り込み後のcurrent mainでは#69の配布追加が欠落している。#73では#70だけを復元するため、現在の配布は実際のbuilderと一致する8スキルとする。通常・独立レビューの責務は変更せず、端末経由で別エージェントを起動することも認めない。

経路の指定と接続ツールの選択はChatGPT wrapperが担う。利用者の明示指定、Project Instructionの順で経路を決め、指定がなければRemote Desktop CommanderによるPC接続を基本経路とする。通常チャットは明示指定時だけ使う。`work-context-manager` はツール固有の処理を持たず、`execution_environment` として実行場所、対象HEAD、未コミット変更の識別情報、作業ツリーの所有者、依存ツールと権限の証拠を扱う。接続できることと `local_execution_available` は別に確認する。

PC上のファイル操作と検証に加え、PC接続経路の認可されたGit commit／pushはRemote Desktop Commanderで行う。GitHubコネクタはremote repository evidence、Issue・PR・コメント、exact-head CI確認に使う。RDC上のソースをチャット環境へ転送して公開せず、別タスクのワークツリーは変更しない。接続失敗、push失敗、対象不一致は停止理由として残し、無断で別経路へ切り替えない。

`implementation-worker` は実行場所と対象内容に結び付いた検証結果を返す。`report-writer` と `chat-handoff-manager` は成功・失敗、依存不足、診断保存先を保持する。schema version 3の引き継ぎでは `execution_environment` を追加し、旧packetの欠落はunknownとして再確認する。

詳細はリポジトリ内の `design/chat-execution-environment-design.md` に定義する。#73では#70のPC接続経路を維持したままcommit／pushの実行場所をRDCへ移す。#69の文章自己点検との接続は#69統合時の履歴であり、current #73 packageには含めない。

## Verification capabilityと状態遷移

`work-context-manager`はruntime名ではなく実際のtool capabilityでrouteを決め、context、report、handoffに`verification_capability`を記録する。

- `local_execution_available`: local test executorを利用できる。Codexだけでなくlocal executorを利用可能なChatGPT chatもこのrouteを使う。
- `remote_ci_only`: local test executorを利用できない。ChatGPTだけでなくshellを利用不能なCodex runtimeもこのrouteを使う。

commit、push、CI waitは別状態である。review対象を固定するcommitは両routeで必須だが、commitだけでpushまたはCI waitを意味しない。runtime-neutral coreはevidenceとreviewの意味論を扱い、Codex／ChatGPT wrapperはそれぞれ実行能力、authorized push、CI evidence取得と待機を管理する。

### Local route

`local_execution_available`では、変更範囲のlocal testを実行してからreview対象commitを作成し、reviewする。findingごとのreview/fix loopはlocal fix、該当local validation、commit、finding-limited closureで進め、CI完了を待たない。closure依頼前に、全required action、production実装、actual composition fixture、focused evidenceをfindingごとに揃えたcompleteness matrixを確認する。

CIを発火するpush前には該当local validationをGreenにする。inner loopはfocused evidenceを再利用し、broader validationとは別に、normal cycle収束後のfinal publication candidate HEADへrepository-defined full local equivalence gateをちょうど一度実行してexact-HEAD evidenceを記録する。content deltaでcandidateが変わった場合だけ旧runをinvalidatedとして保持して再実行する。final attestation後にfinal pushを行い、PR作成または更新後にexact-head `pull_request` required CIだけをmerge gateとして一度待つ。repository policyが要求しない`push` runは待たない。

### Remote CI route

`remote_ci_only`ではlocal validationを実行できないため、authorized push後のmatching current-HEAD CIを正式なverification evidenceとして待機できる。matching runが不在、未完了、または失敗なら成功扱いにせず、reportとhandoffへ記録する。review前commit、closure前completeness matrix、final attestation後のexact-head `pull_request` required CIは両routeの共通gateである。

共通動作を複数Skillから同一fileとして参照しない。共通動作は独立Skillとして定義し、wrapperまたは他のSkillがSkill名で呼び出す。

## Codex標準開発flow

```text
development-orchestrator [親]
├─ git-commit-manager [この親がコミットする直前]
├─ restart-handover-manager
├─ work-context-manager
├─ manual-reproduction-investigator [過去の成功と現在の失敗を比較する調査時のみ、選定済みの担当が使用]
├─ task-consistency-manager
├─ feedback-autonomy-boundary-manager [実装前の未確定仕様判定]
├─ design-doc-maintainer
│  ├─ codex-delegation-executor
│  │  └─ design-executor
│  └─ task-consistency-manager
├─ tdd-executor [対象repositoryが明示要求する場合だけ]
│  ├─ work-context-manager
│  ├─ codex-delegation-executor
│  │  └─ implementation-executor [wrapper]
│  │     ├─ work-context-manager
│  │     └─ implementation-worker
│  └─ sub-agent-task-manager [test evidence]
├─ codex-delegation-executor
│  ├─ implementation-executor [wrapper]
│  │  ├─ work-context-manager
│  │  └─ implementation-worker
│  ├─ design-executor
│  ├─ sub-agent-task-manager [verification]
│  └─ report-output-manager [normal persistence]
│     ├─ work-context-manager
│     ├─ report-writer
│     └─ git-commit-manager [normal_report、保存をコミットする場合]
├─ review-enforcer [wrapper]
│  ├─ work-context-manager
│  ├─ markdown-word-checker
│  ├─ sub-agent-task-manager [normal reviewer / normal_persistence]
│  │  └─ review-worker
│  ├─ 既存レビュワーへの再依頼 [全モデル: sub-agent-task-manager の範囲条件を確認]
│  │  ├─ 範囲内で Astra を継続: sub-agent-task-manager [authorization_only]
│  │  └─ 対象・観点などが変わる場合: 親へ戻し、別の範囲を新規担当へ依頼
│  ├─ report-output-manager [normal-review persistence]
│  │  ├─ work-context-manager
│  │  ├─ report-writer
│  │  └─ git-commit-manager [normal_report、保存をコミットする場合]
│  ├─ report-output-manager [independent reservation-only]
│  │  └─ work-context-manager
│  ├─ sub-agent-task-manager [fresh independent final reviewer / deferred_attestation / reuse reservation]
│  │  └─ review-worker
│  └─ report-output-manager [passing attestation persistence]
│     ├─ work-context-manager
│     ├─ report-writer
│     └─ git-commit-manager [report_attestation、保存をコミットする場合]
├─ progress-sync-manager
├─ git-workflow-manager
│  ├─ git-branch-starter
│  ├─ git-commit-manager
│  ├─ git-pr-submitter
│  └─ git-review-followup-manager
├─ feedback-points-manager
│  └─ feedback-points-sanitizer
└─ skill-authoring-wrapper
```

IbisDuck（`ibis-ssl/Duck`）を対象にする場合、または本人・対象リポジトリが親を管理専任に指定した場合、`codex-delegation-executor` が規模より先に担当を決める。実装・設計詳細・原因調査は子に任せ、親は範囲の決定、成果の受理、統合、PR報告を担う。既存の本人指定・承認と、実装から独立したレビューの担当は変えない。

## 委任結果を待つ条件

親の `development-orchestrator` は、新規依頼や作業を伴う差し戻しの前に、結果が必要な工程と理由を記録する。調査結果で設計・対象範囲・期待する挙動が変わる工程は、証拠を確認するまで設計更新・テスト先行・実装を始めない。並走できる調査の理由は計画または報告に残す。

結果が必要なレビューの終了・コミット・PR更新・完了報告も待つ。依存しない作業は続け、短い間隔の進捗問い合わせは繰り返さない。親は報告・差分・検証証拠を照合し、受け入れたら追加承認が不要な次の工程へ進む。返信や通知だけでは完了としない。既存の承認と独立レビューの責務は維持する。

## TDD適用境界

TDD要否は対象repositoryの明示的なinstruction、accepted design、または利用者指示が決める。

- `development-orchestrator`は`work-context-manager`でgoverning sourceを確認する
- TDDが明示要求される場合だけ`tdd-executor`を呼ぶ
- `tdd-executor`は`implementation-executor`から`implementation-worker`を呼び出す
- TDDが要求されない場合は`not applicable`として通常implementationへ進む
- codeまたはtestを変更するという事実だけではTDD適用理由にならない
- CodexSkill repository自身の保守にはTDDを適用しない

CodexSkill固有の非TDD方針はroot `AGENTS.md`をrepository-level authorityとする。

## Codexレビュー契約

Codexでも独立最終レビューを必須とし、技術レビューの意味論には`review-worker`を使用する。

### 通常レビューcycle

1. 実装後に`review-enforcer`を実行する。
2. 専用normal reviewer sub-agentを選ぶ。
3. reviewerは`work-context-manager`でtargetとevidenceを解決する。
4. initial reviewとして`review-worker`を実行する。
5. finding、review criteria、reviewed HEAD、fix context、held、unexploredをreportへ保持する。
6. 指摘を受けた親は、後述の標準作業手順13に従って証拠と設計・固定タスク一覧を照合し、分類に応じた作業へ戻す。
7. 修正後は全モデルで `sub-agent-task-manager` の範囲条件を確認する。同じ成果物・同じ観点の小修正を再確認する場合のみ既存担当に依頼し、文脈を引き継ぐ理由を依頼文に記す。Astra の継続は追加で `authorization_only` による承認確認を通す。対象・観点などが変わる場合は親へ戻し、別のレビューとして新規担当に依頼する。
8. `review-worker`の修正確認では、元の指摘に対応する修正差分、直接の影響、同種の欠陥が起きる箇所を確認する。無関係な変更は別の範囲として親に返す。
9. closure依頼前に、findingごとの全required action、production実装、actual composition fixture、focused evidenceをcompleteness matrixで確認する。不足があればreviewerへ渡さない。
10. normal review／fix verification report、implementation report、verification report、tracking、designを保存してcommitする。pushとCI waitはverification routeに従う別状態であり、local routeのreview/fix loopに含めない。
11. required findingが解消または明示的にdispositionされるまで、bounded normal cycleを継続する。

元のnormal reviewerが必要な修正確認を継続できない場合は、reviewer・findingのidentity、対象HEAD、根拠を保持し、同一担当が再開するまで当該判定だけを未完とする。

finding identityとsource severityはcontinuity-bearing evidenceとして維持する。severityを変更する場合は、source severity、new severity、evidence-based reason、approving authorityを明示する。downstream reportの転記誤りはhistorical reportを黙って書き換えず、current erratumとして記録する。

### Pre-freeze gate

normal review cycleが収束した後、independent final reviewのtargetをfreezeする前に、次を完了する。

- parent-owned end-of-Issue Skill-gap decision
- current scopeで実行する`skill-authoring-wrapper`作業
- feedback classificationと`feedback-points-manager`によるledger同期
- repository-backed normal handoff
- implementation、design、workflow、configuration、tracking、normal review report、fix-verification report、verification report
- routeに応じたcurrent-HEAD validation evidence。`remote_ci_only`ではmatching current-HEAD CIを正式evidenceとして待機でき、`local_execution_available`ではfinal attestation後のexact-head `pull_request` required CIだけをmerge gateとして一度待つ

上記の処理でrepository fileが変わった場合、validation、report、tracking、commitを行い、verification routeに従ってpushし、normal reviewまたはfix verificationへ戻る。新しいrepository writeが残った状態でfreezeしてはならない。

### 独立最終レビュー

pre-freeze gateを通過し、全ての非final変更がcommitされた後に、`review-enforcer`が`report-output-manager`のreservation-only phaseを一度だけ実行する。exact independent-final-review report pathをmetadataとして予約し、`reservation_owner: review-enforcer`、stable `reservation_identity`、reserved path、reservation evidence、`reservation_state: metadata_only`を記録する。ここでは`report-writer`を呼ばず、repository report fileを作成・編集しない。

その後、`local_execution_available`ではvalidated local committed HEADをpushせずに、`remote_ci_only`ではauthorized pre-review pushとmatching current-HEAD CIをformal evidenceとして、そのHEADを`reviewed implementation HEAD`に固定する。

fresh reviewerは次を満たす。

- implementation sub-agentと異なること
- 通常reviewerと異なること
- review fixを実装していないこと
- 原則`fork_turns: "none"`で起動すること
- frozen reviewed implementation HEADを対象とすること
- 要件、設計、final diff、全変更file、直接依存、tracking、normal report、current HEAD固有validation evidenceを読むこと
- reviewer identityとindependence evidenceを記録すること
- `review-worker`のindependent final reviewを実行すること
- 過去review結論を読む前に独立passを行うこと
- `review-enforcer`が予約した`pre_reserved_report_path`と`reservation_identity`を`sub-agent-task-manager`からmetadataとして受け取ること
- そのreservationを再作成せず、reserved repository report fileを作成・編集しないこと
- findings、coverage、commands/evidence、verdict、risks、unexploredをstructured evidenceとしてparentへ返すこと

`sub-agent-task-manager`はindependent-final dispatch時に予約を作成しない。`review-enforcer`から渡されたpre-freeze reservation identityを検証・継承し、欠落・曖昧・post-freeze reservationであればdispatchをblockする。

独立最終レビューはtask lifecycleで一度だけの全coverage passである。required findingまたは新しいrepository write obligationが出た場合はterminal stateを無効化する。親は標準作業手順20の裁定を経て、修正対象をnormal reviewerのfix verificationへ戻す。HEAD更新後は最初の独立reviewerが、同じreservation identityを保持したまま、completeness matrixを満たしたfinding／CI-deltaだけをbounded closureとして確認し、新しい観点や再度の全coverage passを行わない。passing verdict前にreserved report fileを作らない。

normal reviewだけ、同じreviewerによる再reviewだけ、親agent自身のreviewだけでは完了条件を満たさない。

## 最終review reportの終端規則

独立最終レビューのtechnical verdictは`reviewed implementation HEAD`へ結び付ける。

passing verdict後に詳細reportをrepositoryへ保存する場合だけ、`report-output-manager`のattestation-persistence phaseで`report-writer`を呼び、review開始前に予約した同じpathへreportを初めてmaterializeする。次の条件を全て満たす1回だけの`report-attestation commit`を許可する。

- independent-final-review report pathはreview開始前に`review-enforcer`が一度だけmetadata予約している
- stable `reservation_identity`がreview dispatch、bounded closure、attestation persistenceで同一である
- passing verdict前にreserved report fileを作成・編集していない
- report-attestation commitのfirst parentはreviewed implementation HEADである
- reviewed implementation HEADの後に存在するcommitはこの1件だけである
- diffはreservation identityに結び付くindependent-final-review report pathだけを変更する
- reportはreviewed implementation HEADとadministrative attestationであることを明記する
- executable、Skill、design、workflow、configuration、tracking、feedback、handoff、product fileを変更しない
- report-attestation commit以後にrepository commitを作らない
- 親またはwrapperがallowlist diffを検証し、結果をPR bodyまたはPR commentへ記録する

report-attestation commit後のfinal push、PR作成または更新、exact-head `pull_request` required CI待機は、report-attestation後にGit HEADを変更しないmerge gateであり、attestationを無効化しない。local routeではこの一回だけを待ち、`push` runはrepository policyが要求しない限り待たない。

完了identityは次のpairで表す。

```yaml
reviewed_implementation_head: full_sha
report_attestation_head: full_sha | null
```

report-attestation commitは新しいimplementation contentへverdictを転用するものではない。条件外のpost-review commitが1件でも発生した場合、完了状態を無効化し、normal fix verificationと同一independent reviewerのbounded finding／CI-delta closureへ戻る。

attestation後に許可するのはGit HEADを変更しない処理だけである。

- PR body／PR commentの更新
- review request
- external Issueの作成または更新
- inlineまたはPR branch外のhandoff transport

attestation後にrepository writeの必要性が判明した場合はterminal stateを無効化し、normal cycleへ戻る。

## ChatGPT chat worker flow

```text
利用者 [親]
├─ Chat A: chat-implementation-worker [initial implementation]
│  ├─ work-context-manager
│  ├─ implementation-worker
│  ├─ report-writer
│  └─ chat-handoff-manager
├─ Chat B: chat-review-worker [initial review]
│  ├─ work-context-manager
│  ├─ review-worker
│  ├─ report-writer
│  └─ chat-handoff-manager
├─ Chat A: chat-implementation-worker [review follow-up]
├─ Chat B: chat-review-worker [fix verification]
├─ Chat C: chat-review-worker [independent final review]
└─ Report chat: chat-report-writer [必要な場合のみ]
   ├─ work-context-manager
   ├─ report-writer
   └─ chat-handoff-manager
```

initial reviewとfix verificationは同じnormal review chatを継続する。independent final reviewは、implementation、review fix、normal reviewに参加していない新規chatで実施する。

### 初回実装

```text
Issue #<number>を開始してください。
```

`chat-implementation-worker`がrepository stateと権限を管理し、`work-context-manager`と`implementation-worker`を呼び出す。

### 初回レビュー

```text
PR #<number>を初回レビューしてください。
```

`chat-review-worker`がreview modeとreviewer identityを管理し、`review-worker`のinitial reviewを呼び出す。

### レビュー対応

```text
レビュー結果に対応してください。
```

初回実装chatを継続し、`implementation-worker`のreview follow-upでfinding、直接原因、影響境界、同一欠陥classだけを修正する。

### 修正確認

```text
PR #<number>の修正確認をしてください。
```

初回レビューと同じnormal review chatを継続し、`review-worker`のfix verificationを実行する。

### 独立最終レビュー

```text
PR #<number>を独立レビューしてください。
```

新規chatでfrozen reviewed implementation HEADを対象に`review-worker`のindependent final reviewを実行する。過去reviewの結論は独立pass後に照合する。

passing reportをrepositoryへ保存する場合は、Codexと同じreport-attestation終端規則を適用する。final handoffはattestation後にinlineで返し、repository commitを追加しない。

## ChatGPT登録用Skillセット

ChatGPTへ登録するwrapper Skillは次の4つである。

- `chat-implementation-worker`
- `chat-review-worker`
- `chat-report-writer`
- `chat-handoff-manager`

必須依存core Skillは次の4つである。

- `work-context-manager`
- `implementation-worker`
- `review-worker`
- `report-writer`

GitHub Releaseでは、8 Skillをそれぞれ独立したroot directoryとして含む単一ZIPを配布する。

```text
chatgpt-worker-skills.zip
├─ chat-implementation-worker/
├─ chat-review-worker/
├─ chat-report-writer/
├─ chat-handoff-manager/
├─ work-context-manager/
├─ implementation-worker/
├─ review-worker/
└─ report-writer/
```

各directoryには少なくとも`SKILL.md`が存在し、front matterの`name`とdirectory名を一致させる。

このZIPをChatGPTへuploadし、wrapperと依存core Skillを一括登録する。

## Handoff

handoff contractを複数Skillから同一fileとして参照しない。`chat-handoff-manager`を独立Skillとして使用する。

- reportとhandoffを別成果物とする
- schema version 3を使用する
- typed projectionとversioned `source_payloads`の両方を保持する
- source core Skillのcomplete outputをraw payloadとして保持し、typed fieldに表現できない情報を失わない
- development policy、planned validation、required failure diagnostics、blocked stateを保持する
- implementation failure diagnosticsとblocked itemsを保持する
- reviewer identity、reviewer continuity、independence evidenceを保持する
- reserved report pathsとreport-attestation allowed flag、first-parent、allowlist、forbidden path class、validation resultを保持する
- full findingのorigin、location、impact、evidence、required actionを保持する
- reviewed HEAD、required coverage、held、unexplored、requirements、intentionally untouched、test、CI artifact、commit、report／comment referenceを保持する
- schema version 1／2のoriginal packetを`source_payloads`として保存し、mapping不能fieldを捨てない
- repository write可能時は通常handoffを`reports/handoffs/`へ保存する
- PRまたはIssueから一意に特定できる場合は次workerがconnectorで取得する
- 一意に特定できない場合だけ利用者へpathまたはpacket本文を求める
- 前workerの権限は次chatへ自動継承しない
- unknownを推測で補完しない
- target Skill、mode、必要権限、参照先をpacketへ記録する
- final independent review後のhandoffはinlineまたはPR branch外でtransportし、report-attestation後のcommitを追加しない

## Release flow

`.github/workflows/release-chatgpt-worker-skills.yml`を使用する。

### pull request validation

- `AGENTS.md`、`README.md`、全Skill、`shared/**`、design、tasks、reports、builder、repository validator、`scripts/run_validation.py`、workflowの変更で実行する
- forbidden shared runtime pathだけを追加する変更でもvalidation workflowを起動する
- `opened`、`synchronize`、`reopened`では実PR HEAD SHAをcheckoutする
- build jobは`contents: read`だけを持ち、checkout credentialを保持しない
- `scripts/verify_skill_repository.py`で全Skillのfront matter、Skill名依存、active Markdown link、symlink、削除済みshared runtime path、hierarchy design同期を検証する
- 全`chat-*` wrapperと必須core Skillを検出する
- missing Skill、front matter name不一致、symlink、Skill外shared参照を拒否する
- 単一`chatgpt-worker-skills.zip`を作成する
- ZIP rootが検出Skill集合と一致することを確認する
- `scripts/run_validation.py` でローカルとCIの共通検証を実行し、結果JSON/XML、ソース識別情報、標準出力・標準エラーを保存する
- 成功・失敗のどちらでも診断artifactを `always()` で保存する（14日保持）
- 配布用ZIPは診断用と分け、検証成功時だけworkflow artifactへ保存する
- GitHub Releaseは更新しない

### Rolling normal Release

- 対象変更が`main`へpushされた場合に実行する
- push後の`main` HEADでread-only validation／build jobを実行する
- build成功後だけ別publish jobへ`contents: write`を付与する
- build jobの検証済みartifactをpublish jobへ渡す
- rolling tag `chatgpt-worker-skills-latest`を対象HEADへ更新する
- 固定通常Release `ChatGPT Worker Skills`へZIPを添付または置換する

### PR merge Pre-release

- `pull_request.closed`かつ`merged == true`の場合だけ実行し、未merge closeでは実行しない
- `merge_commit_sha`でread-only validation／build jobを再実行する
- build成功後だけ別publish jobへ`contents: write`を付与する
- build jobの検証済みartifactをpublish jobへ渡す
- tag `chatgpt-worker-skills-pr-<PR番号>`をmerge commitへ作成する
- `ChatGPT Worker Skills PR #<PR番号>`をPre-releaseとして作成する
- Pre-releaseへ`chatgpt-worker-skills.zip`を添付する
- job再実行時は同じPR tag／Pre-releaseとAssetを更新する
- 自動Pre-releaseの`release.published`イベントはtag prefixで除外し、二重build／uploadしない

### 手動Release／Pre-release

- 利用者がGitHub UIまたはAPIで公開した`release.published`イベントで実行する
- Release tagが指すcommitでread-only validation／build jobを実行する
- build成功後だけ別upload jobへ`contents: write`を付与する
- build jobの検証済みZIPを、公開された同じReleaseへ添付する
- 同名Assetがある場合は置換する
- 自動PR merge Pre-release用tag prefix `chatgpt-worker-skills-pr-`は対象外とする
- Workflowの`GITHUB_TOKEN`で作成または更新したReleaseイベントは再帰的なWorkflow runを生成しない

`workflow_dispatch`はread-only validation／buildだけを行い、Releaseを更新しない。

Release時の共通file複製とrepository相対link書換は行わない。

## 標準作業手順

配置未決定の新規文書は、作成前に`design-doc-maintainer`の配置指針を参照する。新規projectの初期文書と、既存projectで`task-consistency-manager`が新設する文書も対象とし、確定済みpathの通常更新には適用しない。この確認は配置のみを扱い、手順6の設計影響判定を置き換えない。

1. workflow開始時にCodexSkillの鮮度を確認する。
2. 再開時は`restart-handover-manager`で状態を復元する。
3. `work-context-manager`でauthority、scope、target identity、development policy、validation target、write boundaryを解決する。
4. `development-orchestrator`がtaskを選択する。
5. `task-consistency-manager`でtrackingを同期する。
6. 未確定の候補があれば`feedback-autonomy-boundary-manager`で、振る舞いの差がある未確定仕様は本人確認、同じ振る舞いなら親が判断する。調査・実装の委譲にも判断境界を渡す。設計への判断記録または設計影響があれば`design-doc-maintainer`を実行する。
7. 対象repositoryがTDDを要求する場合は`tdd-executor`を実行する。
8. `implementation-executor`から`implementation-worker`を呼び出して実装する。
9. focused validationと必要なfull validationを実行する。
10. `report-output-manager`から`report-writer`を呼び出してimplementation／verification reportを保存する。reportとtrackingは自己を含む将来のcommit SHAを要求せず、pre-commit stateは`commit_pending`としてtechnical HEADとadministrative parentを区別する。
11. `progress-sync-manager` で報告と追跡を同期する。非final変更の各コミット直前に、`git-commit-manager` の「Pre-commit checks」に従う。
12. `review-enforcer`から`review-worker`を呼び出して通常review cycleを完了する。review前commitは必須であり、closure依頼前にrequired-action completeness matrixを完了する。
13. 通常レビューで差し戻されたら、親は `sub-agent-task-manager` の「Minimum evidence contents」に従って報告を実際の証拠と照合する。矛盾した報告を完了・採番の根拠にせず、採番・実装再開・追跡更新の前に `task-consistency-manager` の「Required actions」で設計と固定タスク一覧に照らして指摘を分類する。修正が必要と判定された場合に限り、実装、routeに応じたvalidation、report、tracking、commit、normal fix verificationを繰り返す。local routeではCI完了を待たず、CI-triggering push前に該当local validationをGreenにする。
14. normal cycle収束後、end-of-Issue Skill-gap decisionを行う。
15. current scopeで必要な`skill-authoring-wrapper`処理を実行し、feedback classification、feedback ledger、normal handoffを保存する。
16. steps 14から15でrepositoryが変わった場合、validation、report、tracking、commit、verification routeに従うpush、normal fix verificationを再実施する。
17. 全pre-freeze変更を含むnormal cycleが収束したことを確認し、`review-enforcer`が`report-output-manager` reservation-only phaseを一度だけ実行してindependent-final-review report pathとstable reservation identityをmetadata予約する。report fileは作らない。
18. current HEADをreviewed implementation HEADとしてfreezeする。
19. `sub-agent-task-manager`へpre-reserved path／reservation identityを渡し、再予約せず、別fresh reviewerによる独立最終reviewを`deferred_attestation`で実施する。reviewerはrepository report fileを編集せずstructured evidenceをparentへ返す。
20. 独立レビューが変更を求めたらterminal stateを無効化し、親は手順13と同じ証拠照合と設計・固定タスク一覧による分類を行う。その判定に従ってnormal cycleと同一independent reviewerのbounded finding／CI-delta closureへ戻る。同じreservation identityを保持し、passing verdict前にreportをpersistしない。
21. passing reportを保存する場合だけ、`report-output-manager` attestation-persistence phaseで`report-writer`を呼び、予約済みreport pathへ初めてmaterializeする。予約pathだけを変更する1回のreport-attestation commitを作成する。その直前にも `git-commit-manager` の「Pre-commit checks」を適用し、作成後にallowlist diffを検証する。
22. report-attestation commitをfinal pushする。
23. authorized PRを作成または更新する。
24. publication後にexact-head `pull_request` required CIをmerge gateとして一度待つ。`remote_ci_only`ではroute内のmatching current-HEAD CIも正式verification evidenceとして扱う。
25. PR body／PR commentへreviewed implementation HEAD、report-attestation HEAD、reservation identity、validation evidenceを記録する。
26. attestation後にrepository-writing Skillを呼ばず、repository commitを追加しない。final handoffはinlineまたはbranch外でtransportする。
27. mergeは利用者が行う。

## Skill一覧

### 入口と統括

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `development-orchestrator` | task選定から設計、実装、検証、レビュー、Git提出、pre-freeze gate、final attestation boundaryまでを統括する | 親が実行 |
| `codex-delegation-executor` | 実作業の委譲先、executor、decomposition policy／dispositionを決め、sub-agent evidenceを統合する | 親が実行 |
| `sub-agent-task-manager` | sub-agentのscope、model、reasoning、fork、role plan、runtime observability、report persistence契約とAstraの操作単位承認を管理する | 親が実行 |
| `execution-cost-stabilizer` | retry、parallelism、実行コストを安定化する | 親が実行 |
| `feedback-autonomy-boundary-manager` | 自律継続と利用者確認の境界を決める | 親が実行 |
| `skill-authoring-wrapper` | core Skill／runtime wrapperをrepository標準へ揃える | 親が実行 |

### 親非依存core Skill

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `work-context-manager` | authority、scope、target identity、policy、validation、CI、`verification_capability`、write boundaryを解決する | runtime非依存Skillとして実行 |
| `implementation-worker` | initial implementationとreview follow-upを実施する | runtime非依存Skillとして実行 |
| `review-worker` | initial review、fix verification、independent final reviewとattestation条件を返す | runtime非依存Skillとして実行 |
| `report-writer` | evidence-faithfulなreport、簡易PR comment、persistence metadataを生成する | runtime非依存Skillとして実行 |

### 計画と追跡

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `task-breakdown-planner` | issueをtaskとphaseへ分解する | 親が実行 |
| `task-consistency-manager` | task、phase、実scopeを同期する。配置未決定の新規文書は事前確認後に作成する | 親が実行 |
| `progress-sync-manager` | report、tracking、実結果を同期する | 親が実行 |
| `restart-handover-manager` | recorded stateから再開位置を復元する | 親が実行 |
| `handover-memo-writer` | 別chat向けhandover memoを作成する | 親が実行 |

### 設計と実装

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `design-doc-maintainer` | 設計影響と更新対象を判断し、配置未決定の新規文書には配置指針を示す | 親が実行 |
| `design-executor` | 決定済み設計変更を編集する | IbisDuckまたは管理専任指定時は子が実行。それ以外は `codex-delegation-executor` が選定した担当が実行 |
| `tdd-executor` | 対象repositoryが要求するtest-first証拠をcore Skill経由で定義する | 親が実行 |
| `implementation-executor` | executorを管理し、`implementation-worker`を呼び出すCodex wrapper | IbisDuckまたは管理専任指定時は子が実行。それ以外は `codex-delegation-executor` が選定した担当が実行 |

### レビューと品質

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `review-enforcer` | reviewer identity、通常review cycle、pre-freeze reservation、独立最終review、report-attestation gateを管理するCodex wrapper | 親が実行、reviewはsub-agent |
| `markdown-word-checker` | Markdown lintと表記ルールを検証し、未導入リポジトリへ安全なrepo-local bootstrapを提供する | 親が実行 |
| `feedback-coding-standards-enforcer` | coding standardを検証する | 親が実行 |
| `feedback-issue-intake-fallback-manager` | Issue取得失敗時に要件を確保する | 親が実行 |

### Gitとreport

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `git-workflow-manager` | branch、commit、push、PRを統括する | 親が実行 |
| `git-branch-starter` | 作業branchを準備する | 親が実行 |
| `git-commit-manager` | scoped commitを作成する | 親が実行 |
| `git-pr-submitter` | PRを作成または更新する | 親が実行 |
| `git-review-followup-manager` | review findingをimplementation flowへ戻す | 親が実行 |
| `report-output-manager` | normal persistence、independent reservation-only、passing attestation persistenceをphase別に管理するCodex wrapper | 親が実行 |

### ChatGPT runtime wrapper

| Skill | 役割 | 実行方式 |
| --- | --- | --- |
| `chat-implementation-worker` | ChatGPT上の初回実装とreview follow-upを統括する | 利用者が親としてChatGPT chatで実行 |
| `chat-review-worker` | ChatGPT上のinitial、fix verification、independent final review、report-attestationを統括する | 利用者が親としてChatGPT chatで実行 |
| `chat-report-writer` | ChatGPT上のsource discovery、report永続化、PR commentを統括する | 利用者が親としてChatGPT chatで実行 |
| `chat-handoff-manager` | 独立chat間のlossless typed／raw handoff packetを生成する | ChatGPT wrapperから呼び出す |

## 共通規則

- 対象repositoryのProject Instructionを優先する。
- 解決可能なrepository stateを利用者へ再質問しない。
- CodexSkill repository自身にはTDDを適用しない。
- implementationは自分の変更へreview verdictを出さない。
- reviewerはfindingを実装しない。
- finding identityとsource severityを維持し、severity変更はsource／new severity、理由、承認主体を明示する。
- reviewは詳細reportへ記録する。ただしindependent-final `deferred_attestation`ではpassing verdict前にrepository reportを作成せず、structured evidenceをparentが保持し、passing後に同一reservation identityのpathへattestationとしてpersistする。
- sub-agentのexact final model／reasoningがparent-visibleでないruntimeでは、successful spawnだけを根拠に`applied`を断定しない。`requested`、role plan、planned runtime profile、profile observabilityとexplicit unverified stateを保持する。
- Astra承認はtask managerが操作単位で確認し、reviewerの同一性やreport予約を変更せずに適用する。承認待ちの継続を実行済みと記録しない。
- independent-final report reservationは`review-enforcer`がfreeze前に一度だけ所有し、`sub-agent-task-manager`はそのreservation identityを検証・継承して再予約しない。
- CIは対象current HEAD SHAに紐づくrunだけを使用する。
- 別SHAのrunを代用しない。
- report、tracking、handoffは自己を含む将来のcommit SHAを要求しない。`commit_pending`、technical HEAD、administrative parentを区別する。
- reportとhandoffを混同しない。
- handoffはtyped projectionとversioned raw source payloadでcore Skill outputを欠落なくtransportする。
- unknown、blocked、held、unexplored、失敗結果を消さない。
- core Skillとwrapperは自directory外のshared fileへ依存しない。
- dependency Skillが存在しない場合、wrapperは処理を複製せずmissing dependencyとして停止する。
- end-of-Issue Skill decision、feedback ledger、normal handoff、report、trackingをindependent final review前に確定する。
- pre-freeze処理でrepositoryが変わった場合はnormal reviewへ戻る。
- independent final review後は条件を満たす1回のreport-attestation commit以外のGit commitを作らない。
- attestation後はrepository-writing Skillを呼ばない。
- worker、sub-agent、親agentはmergeしない。

## 保守規則

- Skill追加または責務変更時は本設計書を更新する。
- `design/skill-hierarchy-design.md`と`skills/design/skill-hierarchy-design.md`を同一内容に保つ。
- ChatGPT Skill package変更時はRelease workflowと`design/chat-worker-skill-design.md`も更新する。
- ChatGPT Project Instruction例を変更する場合は`design/chatgpt-project-instruction-example.md`を更新する。
- review lifecycle変更時は`review-worker`、`review-enforcer`、`chat-review-worker`、`report-writer`、`report-output-manager`、本設計書、専用設計書を同時更新する。
- handoff schema変更時は`chat-handoff-manager`、ChatGPT wrapper、両設計書、Issue／trackingを同期する。
- core Skill dependency変更時はCodex wrapper、ChatGPT wrapper、Release builder、repository validator、両設計書を同時更新する。
- `scripts/verify_skill_repository.py`でactive Markdown link、Skill依存、front matter、symlink、削除済みshared runtime path、hierarchy design同期を検証する。
- workflow trigger変更時はforbidden pathだけの変更でもvalidatorが起動するcoverageを両設計書とPR説明へ同期する。
- 既存設計書の変更時は、構成変更と無関係な節を削除せず、矛盾する箇所だけを置換する。
