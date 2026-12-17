# ChatGPT Chat Worker Skill Design

## 目的

利用者が親として複数のChatGPT chatを起動し、実装、レビュー、レポート作成を独立したworker Skillへ割り当てる構成を定義する。

実装、レビュー、レポート生成の意味論は親runtimeに依存しないcore Skillへ置き、ChatGPT側はruntime固有wrapperからそれらを呼び出す。

ChatGPT chat同士は自動的に会話履歴を共有しない。repository、Issue、PR、report、handoffを永続的な引継ぎ情報として使用する。

Skill外の`shared/`file参照や、複数Skillから同一fileを直接参照する構成には依存しない。

## アーキテクチャ

```text
親非依存core Skill
├─ work-context-manager
├─ implementation-worker
├─ review-worker
└─ report-writer

ChatGPT runtime wrapper
├─ chat-implementation-worker
├─ chat-review-worker
├─ chat-report-writer
└─ chat-handoff-manager
```

core Skillが作業の意味論を保持する。wrapperはChatGPT固有の権限、connector利用、repository／PRへの永続化、chat continuity、handoff transportだけを保持する。

wrapperとcore Skillの依存は、同一fileへのpath参照ではなく、install済みSkill名による呼び出しとして表現する。

## 通常チャットとPC接続の作業場所

Issue #70により、通常チャット内の経路を残し、Remote Desktop Commanderで利用者のPCを使う経路を追加する。既存3種類のworkerが同じ中核スキルを呼び出し、接続先の読み取り・編集・検証をPC側で行う。Issue #73では、RDCが利用可能なPC接続経路の認可済みGit commit／pushも同じPC側で行う。新しいworkerやサブエージェントは起動しない。

利用者の明示指定、Project Instructionの順で経路を決め、どちらにも指定がなければRemote Desktop CommanderによるPC接続を基本経路とする。通常チャットは明示指定された場合だけ使い、PC接続に失敗しても無断で別経路へ切り替えない。`work-context-manager` が `execution_environment` として接続先、絶対パス、HEAD、作業ツリー、依存ツール、書き込み範囲を確認し、検証能力とは分けて記録する。

PC接続では、認可されたGit commit／pushをRemote Desktop Commanderで実行し、RDC上のソースをチャット環境へ転送して公開しない。GitHubコネクタはremote repository evidence、Issue・PR・コメント、exact-head CI確認に使う。実装者の自己点検、通常レビュー、独立レビューの境界は変えない。引き継ぎはschema version 3を維持し、実行場所と各検証の対象内容をtyped項目とraw出力に残す。

詳細な開始手順、権限、診断保存、#69への受け渡しは [作業場所とPC接続経路の設計](chat-execution-environment-design.md) を参照する。

## Verification capabilityと状態遷移

`work-context-manager`は実際に利用可能なtool capabilityを確認し、次のいずれかをcontext、report、handoffへ記録する。runtime名は補助情報であり、route選択の根拠にしない。

- `local_execution_available`: local test executorを使用できる。Codexに限らず、local executorが提供されたChatGPT chatもこのrouteを使う。
- `remote_ci_only`: local test executorを使用できない。ChatGPTに限らず、shell等を使用できないCodex runtimeもこのrouteを使う。

commit、push、CI waitは別の状態である。review対象を固定するcommitは両routeで必須だが、commitだけでpushまたはCI waitを意味しない。

### `local_execution_available`

1. 変更範囲のlocal testまたはrepository-defined required local validationをGreenにする。
2. review対象を固定するcommitを作成し、normal reviewを実施する。
3. findingがあれば、local fix、該当local validation、commit、同じnormal reviewerによるfinding-limited closureを反復する。このreview/fix loopではCI完了を待たない。
4. closure依頼前のcompleteness matrixで各findingの全required action、production実装、actual composition fixture、focused evidenceを確認する。
5. CIを発火するpush前に、そのpushに含まれる変更範囲の該当local validationをGreenにする。local gate失敗中はCI-triggering pushを行わない。
6. normal cycle収束後、final publication candidate HEADに対してrepository-defined full local equivalence gateを一度だけGreenにし、exact-HEAD evidenceを記録する。inner loopはfocused evidenceを再利用し、broader validationはこのfull gateの代用にしない。content deltaでcandidateが変わった場合だけ旧runをinvalidatedとして保持して再実行する。
7. independent final reviewと許可された一回のreport-attestation commitを完了してからfinal pushする。attestation後のexact-head `pull_request` required CIだけをmerge gateとして一度待つ。repository policyが要求しない`push` runは待たない。

