# Sub-agent実行レポート

## タスク

- 目的: [CodexSkill Issue #42](https://github.com/ssaattww/CodexSkill/issues/42) の独立指摘に対する通常担当の限定修正確認を記録する。
- タスク種別: 通常レビューの指摘別再確認。独立最終レビューの報告ではない。

## sub-agentを使う理由

- 理由: 同じ通常担当が、前候補で自分が再現した実行失敗の見逃しを、修正後の同じ配布経路と比較できるため。

## 対象範囲

- 対象: `ssaattww/CodexSkill`、Issue #42、T-017／Phase 21、未公開候補。技術対象 `303125452427a7ece72cf4e2eaab48e10149fdc0`、ツリー `36ffe373b08b0106ccd07a82dfbfded2a2f2b1b5`。限定確認の比較範囲は `8bccc39ea02cac2c53513875ef6060ee5cadcdef..303125452427a7ece72cf4e2eaab48e10149fdc0`。公開基点は `0db7ff30b709c5f7e13efd24b47acf7129069b3b`。
- 要件: `CSK42-IFR-01`（P2）はテストプロジェクトを機械検査から除外し、テスト説明のレビューを維持する。 `CSK42-IFR-02`（P2）はアナライザーが読み込めない、または実行できない場合に、未検査のまま通常ビルドが成功しないことを求める。指摘IDと元の重要度は維持する。
- 既存報告との関係: [初回指摘の通常閉鎖報告](./issue-42-normal-review-finding-closure-20261221184322.md) は `f3a6ba05` で見つけた NR-01／NR-02 を `b471c235` で閉じた記録。本書はその結論を変更せず、後続の IFR-01／IFR-02 に対する通常再確認を別に記す。

## 対象外

- 対象外: 全観点の通常再レビュー、独立最終レビュー・独立判定の転記や変更・予約報告への書き込み、#149／#61、Windows と既存利用先の検証、PR 操作、公開、CI、マージ。この報告作成時に新たなビルド実験は行っていない。

## Dispatch profile

<!-- This section is parent-owned. The child must not infer or rewrite hidden runtime state or authorization evidence. -->

- 同じ通常レビュー担当が限定確認を継続。ここではモデルの実効値や内部認可状態を推定しない。

## 実行コマンド

- 候補識別: 指定アーカイブと内包する Git bundle、差分、配布 ZIP、ケース表を SHA-256 で照合。 `git bundle verify`、`git rev-parse`、`git diff --check` で対象のコミット、ツリー、直前の親を確認。ZIP から取り出したアナライザー、MSBuild 取り込みファイル、説明、規定は候補のファイルとバイト一致した。
- 通常担当の実行: 隔離 Linux・.NET SDK 10.0.401。配布 ZIP から取り出したアナライザーと、証拠に含まれる `fixtures/Fixture.csproj`、`UndocumentedFixture.cs`、`Throwing.csproj`、`Throwing.cs` を使い、`dotnet build` に `CustomAfterMicrosoftCommonTargets` と `CodexSkillXmlSummaryAnalyzer` を指定した。各条件の出力先は分けた。下表の「通常担当」はこの実行の観測。
- 実装側の同版証拠: `CodexSkill-42-warning-guard-evidence.tar.gz`、SHA-256 `8b1fd4efbf635c78780c09da2df153167635eb31c0c154961033d9c548a26ee8`。 `validation/source.json` がこの技術対象を指し、`validation/results.json` の既存4工程は各終了0。 `evidence/cases.tsv` と `evidence/builds/` は SDK 10.0.404／10.0.401 での実ビルド13条件を記録する。終了前に診断を得られなかった先行の復元込み試行は、13条件や成功数に含まれない。
- 検証経路: `local_execution_available`。報告は取り込み前の原稿でコミットしていない。外部への push、CI 起動・待機とも未実施。ローカルの確認結果を公開 CI の結果へ転用しない。

## 対象ファイル

- 確認対象: `skills/review-worker/scripts/csharp-xml-summary/CSharpXmlSummary.targets:2–12,13–24`、同ディレクトリーの `README.md`、`skills/review-worker/references/source-documentation-policy.md` のテスト説明規定。対象候補の技術直前差分は MSBuild 取り込みとその説明の2ファイル。
- この工程の変更案: 通常修正確認のこの1文書のみ。既存報告・台帳・引継ぎ・候補ソース・独立レビューの予約報告は対象外。

## 指摘事項

| 指摘・重要度 | 前候補で確認したこと | 修正候補で確認したことと結果 |
| --- | --- | --- |
| `CSK42-IFR-01`（P2、解消を維持） | `8bccc39` で同じ非公開クラス・メソッド・プロパティを製品指定で3件診断、テスト指定で0件と再現した。 | 通常担当が `3031254` の配布版を使って同じソースで再確認。製品は `KCS0043` 3件・終了1、`IsTestProject=true` は0件・終了0。テスト説明のレビュー規定は変更されていない。 |
| `CSK42-IFR-02`（P2、解消） | `8bccc39` の同じ配布版経路で、例外を起こすアナライザーは既定で `AD0001`・終了1。 `WarningLevel=0` と `NoWarn=AD0001` では診断なし・終了0、`WarningsNotAsErrors=AD0001` では警告だけ・終了0だった。 | 通常担当が `3031254` の同じ例外用入力で再現。既定は `AD0001`・終了1。上記3設定は `CSharpXmlSummary.targets:17–20` で許可されない理由を表示して終了1。検査用ビルドでは未検査が成功にならない。破損 DLL の `MSB3441`・終了1は同版の実装側ログで確認した。異なる有効な DLL の拒否は前候補の実装側ログにあり、アセンブリ名の照合経路は今回変更されていないが、現候補ではそのケースを再実行していない。 |

- 無関係な通常警告を変えないことは、同版の実装側 `ordinary-*.log` で確認した。実際に発生させた `CS1030` の抑制は診断なし・終了0、降格は警告・終了0、昇格はエラー・終了1。通常担当自身の `CS0219` 指定では対象警告が発生せず、通常警告の比較証拠には使っていない。
- 設定上の境界: `WarningLevel=0` や対象診断の抑制・降格を有効にしたまま、この検査を取り込んだ製品ビルドを成功にはできない。既存ビルドの警告設定を維持する必要がある場合は、警告を観測できる設定で検査だけを別に実行する。

## 結果

- 結果: 限定通常確認は通過。IFR-01 の解消を維持、IFR-02 を解消、確認範囲内の新規必須指摘0件。
- 取り込み候補は指摘別の通常報告 `repository_file` 1件。報告対象は `303125452427a7ece72cf4e2eaab48e10149fdc0`。この報告に将来のコミット SHA は記載せず、本書の追加を独立判定、予約、アテステーションの代用にしない。

## リスク

- 未解決のリスクまたは後続対応: Windows、既存の利用先、公開 CI、別の ChatGPT／Codex セッションはこの通常確認では未検証。親がこの報告の取り込み、工程との同期、追加差分の確認を担う。公開・マージの判断は対象外。
