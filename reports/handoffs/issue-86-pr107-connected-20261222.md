# #86 / #107 通常検査への接続：独立判定への引継ぎ

対象は [Issue #86](https://github.com/ssaattww/CodexSkill/issues/86) の [既存 Draft PR #107](https://github.com/ssaattww/CodexSkill/pull/107)。公開枝の基点は `fdcce6394777c7ab1042c6abdd424947b58e422d`、通常レビューの対象実装は `9ed0bb9830ecf661e69d21b2dc8859408213878e`（tree `7f715372f7f5bef158cfbb14df79a4eab3efceea`）。その直後に通常報告と台帳・本引継ぎだけを保存し、初回の独立対象 `f06894c7` をローカル検証した。後続の修正と現時点の判定は末尾に示す。保存先のコミットを、実装や通常担当が既に検査した版と取り違えない。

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

## IF1–IF5 の閉鎖確認への引継ぎ

初回独立対象：`f06894c7457066d074530b829ee8eebc4dfb31ec`。実装修正：`f6b81a5c495bb3ce693056ae629938b3863275d1`、tree `18851410f41ffb516a4262afc88b15f16eed81d5`。初回独立対象の直接の子である。[通常担当の修正確認原文](../issue-86-pr107-connected-normal-fix-verification.md)（SHA256 `904696fc415703b3f4d3c33da51536604b6676ac8cd846023a4186eada930149`）で通常GO、必須0。これは同じ独立担当による閉鎖判定の代わりではない。

|独立指摘|修正した実入口・必要な性質|隔離した実入口の試験と実測キー|
|---|---|---|
|IF1 高|通常アダプタとフック。別ファイルの名前で照合全体を取り消さない| `otherDash`：別文書 `-minutes.md` に違反を置く。正当な引用は verified、フックは成功、全件には別文書の違反だけ残る。|
|IF2 高|フックで比較用の完全な診断と表示用の短縮を分離| `long`：引用外の違反を110行入れる。表示は4,016文字で打ち切るが、両入口で引用は verified、引用外の違反による失敗は維持。|
|IF3 高|呼出元の Python を引き継ぎ、実行不能を診断不一致と区別| `venv`：PATH上の python3 は失敗するが絶対venv指定で両入口は成功。`noPythonDeps`：依存なしでは除外せず全件は元の終了2を維持。|
|IF4 中|引用の範囲検査と有効な結果の集計に同じ cspell 設定を使う| `noSpelling`：設定なしなら残る検査で成功。`noSpellExecutable`：設定済みで実体がない場合は両入口で実行不能、範囲なし。|
|IF5 中|監査で実行環境の構成要素の版を示す| `configured`：parser 15.7.0、cspell 9.8.0、SudachiPy 0.6.11、標準辞書20260428と実パッケージを照合。未設定と取得不能を区別し、本文・絶対パスは版情報に載せない。|

上記のキーは `scripts/verify-quote-consumer-entries.js` の `snapshots` に対応する。実装担当の修正HEADでの全20記録のSHA256は `c72f457826f2d97c95bfc5ceb494db129b0ce0ca64f49919e01e2bcdf11b4668`。通常担当はこの記録を検算し、版の照合を別途実行した。独立は初回と同じ担当が IF1–IF5 とその直接影響・CI差分だけを確認する。新たな公開CI実行はない。予約先は変更しない。

## IF5 に残った YAML の版

独立担当は `4f6a54b7` で IF1–IF4 を閉鎖した。IF5 は Node と Python の YAML の版が抜けていた。直接の子 `1a5eff01dd069da023e32099e9f3b753e1029851`（tree `baf86f71a55373e01843202baac1dbc51ed4e562`）がこの残件の技術候補。レビュー範囲は IF5 と直接影響のみ。[同じ通常担当の原文](../issue-86-pr107-connected-if5-yaml-normal-verification.md)の SHA256 は `f0dc3f1b78389309e602d2b1d09eefb3d1c380ade55942b85ea970a2c65f1d42`、判定は GO・必須0。

両入口の `configured` で Node yaml 2.9.0、PyYAML 6.0.3 を実値と照合。`noYamlVersion` と `noPythonDeps` では取得不能の側だけが null で、元の違反または検査失敗を維持した。`noSpelling` の未設定、`default` の監査なしとは別の結果。技術候補での実装担当による21記録の SHA256 は `28b4f38f1a5c4e4336c99a6eb9d7a28c153ac1582a4d893bd156205c3aab1f73`。通常担当は版を直接調べ、記録を別のアサーションで照合した。21ケースの再実行は通常担当の実績に含めない。

版の出し方を[既存設計](../../design/markdown-quote-exception-design.md)で訂正した。操作手順・権限は変わらず、既存 Skill の追加変更は不要。予約は同じ ID・パスを使う。次は初回と同じ独立担当に IF5 だけを返す。