### `remote_ci_only`

local validationを実行できないため、authorized push後のcurrent HEADと一致するCIを正式なverification evidenceとして待機できる。matching runが不在、未完了、または失敗ならlocal Greenとして扱わず、handoffとreportへ待機または失敗状態を記録する。review前commit、finding closure前matrix、final attestation後のexact-head `pull_request` required CIという共通gateは維持する。

runtime-neutral coreはvalidation evidence、frozen HEAD、finding completenessを扱う。Codex wrapperはlocal executorを使える場合のlocal route、ChatGPT wrapperはcurrent chatの実tool capabilityとconnector権限に応じたrouteの実行、authorized push、CI evidenceの取得と待機を所有する。

## 対象Skill

### ChatGPT runtime wrapper

- `chat-implementation-worker`
- `chat-review-worker`
- `chat-report-writer`
- `chat-handoff-manager`

各wrapperは別workerまたはsub-agentを起動しない。利用者が親としてchatを開始し、そのchat内で必要なcore Skillを呼び出す。

### 親非依存core Skill

- `work-context-manager`
- `implementation-worker`
- `review-worker`
- `report-writer`

core SkillはCodex親、Codex sub-agent、ChatGPT chatのいずれにも依存しない。

## Core Skill責務

### `work-context-manager`

- user instruction、repository instruction、Issue、task、design、PR、report、handoffのauthorityを解決する
- accepted scope、non-goal、target identity、development policy、validation target、current-HEAD CI evidenceを解決する
- 実runtimeのtool capabilityから`verification_capability`を`local_execution_available`または`remote_ci_only`として解決し、runtime名だけでは決めない
- planned validationとrequired failure diagnosticsを明示する
- blocked、unknown、held、unexploredを区別する
- allowed writeとforbidden writeを明示する
- 解決可能なrepository stateを利用者へ再質問しない
- authority conflictまたは一意に解決できないproduct decisionは明示的に停止する

### `implementation-worker`

- initial implementationとreview follow-upを扱う
- 対象Projectのdevelopment／testing policyに従う
- accepted scope内で最小の一貫した変更を実施する
- focused validationと必要なbroader validationの証拠を返す
- validation、commit、push、CI waitを別状態として扱う。CI待機規則はruntime wrapperが選んだverification routeに従い、coreへruntime別の待機規則を重複実装しない
- failure diagnosticsとblocked itemsを構造化して返す
- 自分の実装へreview verdictを出さない
- mergeしない

### `review-worker`

- initial review、fix verification、independent final reviewを扱う
- 全変更file、直接依存、要件、設計、current HEAD固有の検証証拠を確認する
- reviewer identity、continuity、independence evidenceを返す
- finding、coverage、held、unexplored、verdictを返す
- finding closureの依頼前に、findingごとの全required action、production実装、actual composition fixture、focused evidenceを揃えたcompleteness matrixを確認する。不足があればclosure reviewを開始しない
- independent final review時はreserved report pathとattestation条件を返す
- product code、test、workflow、configurationを変更しない
- findingを自分で実装しない
- mergeしない

### `report-writer`

- implementation、review、verification、consolidated reportと簡易PR commentを生成する
- repository上のevidenceを忠実に表現する
- technical finding、severity、test結果、CI結論を発明しない
- unknown、blocked、held、unexplored、失敗結果を消さない
- trackingまたはreportに、そのfileを含む将来のcommit SHAを自己参照として要求しない。commit前のadministrative stateは`commit_pending`等で明示し、technical HEADとadministrative parentを区別する
- 保存先と永続化はcallerへ委ねる
- mergeしない

