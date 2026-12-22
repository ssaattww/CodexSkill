# CodexSkill #86／既存PR #107：独立指摘に対する通常担当の修正確認

**通常判定：GO。IF1～IF5は限定確認で解消。必須残件0。** 本人は通常担当 codex86_107_connected_normal_2328 であり、独立最終レビューの担当ではない。今回は独立指摘の修正と直接影響のみ。独立担当の判定、予約済み最終報告、公開CI・マージを代行しない。

- 固定候補 f6b81a5c495bb3ce693056ae629938b3863275d1、tree 18851410f41ffb516a4262afc88b15f16eed81d5、親 f06894c7457066d074530b829ee8eebc4dfb31ec。修正差分8ファイル。checkout clean、git diff --check、変更アダプタ構文に問題なし。
- candidate.bundle SHA256 f62393988f0571ecbebd761fbac552312f11efe420ae3e439642f6ed088f03f3、entries.json SHA256 c72f457826f2d97c95bfc5ceb494db129b0ce0ca64f49919e01e2bcdf11b4668 とも照合。実装担当による実入口の20記録を読み、下記の結果を自分のアサーションで検算した。実入口スイート全体の自分での再実行ではない。

|ID|根拠と結果|
|---|---|
|IF1 選択対象にハイフン始まりの別ファイル|全選択を無効にする条件を除去し、cspellの位置引数を必要時だけ相対パスとして渡す。-minutes.md があるケースでも宣言元は verified、全件CIは別ファイルの違反だけでexit 1。|
|IF2 長い診断|元コマンドの完全な出力を比較し、利用者に表示する最後の段階だけ切り詰める。110行の引用外違反を含む結果でもフック・CIは失敗を維持し、引用はverified。最終診断から正当な引用語が消え、別の語は残る。|
|IF3 呼出元のPython・依存欠落|両入口がsys.executableを渡して同じPythonでSudachiを動かす。PATHのpython3だけ失敗させた実測で絶対指定の環境はhook pass／CI 0。依存なし環境ではhook checker-unavailable、CI ordinary-check-unavailable・元/有効exit 2。|
|IF4 cspellの任意設定|未設定ならcspellだけを省き語彙検査・出典照合は有効、両方合格で監査にnot-configured。設定があり実行ファイルがないケースは両方checker-unavailable、引用を適用せずCI 1。|
|IF5 実行版の記録|両入口のruntimeVersionsにparser 15.7.0、cspell 9.8.0、SudachiPy 0.6.11、sudachidict-core 20260428を確認。実Pythonの--checker-versionsを自分でも実行し、Node側の導入済み2パッケージ版を別途読み照合。版情報は名前・版のみで本文・絶対パスなし。|

過去3回帰(default/entry/fixed)は前固定版とバイト一致をcmpで確認。遅着検査1/1、標準4ゲート成功は同一候補の実装側記録を確認。通常R1～R6の従前結果を変更する直接の問題なし。実運用の供給権限・実Duck2引用の宛先・Windows実機・公開CIはこの限定確認に含めていない。予約報告やリポジトリへの書込、push、マージなし。
