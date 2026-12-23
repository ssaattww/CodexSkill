# Issue #148 / PR #149：実装報告

- リポジトリ：`ssaattww/CodexSkill`。親 #42、Phase 19、T-015。
- 対象ブランチ：`task/issue148-csharp-xml-contract-pilot`。公開Draft先端 `17f52a84422ea9b9f140e3d32f1726ec59898897`。main `0db7ff30b709c5f7e13efd24b47acf7129069b3b` はGitHubで照合。
- 未公開の技術候補：`9e03e3b4ea1436401a00faee0573e3f84d0fdd41`、ツリー `7b646ed5d5fe0ae96e47ca3933256bb46be4e7b3`。差分は Draft 先端の上の1コミット。

## 課題と変更

SARIFを指定した単一対象で、コンパイラー報告が欠けた場合に、診断0件の成功と区別する。複数対象だけで使っていた報告収集を単一対象にも適用する。対象フレームワーク名を取得できない従来形式には `project` を使う。単一対象のテスト判定では、本来のMSBuild評価を変えないよう、仮のフレームワーク名を引数にしない。文書の対象と終了値を実装に揃えた。

変更は `scripts/csharp-xml-contract-pilot/` の `Pilot.targets`、`run.sh`、`README.md` のみ（14行追加、7行削除）。原則OFF、変更した非テスト公開宣言を対象とし、非公開全件・既存プロジェクト設定・利用側CI・公開や配布は対象外。先行候補への限定レビューはあったが、この報告は全体の通常または独立最終レビューの判定ではない。