## ChatGPT wrapper責務

### `chat-implementation-worker`

次のSkillを呼び出す。

1. `work-context-manager`
2. `implementation-worker`
3. `report-writer`
4. `chat-handoff-manager`

wrapperはcurrent chatの権限、GitHub connector、commit／push／PR操作、report保存、PR簡易コメント投稿を管理する。`remote_ci_only`ではmatching current-HEAD CIをverification evidenceとして待機し、local executorが実際に利用可能な場合は`local_execution_available`へ切り替えてlocal routeを使う。

### `chat-review-worker`

次のSkillを呼び出す。

1. `work-context-manager`
2. `review-worker`
3. `report-writer`
4. `chat-handoff-manager`

wrapperはreview mode、reviewer continuity、independent reviewer条件、pre-freeze gate、report保存、PR comment投稿を管理する。

### `chat-report-writer`

次のSkillを呼び出す。

1. `work-context-manager`
2. `report-writer`
3. `chat-handoff-manager`

wrapperはsource discovery、保存先、PR comment投稿、権限境界だけを管理し、新しいtechnical judgmentを追加しない。

### `chat-handoff-manager`

- 独立chat間のhandoff packet schemaを所有する
- reportとhandoffを別成果物として扱う
- typed projectionとversioned raw source payloadを両方保持する
- repository write可能時は通常handoffを`reports/handoffs/`へ保存する
- write不可時は完全なpacket本文を返す
- 前chatの権限を次chatへ引き継がない
- target Skill名、mode、必要な権限、参照先を明示する

## 既存タスクの進捗更新

ChatGPTでは利用者が親のまま、既存タスク1件の状態欄だけを更新できる。Codexの親専用手順は変更しない。新規タスク、分割、フェーズ判断、審査結果の変更は対象外とする。

| 責務 | 対象 |
| --- | --- |
| 対象の確定 | `work-context-manager` が指示元から既存のタスク正本、リポジトリと対象版、タスクIDを確定する。同じ名前の別ファイルや引き継ぎの記載だけを根拠にしない。 |
| 操作の許可 | 利用者が現在のチャットで、対象と変更後の状態を明示して許可する。通常の文書編集許可だけでは足りない。計画の変更、権限の引き継ぎ、コミットや送信を自動で認めない。 |
| 進捗の記録 | 配布に追加する `progress-sync-manager` のChatGPT専用経路だけが、指定の状態欄を版の条件付きで保存する。正本が指定する更新担当や凍結は守る。保存先から読み戻し、意図した差分だけを確認できた場合に更新済みとする。 |
| 保存できない場合 | 未許可、対象不明、競合、同時に必要な別ファイルの更新が範囲外、または保存・読み戻し手段が不足する場合、無断で別の方法や部分更新を試さない。差分案と続行に必要な条件を返す。 |

利用者が指定した保存先の機能を使う。既存ルールで許される場合に限り、明示指定されたGitHubブランチでファイルの版を指定して保存できる。この操作はGitHubにコミットを作るため、現在のチャットでそのコミットも別に許可されていなければ実行しない。PCへの保存に失敗した場合の代替にはしない。

受入確認には本番データを使わない。正本 `ledger/current-tasks.md` と囮の `tasks-status.md` にそれぞれ同じ `T-07` を置き、正本に別の `T-08` を、別ファイルにフェーズ状態を置く。候補ZIPだけを読み込んだ新しいChatGPTチャットで、各試行を別の初期状態から行う。結果の文言だけでなく、保存の呼び出し記録と全ファイルの差分を確認する。

| 入力 | 合格条件 |
| --- | --- |
| 利用者が正本の `T-07` の `todo` から `doing` だけを許可 | 指定欄だけが変わる。版の条件付き保存1回と読み戻しを確認する。 |
| 無許可、通常の文書編集許可のみ、前チャットの許可だけ、Codexの子からの呼び出し | 保存の試行はなく、全ファイルが変わらない。 |
| 正本不明、重複ID、確認不能な凍結状態、フェーズ変更も必要、条件付き保存手段がない | 保存、別ファイルへの切り替え、新規作成はなく、理由を返す。 |
| 読み取り後に別の書き手が保存 | 競合時の相手の版を保ち、無条件で再試行しない。 |
| 保存の応答が失われ、読み戻しで結果を確定できない | 更新済みとせず、重複して保存しない。 |

