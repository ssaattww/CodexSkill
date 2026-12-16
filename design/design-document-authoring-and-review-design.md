# 設計書の作成とレビューの設計

## 目的

読者が設計書だけで、処理の全体像、入力から結果までの変化、判断の理由を追えるようにする。作成者は短いひな形から書き始め、必要な題材の見本を参照できる。レビューでは、利用者に提示する版の読みやすさと内容を確認する。

関連課題は [#136][issue]。

## 実装方針

共通の作成・確認手順はスキルに英語で記述し、実際の記入例は日本語にする。ひな形には文書の順序と必要な項目を置き、題材固有の説明は見本へ分ける。

| 対象 | 変更内容 |
| --- | --- |
| [設計書スキル][maintainer] | 一組の入力全文・適用順・出力全文を対応づけ、設定値の意味・適用条件・採用値を表で示す。依存は同じ役割の候補を比べ、採否と理由、未決なら判断条件を示す。README は用途と最短の利用例を入口に置く。 |
| [設計書のひな形][template]とその配下の見本 | 目的・概要の直後に全体の中の位置を示し、詳細、制限事項、受け入れ条件・テスト計画へ進む。正本は最新仕様を記し、旧仕様との比較や実測結果は別資料に置く。短い関数対応例はひな形に残す。 |
| [文書配置の指針][layout] | 大きな設計を読む入口は概要に置き、責務ごとの詳細へリンクする。 |
| [作図スキル][drawio] | 処理フローは上から下へ進め、判断は菱形、矢印には分岐条件を示す。複数主体の送受順はシーケンス図で示し、手順枠が該当するメッセージ群を囲む。図題は図内、図番号は本文に置く。処理 ID と手順番号は、対応を追うため図内にも置ける。 |
| [レビュー手順][review] | 本人レビュー前に、提示資料の全ページを画像化し、親担当も対象版を目視する。実画面の変更はスクリーンショットを基本とする。 |

既存の作図手順を使い、スマホ幅に詰めず、矢印とラベルを読める余白を確保する。通常経路と例外を分ける場合は、主図に詳細への入口を示し、詳細図に主図への戻り先を示す。

## 見本

- [設定合成][configuration]では、共通設定と入口の YAML 全文、適用順、採用値を含む出力全文を一組にする。YAML 読込の選定済み依存と CEL 評価器の比較を分ける。入力の抜粋だけを示す例と対比する。
- [試合録画][recording]では、「録画の確定」と「通常再生・再計算」の二つの詳細ページを用意する。どちらも概要直後に、同じ並びと処理 ID の全体図を載せる。ページごとに異なる担当ブロックを強調し、前後の処理とページ間の接続をたどれるようにする。個別図で、処理順や主体間のやり取りを示す。
- [設定変更履歴][history]は、通常経路と再照合の詳細を分け、入口と戻り先を追える作図の参照例とする。
- [Tracker.Core の見本](../skills/design-doc-maintainer/references/examples/tracker-core-shared-overview.md)は、全体設計の目次から追跡と入出力の詳細を開き、共通図上で異なる担当範囲と前後のつながりを読み比べる例とする。

### 新しい .NET リポジトリでの配置例

[ソースの配置例][source-layout]（[#118][source-issue]）は、複数の .NET プロジェクトを持つ新規リポジトリで、配置の指定がない場合に限って使う。
ルートに `Repository.slnx` または `Repository.sln` を置き、製品名から対応するテストをたどれるようにする。

| 製品 | 本体 | 個別テスト |
| --- | --- | --- |
| Api | `src/Api/` | `tests/Api.Tests/` |
| Worker | `src/Worker/` | `tests/Worker.Tests/` |

- Api と Worker を組み合わせるテストは `tests/Api.Worker.IntegrationTests/` に置く。
- 複数のプロジェクトでコードを共有するときだけ、`src/Telemetry.Contracts/` のように責務が分かる名前でライブラリを作る。

設計書の置き場所は[文書配置の指針][layout]（[#117][document-issue]）に従う。指針の `projects/alpha/` を `src/Api/` と読み替えると、全体設計は `docs/basic-design.md`、Api の個別設計は `src/Api/docs/api-design.md` になる。

既存のソースや文書は移動せず、予約済みのレポートの保存先も変えない。レポートの既定は `reports/` とし、`docs/reports/` は予約前にリポジトリが指定した場合に限って使う。

## 関連課題との分担

[#129][function-mapping] が定める図中の実在する関数名、直下の対応表、定義への参照を引き続き使う。レンダリングした図と直下の表を並べ、処理・担当・順序・分岐などを照合するレビュー手順は [#135][diagram-table] が扱う。

## 検証

- 既存の Markdown 検査、Skill 構造とスキーマの検査、相対リンク・参照先の確認を行う。配布物は既存の検証スクリプトで確認する。
- 見本を通読し、設定値を入力から結果まで再現できることと、二つの詳細ページから同じ全体図の別々の対象と前後の接続を特定できることを確認する。
- 既存の作図手順で静的 SVG と Draw.io モデルからの再描画を個別に確認する。提示資料の全ページ画像では、章の順序、改ページ、文字、余白、矢印を確認する。

[issue]: https://github.com/ssaattww/CodexSkill/issues/136
[maintainer]: ../skills/design-doc-maintainer/SKILL.md
[template]: ../skills/design-doc-maintainer/references/design-document-template.md
[layout]: ../skills/design-doc-maintainer/references/multi-project-document-layout.md
[source-layout]: ../skills/work-context-manager/SKILL.md#new-multi-project-net-repositories
[source-issue]: https://github.com/ssaattww/CodexSkill/issues/118
[document-issue]: https://github.com/ssaattww/CodexSkill/issues/117
[drawio]: ../skills/drawio-diagrams/SKILL.md
[review]: ../skills/review-enforcer/SKILL.md
[configuration]: https://github.com/ibis-ssl/Duck/blob/188898cd86386e54eb3035789df834bd1ab53a27/Configuration/Design/configuration-composition-design.md#L127-L222
[recording]: https://github.com/ibis-ssl/Duck/blob/79deebb84fd3e5cdfb68514e173fa407c5b22cd6/Tracker/Design/DebugHost/match-recording-design.md
[history]: https://github.com/ibis-ssl/Duck/blob/b82a35c66b8ef685d9a97036bc5de08c9a90381e/Tracker/Design/DebugHost/live-tracker-settings-history-design.md#L9-L56
[function-mapping]: https://github.com/ssaattww/CodexSkill/issues/129
[diagram-table]: https://github.com/ssaattww/CodexSkill/issues/135
