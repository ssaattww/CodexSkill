# Issue #136 設計書の作成・レビュー：通常レビューと引き渡し

## 対象

- [Issue #136](https://github.com/ssaattww/CodexSkill/issues/136)、[Draft PR #137](https://github.com/ssaattww/CodexSkill/pull/137)、T-013 / Phase 17。
- 基点 `c89bcbf49535cabdabdde28294d3ffe1332cf6b4`、ブランチ `task/issue136-design-document-skill`。通常再レビューの対象は公開済みの技術 HEAD [`1a2a8692576937fec19e3e015d0fd1a6098d7654`][technical-head]。
- 検証経路は `local_execution_available`。起票時点の記録コミットは `commit_pending`、管理上の親は技術 HEAD。

## 設計・実装の範囲

[設計](../design/design-document-authoring-and-review-design.md)に沿い、設計書の共通規定、短いひな形、設定合成・試合録画・Tracker.Core の見本、作図と本人レビュー前確認を整備した。Aspire の旧図は技術資料に保持し、ひな形の推奨例から外した。#129 の関数対応は維持し、レンダリングした図と直下表を並べるレビュー手順は #135 に委ねる。Duck の仕様・依存・公開済み設計は変更範囲外。

## 通常レビュー証拠

技術 HEAD `1a2a869` の通常再レビューは**合格、必須指摘0件**。以下は親から受領したレビュー担当の確認結果。

| 確認項目 | 結果 |
| --- | --- |
| [Tracker.Core の見本](../skills/design-doc-maintainer/references/examples/tracker-core-shared-overview.md) | Duck PR #192 の取り込み版 `8d2b383b8ff1cad8ff981b624f861c2dd6588005` を参照。全体・追跡・入出力の3図で、全体設計から各詳細へ進み、共通の処理配置と各担当範囲を追えることを確認。Duck の固定参照先7件はレビュー担当が独自に解決。 |
| 変更した5図 | SVG 単体の原寸表示と文書への埋め込み表示を確認。録画の範囲図2枚は R01〜R04 の並びと接続が同一で、R02／R03 の強調だけが切り替わる。関数対応図と直下表の処理順・処理名・関数名も一致。設定合成図の余白と、再生 CLI が R04 を担当する記載を確認。 |
| 同版のソース ZIP | 公開ソース ZIP と対象を照合し、相対参照27件を確認。レビュー担当による CI 成果物本体の取得は未実施。 |

任意所見の PR 本文は親が現行の見本と固定リンクに更新済み。F-01〜F-04 の旧版での確認は、技術 HEAD `4df434a` を対象とする[前回の通常報告][previous-report]に残す。

## 検証

- 実装担当は技術 HEAD `1a2a869` の Markdown lint（変更6件）、リポジトリ構造と配布 ZIP の生成・構造・整合性を確認。ソース ZIP の相対参照27件、固定版リンク27件、設定合成の2条件を確認した。変更5図は静的 SVG と、埋め込み編集モデルからの Draw.io 再描画をそれぞれ確認した。CodexSkill 自体には [AGENTS.md](../AGENTS.md) に従い TDD を適用しない。
- 同じ技術 HEAD の自動 CI は、pull_request の[配布物ビルド 47496410627][bundle-ci]と push の[成果物収集 47496407113][artifact-ci]が成功。いずれも記録コミットの検証結果には含めない。

## 親への引き渡し

親担当は公開された技術 HEAD `1a2a869` の原本から24ページを独自に画像化し、全ページと変更5図の単体を目視して、本文との対応を確認した。親には配布済み Library ZIP の素材化権限がなく、親の確認は公開原本からの別描画に基づく。

実装担当が配布した別の画像セットは `CodexSkill-136-1a2a869-review-images.zip`。SHA-256 は `ffd47a7c2c9526bf7623882716a765d11eaf0fdeb716cab59056951f40615549` で、`manifest.json` に画像と原本の固定 URL・SHA-256 の対応がある。

通常報告と T-013 / Phase 17 の記録を更新した。独立レビューの予約・凍結・実施は未着手。

## 本人レビュー後の通常限定レビュー

技術候補 `fd1204699f3c901029d912e75e67dce17364c654` を対象に、通常レビュー担当 `6b13b96b-2c2c-83ec-9a3c-8f06f6764093` が限定確認し、合格とした。比較元は `aee399dbb9339b302103c564b9813ddd97e202bb`。

- 差分は旧 Aspire 自動試験例の削除と現行設計からの参照除去の2ファイル。古い独立レビュー報告が相対リンクで参照する概要図・詳細図は既存パスに保持され、リンクが解決する。
- リポジトリ構造、配布物の生成、ZIP の整合性、ZIP の内容の4項目が成功。通常限定レビューの判定は上記技術候補に対応する。
- この追記はローカル候補の通常記録に限る。追記時点で記録コミットは `commit_pending`。

[technical-head]: https://github.com/ssaattww/CodexSkill/commit/1a2a8692576937fec19e3e015d0fd1a6098d7654
[previous-report]: https://github.com/ssaattww/CodexSkill/blob/6c9a20e36c967716c1175e36e6d5585ce6d06fee/reports/issue-136-pr137-normal-consolidated-20261205.md
[bundle-ci]: https://github.com/ssaattww/CodexSkill/actions/runs/47496410627
[artifact-ci]: https://github.com/ssaattww/CodexSkill/actions/runs/47496407113