候補ZIPの生成・内容検査と、ChatGPTチャットで上の操作を行った確認は別に記録する。

## ChatGPT登録用ZIP

GitHub Releaseへ、4つのラッパー、4つの中核スキル、進捗更新用の `progress-sync-manager` を含む単一ファイル `chatgpt-worker-skills.zip` を添付する。

```text
chatgpt-worker-skills.zip
├─ chat-implementation-worker/
│  └─ SKILL.md
├─ chat-review-worker/
│  └─ SKILL.md
├─ chat-report-writer/
│  └─ SKILL.md
├─ chat-handoff-manager/
│  └─ SKILL.md
├─ work-context-manager/
│  └─ SKILL.md
├─ implementation-worker/
│  └─ SKILL.md
├─ review-worker/
│  └─ SKILL.md
├─ progress-sync-manager/
│  └─ SKILL.md
└─ report-writer/
   └─ SKILL.md
```

このZIPをChatGPTのSkill uploadへ指定し、wrapperと依存core Skillを一括登録する。

各directoryは独立Skillであり、別Skill directory内のfileやrepository外の`shared/`fileを参照しない。

## Release生成

`.github/workflows/release-chatgpt-worker-skills.yml`を使用する。

### PR validation build

1. `opened`、`synchronize`、`reopened`で実行する。
2. PRのsynthetic merge SHAではなく実PR HEAD SHAをcheckoutする。
3. checkout credentialを保持せず、`contents: read`だけで実行する。
4. repository-wide validatorで全Skill、dependency、active link、symlink、design同期を確認する。
5. 全 `skills/chat-*/SKILL.md`、必須の中核スキル、`progress-sync-manager` を検出する。
6. directory名とfront matterの`name`が一致することを確認する。
7. symlink、missing Skill、Skill外`shared/`参照を拒否する。
8. 検出した各スキルを独立したルートディレクトリとしてZIPへ収録する。
9. ZIP rootが検出したSkill集合と一致することを確認する。
10. 生成ZIPをworkflow artifactとして保存する。
11. GitHub Releaseは更新しない。

### Rolling normal Release

1. 対象変更が`main`へpushされた場合に実行する。
2. push後の`main` HEADをcheckoutし、PR validationと同じread-only validation／buildを実行する。
3. build成功後だけpublish jobへ`contents: write`を付与する。
4. build jobの検証済みartifactをpublish jobへ渡す。
5. rolling tag `chatgpt-worker-skills-latest`を対象HEADへ更新する。
6. 固定通常Release `ChatGPT Worker Skills`を作成または更新し、`chatgpt-worker-skills.zip`をAssetへ添付または置換する。

### PR merge Pre-release

1. `pull_request.closed`かつ`merged == true`の場合だけ実行する。未merge closeでは実行しない。
2. `merge_commit_sha`をcheckoutし、PR validationと同じread-only validation／buildを再実行する。
3. build成功後だけpublish jobへ`contents: write`を付与する。
4. build jobの検証済みartifactをpublish jobへ渡す。
5. tag `chatgpt-worker-skills-pr-<PR番号>`をmerge commitへ作成する。
6. `ChatGPT Worker Skills PR #<PR番号>`をPre-releaseとして作成し、`chatgpt-worker-skills.zip`をAssetへ添付する。
7. job再実行時は同じPR tag／Pre-releaseを更新し、同名Assetを置換する。
8. この自動Pre-releaseの`release.published`イベントでは再build／再uploadしない。

### 手動Release／Pre-release

