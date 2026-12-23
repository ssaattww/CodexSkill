# CodexSkill #86 / PR #107 通常レビュー：IF5 の YAML 版記録
判定：GO、必須指摘 0。対象は 4f6a54b725d987d5a1fc781f8e1819dc2389c5f7 → 1a5eff01dd069da023e32099e9f3b753e1029851（tree baf86f71a55373e01843202baac1dbc51ed4e562）。IF5 の残件と今回の4ファイルの直接影響に限定。

語彙検査で実際に使う YAML の版が従来の監査記録に無かった。Node は語彙検査と同じ checkout 起点の createRequire で yaml の版を取得し、Python は検査に渡すのと同じ import 済みモジュールから PyYAML の版を取得する。両者は別フィールドで、版を識別できなければ null とし、引用による診断除外を認めない。監査に新しく足されるのは版のみ。

自身で固定 HEAD・親・tree、差分、git diff --check、bundle HEAD と資料の SHA256 を確認した。Node の実解決は 2.9.0、Python の --checker-versions を実行した値は PyYAML 6.0.3。実装担当の21ケースの記録から設定あり・Node の版欠落・Python 依存欠落について hook と CI の双方を別のアサーションで照合した。Node の版だけを消した場合は両入口とも checker-unavailable、範囲は空、元違反 qztrouva は残り、hook failed gate、CI exit 1。Python 依存欠落では pyYaml=null。4標準ゲートはいずれも実装担当の記録で exit 0。

証跡 entries.json SHA256 28b4f38f1a5c4e4336c99a6eb9d7a28c153ac1582a4d893bd156205c3aab1f73。candidate.bundle SHA256 d9b50f38a030a7c3f5ab1d3375f59d9c3e85806c5f6b02d07f9ff5de261946c3。
21ケースと4ゲート一式は自身では再実行していない。利用先設定、Windows、公開CIでの確認、独立最終判定は今回の範囲外。リポジトリおよび公開先の変更なし。
