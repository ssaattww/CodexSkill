# #86 / #107 通常検査への接続：独立判定への引継ぎ

対象は [Issue #86](https://github.com/ssaattww/CodexSkill/issues/86) の [既存 Draft PR #107](https://github.com/ssaattww/CodexSkill/pull/107)。公開枝の基点は `fdcce6394777c7ab1042c6abdd424947b58e422d`、通常レビューの対象実装は `9ed0bb9830ecf661e69d21b2dc8859408213878e`（tree `7f715372f7f5bef158cfbb14df79a4eab3efceea`）。その直後に通常報告と台帳・本引継ぎだけを保存し、保存後の正確な HEAD をローカル検証する。保存先のコミットを、実装や通常担当が既に検査した版と取り違えない。

## 判断と根拠

独立した出典で発言者・宛先・原文・適用範囲が一致した箇所だけを除く。宣言は検証対象であり、それ自体が出典になることはない。保護された起動元が外部設置を明示したときだけ、新しい処理を呼ぶ。供給元の不在と、設定済み供給元からの取得失敗は別扱い。後者では除外せず元診断を保存し、不成立の理由でゲートを失敗させる。語彙上は合格する宣言でも同じ扱いである。仕様は[設計書](../../design/markdown-quote-exception-design.md)にある。

通常担当 `codex86_107_connected_normal_2328` の報告を次の順で保存した。別版の判定を最終版へ転用しない。

|対象|判定|原文|
|---|---|---|
|08204867|必須 R1–R6|[初回](../normal-connected-08204867.md)|
|46f5e9b5|R2・R3・R4・R6閉鎖。設定済み出典を取得できない場合のR1・R5が残る|[限定確認](../normal-closure-46f5e9b5.md)|
|9ed0bb98|同担当が残るR1・R5を閉鎖、通常GO・必須0|[最終確認](../normal-final-9ed0bb98.md)|

実装側は実 PostToolUse と全件コマンドを、隔離した Linux 上で合成出典・実検査器を使って実行した。設定なし／宣言なし、cspell 単独、複数宣言・別文書の診断保持、不完全宣言、資料消失・差替・途中失効を区別した。成果物収集は付属テンプレート内のシェル部分を通常・監査あり・元ログ欠落で個別実行。通常担当は最終版で実測データを照合し、同スイートを再起動したとの主張はない。

## 引継ぎ時の条件

- 既存 Skill の判断：既存 markdown-word-checker の[利用手順](../../skills/markdown-word-checker/SKILL.md)を更新済み（R6）。個別の再承認は不要。検査選択・通常報告・独立報告には既存の手順を使い、新規 Skill は作らない。
- 検証種別は `local_execution_available`。確認コマンド：`node scripts/verify-quote-consumer-entries.js`、`node scripts/verify-markdown-quote.js`（引数なし・`--entry-recheck`・`--fixed-source-entry`）、`node --test scripts/verify-quote-revocation-publication.js`、`python3 scripts/run_validation.py --output-dir <外部ディレクトリ>`。終了値や比較差が出た場合は freeze を止め、exact HEAD・コマンド・標準出力・標準エラーを保持する。
- 本番 ACL、Duck 実資料2件の宛先、Windows／実IDE、当該固定版の公開CIは未確認。実資料や個別承認を推測せず、旧公開CIを固定版の結果と数えない。実利用先の設定変更、本番有効化、公開、push、マージは対象外。
- 独立担当は実装・通常担当と分離する。以前の公開関数の限定独立判定は、この通常検査への接続を対象としていない。追加範囲と旧判定を区別し、実行した確認と既存証拠を区別して返す。
- 親管理の独立最終報告予約 `codexskill-86-pr107-connected-final-20261222`、予約パス `reports/issue-86-pr107-connected-independent-final-20261222.md`。予約はメタデータのみ。判定前に本文は作らない。通過後に限り固定HEADを唯一親とし予約報告1ファイルだけの管理コミットを1件作成可能。技術判定とは別に親が照合する。