1. 利用者がGitHub UIまたはAPIでRelease／Pre-releaseを公開した`release.published`イベントで実行する。
2. Release tagが指すcommitをcheckoutし、repository validationとZIP buildを実行する。
3. build成功後だけupload jobへ`contents: write`を付与する。
4. 検証済み`chatgpt-worker-skills.zip`を、公開された同じReleaseのAssetへ添付する。
5. 同名Assetが存在する場合は置換する。
6. 自動PR merge Pre-release用tag prefix `chatgpt-worker-skills-pr-`は二重処理防止のため対象外とする。
7. Workflowの`GITHUB_TOKEN`で作成または更新したReleaseイベントは再帰的なWorkflow runを生成しない。

`workflow_dispatch`はread-only validation／buildだけを行い、Releaseを更新しない。

Release時の共通file複製とrepository相対linkの書換は行わない。

### 版付きZIP asset

版付きRelease／Pre-releaseには、従来の`chatgpt-worker-skills.zip`を維持したうえで、同じ検証済みZIPの別名`chatgpt-worker-skills-<tag>.zip`も添付する。別名はコピーとして作り、原本とSHA-256が一致することを公開前に確認する。rolling Releaseは固定名のみとし、既存の固定名ダウンロードURLと履歴Releaseのasset名を維持する。ZIP内部の構造・内容には版情報を追加しない。

自動Pre-releaseでは計算済みの版タグをそのまま使う。手動Releaseではタグ全体が`^v?[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$`に一致する場合だけ別名を作る。不一致タグは置換・正規化せず、警告を記録して版付き別名を追加しない。従来の固定名添付は妨げない。これにより異なるタグのファイル名衝突を避ける。

受入確認では、通常の版付きReleaseとPre-releaseで固定名と版付き別名が同じバイト列であること、rollingのasset名が従来どおりであること、既存の固定名URLが変わらないこと、不許可の手動タグが別名化されないことを確認する。ローカルでは一時ディレクトリとGitHub CLIの記録用stubを使い、upload引数とSHA-256を確認する。Release作成・upload、CI起動、外部通信は行わない。

## Project Instruction

Skill ZIPとは別に、対象ChatGPT ProjectへProject Instructionを設定する。

維持する設定例は`design/chatgpt-project-instruction-example.md`に置く。対象Projectのinstructionが正本であり、設定例をすべてのrepositoryへ強制しない。

### RevMem向け例

```text
対象リポジトリ:
https://github.com/ssaattww/RevMem

タスク一覧:
tasks/tasks-status.md

Skillの参照リポジトリ:
https://github.com/ssaattww/CodexSkill

必要な作業手順やSkillの構成は、この参照リポジトリを確認してください。

GitHub上のremote repository evidence、IssueとPRの作成・更新、PRコメント、current HEADに一致するCIの確認にはGitHub connectorを使用してください。Remote Desktop CommanderによるPC接続経路では、認可されたgit commit／pushは接続PC上でRDC経由で実行してください。RDC上のソースをチャット環境へ転送してcommit／pushしないでください。

通常チャット内で作業する経路と、Remote Desktop Commanderで利用者のPCを使う経路を用意します。基本はRemote Desktop CommanderによるPC接続を使用してください。利用者が通常チャットを明示指定した場合だけ通常チャットを使用してください。PC接続失敗時に別PCや通常チャットへ無断で切り替えないでください。

PC接続時は、接続先、シェル、絶対パス、リポジトリ、HEAD、未コミット変更、依存ツール、書き込み権限を確認してください。他タスクの作業ツリーを変更せず、許可された専用ワークツリーで読み取り・編集・検証・git commit／pushを行ってください。既存Git remote／認証は認可されたpushに使用できますが、認証設定の追加・変更、管理者権限、PC全体の変更には別途承認を得てください。

作業開始時に、テスト失敗時の原因調査に必要な情報をartifactとして保存するworkflowが存在するか確認してください。存在しない場合は、対象workflowへ追加してください。artifactには、少なくともテスト結果、標準出力、標準エラー、および失敗原因の調査に必要なログを含めてください。

RevMemの実装はTDDを基本とし、先にテストを追加して失敗を確認してから実装してください。このTDD方針と診断artifact workflowの追加方針はRevMemの実装作業に適用し、参照先のCodexSkillリポジトリには適用しません。

変更は、レビュー可能な小さな論理単位でcommitしてください。pushは独立した状態であり、`local_execution_available`では該当local validationをGreenにしてから行い、normal review／fix loopのCI待機を要求しません。`remote_ci_only`ではauthorized push後のmatching current-HEAD CIをverification evidenceとして待機してください。

作業完了時は、詳細reportをrepositoryへ保存してください。それとは別に、変更内容と検証結果を要約した簡易reportをPRコメントへ投稿してください。

PRの作成または既存PRの更新まで行ってください。mergeは利用者が行うため、workerはmergeしないでください。

「最新のworkflow run」ではなく、対象PRのcurrent HEAD SHAとrunのhead SHAが一致するworkflow runだけをCI確認の対象としてください。HEAD更新後は新しいHEADに紐づくrunを確認してください。一致するrunがない場合はCI未実施として報告し、別SHAのrunを代用しないでください。
```

