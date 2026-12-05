# Issue #119 README記入ガイド 日本語例対応の実装報告

- 対象: `docs/issue-119-readme-japanese-examples` / Issue #119
- Base: `c0b9801abc69da1c86a2fb0e0d7fa53da70154d3`（#117取込済み）
- 実装HEAD: `cf55229a66bf2e6c21eff5d8f35a255d627c6893`
- 比較元: 旧Draft #127 公開凍結HEAD `6fb40e8005d7343d1bde1658995e1eada7466f01`。旧通常・独立レビューは新候補に適用しない。

## 対応範囲と検証

- `skills/design-doc-maintainer/SKILL.md`: 最新mainの#117配置指針を保持し、#119のREADME記述ガイドへの既存参照を追加。
- `skills/design-doc-maintainer/references/readme-writing-guide.md`: 旧版の技術内容を保持し、README記入例2件の本文・リンクラベルを日本語化。固有名の見出し、コマンド、パス、参照IDは保持。英語の説明は成果物言語を決めず、対象リポジトリの言語方針に従う旨を明記。
- 配置チェックと記述指針を分離。テンプレート、図、スクリーンショット指針は変更なし。
- ローカル実装候補の `git diff --check`、2例の参照ID・リンク解決先・コマンド比較、Skill参照リンク3件、`python scripts/run_validation.py` のrepository / bundle / zip-integrity / zip-contentsは成功。サンプルの架空.NETプロジェクトの実行は対象外。
- 本報告は実装者の検証記録であり、通常／独立レビューレポートではない。報告保存後の公開HEAD自動CI・レビューは未確認。新候補の同一HEAD証拠を別途確認する。

旧#122、#127のブランチ・報告、他PR、新規Issue、手動CI、マージは変更しない。