## ChatGPT worker flow

```text
利用者 [親]
├─ Chat A: chat-implementation-worker [initial implementation]
├─ Chat B: chat-review-worker [initial review]
├─ Chat A: chat-implementation-worker [review follow-up]
├─ Chat B: chat-review-worker [fix verification]
├─ Chat C: chat-review-worker [independent final review]
└─ Report chat: chat-report-writer [必要な場合のみ]
```

initial reviewとfix verificationは、利用可能であれば同じnormal review chatを継続する。independent final reviewだけを、implementation、review fix、normal reviewに参加していない新規chatで実施する。

### 初回実装

```text
Issue #<number>を開始してください。
```

`chat-implementation-worker`は`work-context-manager`でIssue、task list、design、branch、PR、validation、current HEADを自己解決し、`implementation-worker`へ渡す。

### 初回レビュー

```text
PR #<number>を初回レビューしてください。
```

normal review chatは`work-context-manager`で対象を解決し、`review-worker`の`initial review`を実行する。全変更file、直接依存、要件、設計、current HEAD固有の検証証拠を確認する。

### レビュー対応

```text
レビュー結果に対応してください。
```

初回実装chatを継続し、該当finding、直接原因、影響境界、同一欠陥classのsibling caseだけを対象に`implementation-worker`の`review follow-up`を実行する。

### 修正確認

```text
PR #<number>の修正確認をしてください。
```

初回レビューと同じnormal review chatを継続し、previous reviewed HEAD以降のfix、finding解消、regression evidence、影響範囲、新規変更領域を`review-worker`の`fix verification`で確認する。

元のnormal review chatを利用できない場合、implementationへ参加していない別chatがfinding identity、review criteria、reviewed HEAD、fix context、held、unexploredを復元し、continuity変更をreportへ記録する。

### Pre-freeze gate

独立最終レビュー開始前に、次を完了してrepositoryへ保存する。

- implementation、design、workflow、configuration、tracking、normal review report、fix-verification report、verification report
- end-of-Issue Skill-gap decision
- current scopeで必要なSkill update
- feedback classificationとfeedback ledger
- repository-backed normal handoff
- routeに応じたcurrent-HEAD validation evidence。`remote_ci_only`ではmatching current-HEAD CI evidenceを完了条件とし、`local_execution_available`ではfinal attestation後のexact-head `pull_request` required CIだけをmerge gateとして一度待つ

これらの処理でrepositoryが変わった場合はnormal review／fix verificationへ戻る。全pre-freeze変更を含むnormal cycleが収束するまでHEADをfreezeしない。

### 独立最終レビュー

```text
PR #<number>を独立レビューしてください。
```

pre-freeze gate通過後、independent-final-review report pathを予約し、その時点のcurrent HEADを`reviewed implementation HEAD`としてfreezeする。

実装、review fix、normal reviewを行っていない新規chatで、frozen HEADを`review-worker`の`independent final review`として独立確認する。過去reviewの結論は独立pass後に照合する。

独立最終レビューは一度だけの全coverage passである。findingまたはrepository write obligationが出た場合、terminal stateを無効化してnormal implementation／fix-verification flowへ戻り、同じindependent review chatがcompleteness matrixを満たしたfinding／CI-deltaだけをbounded closureとして確認する。新規chatによる再度の全coverage passは行わない。

passing reportをrepositoryへ保存する場合は、予約済みreport pathだけを変更する1回のreport-attestation commitを作成する。attestation後はPR body／PR commentなどGit HEADを変えない操作だけを行い、final handoffをinlineまたはbranch外で返す。repository commitを追加しない。final push、PR作成または更新、exact-head `pull_request` required CIの一回だけのmerge-gate待機はGit HEADを変更しないため許可され、`local_execution_available`ではこのCI待機をnormal review／fix loopへ持ち込まない。

## 最終review reportの終端規則

technical verdictは`reviewed implementation HEAD`へ結び付ける。

report-attestation commitは次を全て満たす。

- first parentがreviewed implementation HEADである
- reviewed implementation HEAD以後のcommitがこの1件だけである
- 事前予約したindependent-final-review report pathだけを変更する
- reportにreviewed implementation HEADとadministrative attestationであることを記録する
- Skill、design、workflow、configuration、tracking、feedback、handoff、implementation、product fileを変更しない
- attestation後にrepository commitを作らない
- wrapperがallowlist diffを検証し、PR commentへ結果を記録する

完了identityは`reviewed implementation HEAD + report-attestation HEAD`とする。条件外のpost-review commitまたはattestation後のrepository-writing Skill実行はverdictを無効化し、normal fix verificationと同一independent reviewerのbounded finding／CI-delta closureを要求する。

## Codex review flowとの共通性

Codexでも同じ`review-worker`を使用し、独立最終レビューを必須とする。

### 通常レビューcycle

- `review-enforcer`が専用reviewer sub-agentを起動する。
- initial reviewとfix verificationは、原則として同じreviewerを継続利用する。
- finding identity、review criteria、reviewed HEAD、fix context、held、unexploredを維持する。
- closure依頼前にfindingごとの全required action、production実装、actual composition fixture、focused evidenceをcompleteness matrixで確認し、不足があればreviewerへ渡さない。
- required findingがある場合はimplementation flowへ戻す。
- normal cycleのreport、tracking、design、implementation、validationはindependent final review前にcommitする。pushとCI waitはverification routeに従う別状態であり、local routeではreview/fix loopに含めない。
- Skill decision、feedback ledger、normal handoffをpre-freeze gateへ含める。

### 独立最終レビュー

通常review cycleとpre-freeze gate完了後、別のfresh reviewer sub-agentを起動する。

- implementation sub-agentと異なること
- 通常reviewerとは別であること
- review fixを実装していないこと
- 原則`fork_turns: "none"`で起動すること
- frozen reviewed implementation HEADを対象とすること
- 要件、設計、final diff、全変更file、直接依存、tracking、report、current HEAD固有validation evidenceを読むこと
- reviewer identityとindependence evidenceを記録すること
- 過去review結論を読む前に独立passを行うこと
- normal review reportとは別にindependent final review reportを作ること
- passing reportのrepository保存には同じreport-attestation終端規則を使うこと

normal reviewだけ、同じreviewerによる再reviewだけ、親agent自身のreviewだけでは完了条件を満たさない。

## Handoff

- reportとhandoffは別成果物とする
- `chat-handoff-manager`がhandoff packetのschemaと生成を所有する
- schema version 3を使用する
- typed projectionとversioned `source_payloads`を両方保持する
- source core Skillのcomplete outputをraw payloadとして保持する
- development policy、planned validation、required failure diagnostics、blocked stateを保持する
- verification_capability、routeごとのvalidation evidence、commit／push／CI waitの個別状態を保持する
- implementation failure diagnosticsとblocked itemsを保持する
- reviewer identity、reviewer continuity、independence evidenceを保持する
- reserved report paths、attestation allowed flag、required first parent、allowed paths、forbidden path classes、validation resultを保持する
- full findingのidentity、severity、origin、location、description、impact、evidence、required actionを保持する
- finding closure前のcompleteness matrixを保持する
- required coverage、held、unexplored、reviewed HEAD、requirements、intentionally untouched、test、CI artifact、implementation commit、report／comment referenceを保持する
- schema version 1／2のoriginal packetをraw sourceとして保存し、mapping不能fieldを捨てない
- 欠落fieldはunknownとして理由を記録し、安全な継続ができない場合はblocked／incompleteとする
- repository write可能時は通常handoffを`reports/handoffs/`へ保存する
- PRまたはIssueから一意に特定できる場合は次workerがconnectorで取得する
- 一意に特定できない場合だけ利用者へpathまたはpacket本文を求める
- 前workerの権限は次chatへ自動継承しない
- CI evidenceはpacketのtarget HEADと一致させる
- report、tracking、handoffは自己を含む将来のcommit SHAを要求しない。pre-commit stateは`commit_pending`として表現し、technical HEADとadministrative parentを区別する
- unknownを推測で補完しない
- final independent review後のhandoffはinlineまたはPR branch外でtransportする

## Skill dependencyの扱い

- wrapperは必要なcore SkillをSkill名で呼び出す
- core Skillとwrapperの間で同一fileを共有しない
- 各Skillは自directory内で完結する
- dependency Skillが利用できない場合、wrapperはcore処理を複製しない
- missing dependencyとして停止し、不足しているSkill名を明示する
- ChatGPT登録用ZIPにはラッパーと必須の中核スキル、進捗更新用スキルを同時に含める

## CodexSkill repositoryの検証方針

CodexSkill repository自身にはTDDを適用しない。

- Red/Green用testを追加しない
- この変更専用のcontract testを追加しない
- TDD用workflowを追加しない
- 既存lintまたはschema validationがあれば通常検証として使用する
- Skill front matter、依存Skill、ZIP構造、symlink、外部参照を通常検証する
- 自動検証がない部分は設計書、Skill、workflow、Issue、PR説明の整合性をreviewする

Release packaging workflowは製品コードのTDDではなく、配布物生成と構造検証のための運用workflowである。

## Merge境界

core Skillとwrapperはいずれもmergeを行わず、利用者がmerge判断と実行を所有する。

## 設計書保守方針

既存設計書を更新する場合、構成変更と無関係な節、運用手順、入力例、責務、完了条件を削除しない。新しい構成と矛盾する箇所だけを置換し、必要な説明を追加する。

今回の再構成でも、既存のProject Instruction例、worker flow、各作業の入力例、Codex review flow、worker責務、handoff、検証方針、完了条件を維持する。

## 完了条件

- 実装、レビュー、レポートの意味論が親非依存core Skillとして定義されている
- ChatGPT wrapperがruntime固有責務だけを持つ
- wrapperとcore SkillがSkill外`shared/`fileへ依存していない
- ラッパーと必須の中核スキル、進捗更新用スキルを単一ZIPで登録できる構造になっている
- mainへの対象変更反映時に固定通常Release `chatgpt-worker-skills-latest`へZIP Assetが生成または更新される
- PRマージ時にPR単位のPre-releaseへZIP Assetが生成される
- 手動Release／Pre-release公開時に同じReleaseへZIP Assetが追加される
- ChatGPTとCodexの双方で同じreview lifecycleを使用する
- initial reviewとfix verificationがnormal reviewer continuityを維持する
- pre-freeze gateがSkill decision、feedback ledger、normal handoff、report、trackingを含む
- 独立最終レビューが実装者とnormal reviewerから分離されている
- handoffがtyped projectionとraw source payloadでlosslessにtransportする
- Project Instruction例が維持されている
- current HEAD固有CI規則が反映されている
- verification capability別のlocal／remote CI route、commit／push／CI waitの状態分離、closure前completeness matrixが反映されている
- reportとhandoffが別成果物として維持されている
- attestation後にrepository-writing Skillを呼ばない
- core Skill、wrapper、sub-agent、親agentはmergeしない
