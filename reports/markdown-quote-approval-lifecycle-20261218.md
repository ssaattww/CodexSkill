# 承認記録を失ったときの直接引用検査（#86）

[Draft #107](https://github.com/ssaattww/CodexSkill/pull/107) の候補 `ea957872d93c4cfaa8b65a82a20a00cd3931b049` から、承認記録を毎回確認する処理を追加した。本番への接続は行っていない。

## 現在、何を承認できるか

- [Duck の用語検査設定・運用](https://github.com/ibis-ssl/Duck/blob/6416caeae7160c7f7f7997a7b899876108bc21ee/tools/lint/README.md#L89-L110) と [CodexSkill の用語検査手順](https://github.com/ssaattww/CodexSkill/blob/ea957872d93c4cfaa8b65a82a20a00cd3931b049/skills/markdown-word-checker/SKILL.md#L51-L62) で確認できるのは、利用者が用語集や除外条件の具体的な変更を確認する手順まで。これらは、引用ごとの宛先・出典・承認と失効を渡す資料ではない。[#86](https://github.com/ssaattww/CodexSkill/issues/86) の方針承認や、PR の実装レビューを個別引用の承認として扱わない。
- [現行の Duck の対象設定](https://github.com/ibis-ssl/Duck/blob/6416caeae7160c7f7f7997a7b899876108bc21ee/tools/lint/markdown-targets.json) では、`feedback-points/feedback-points.md` はすでに利用者指定で文書検査の対象外。これを変えず、[既知の 2 引用](markdown-quote-fixed-source-20261218.md) も原文一致・宛先未確認のまま扱った。
- 調査した Duck の版と候補の 3 検査器・対象選択は、各スクリプトの Git オブジェクトが一致した。一方、[現行 hook](https://github.com/ssaattww/CodexSkill/blob/ea957872d93c4cfaa8b65a82a20a00cd3931b049/skills/markdown-word-checker/hooks/post_tool_use_markdown_lint.py#L93-L120) は対象の Markdown がない場合に終わるため、承認だけが変わった場合の再確認には使えない。[現行 CI](https://github.com/ssaattww/CodexSkill/blob/ea957872d93c4cfaa8b65a82a20a00cd3931b049/.github/workflows/release-chatgpt-worker-skills.yml#L47-L72) も候補版の構造と配布用 ZIP を確認するもので、独立した引用承認を供給するものではない。この範囲では本番に使える承認元を確認できなかった。

## 今回の変更

原文を通常どおり検査した後、対象パス・行・出典 ID・固定版が明確な申告に限り、呼出側から渡された読取処理を 1 回呼ぶ。読取処理には引用内容や発言者・宛先を渡さない。返された承認と固定資料がそろったときだけ既存の範囲検証へ進む。直近の成功結果も文書に残る原文の写しも、承認の代用にはしない。承認の読取が失敗した場合は、その理由と元の検査結果を返す。

合成承認は検証対象とは別の一時フォルダから読んだ。この資料は失効時の動作確認専用であり、実際の発言や権限の確認をしていない。通常コマンド・辞書・textlint・hook・CI には接続していない。

## 実測

同じ入力文書と申告を保持したまま合成の承認ファイルを変更し、毎回 3 検査器を実行した。

| 承認の状態 | cspell／JS／Sudachi の終了値 | 例外の判定 |
| --- | --- | --- |
| 承認あり | 0／0／0 | 引用本文だけを除外 |
| ファイルを削除 | 1／1／1 | `missing-approval`、元の診断に復帰 |
| 失効済み | 1／1／1 | `missing-approval`、元の診断に復帰 |
| 承認の読み取り失敗 | 1／1／1 | `approval-unavailable`、元の診断を維持 |
| 承認はあるが固定原文なし | 1／1／1 | `source-digest`、元の診断を維持 |
| 承認を復元 | 0／0／0 | 引用本文だけを再び除外 |

申告なし・対象パス不一致の 2 条件では承認を取りに行かず、通常結果だけを残した。別の入力で通常の違反がない場合も、承認のない申告には `missing-approval` が残った。通常検査の終了値 0 と、例外申告の確認成功は別である。全 9 条件の[出力抜粋](markdown-quote-approval-lifecycle-20261218.json)に、検査・読取の順序と各終了値を記録した。文書のバイト列は変更していない。

Linux、Node.js 24.24.0、cspell 9.8.0、yaml 2.9.0、`@textlint/markdown-to-ast` 15.7.0、Python 3.12.16、SudachiPy 0.6.11、sudachidict_core 20260428、PyYAML 6.0.3。[前回と同じ依存と資料](markdown-quote-fixed-source-20261218.md#再実行) を用い、次の 2 通りをネットから分離して実行した。どちらも検証コマンドの終了値 0、標準エラーなし。固定資料を与えたときの従来項目は前回の JSON と完全一致した。JS の構文、Git 差分、Skill 構造、ZIP 生成と整合検査も成功した。

```sh
unshare -Urn node scripts/verify-markdown-quote.js
unshare -Urn node scripts/verify-markdown-quote.js --duck-fixed duck-source.md duck-preservation.json
```

## 本番に接続する条件

1. 変更される PR から独立した実行側で、利用者が承認した公開出典の版・原文の指紋・発言者・宛先・文書・位置を特定でき、検査時点の有効／失効を判定できる読取元を用意する。取得できない・最新か確かめられない場合は過去の承認を再利用しない。候補の関数だけでは承認者の確認や時点の新しさを証明できない。
2. Markdown の変更がなくても、承認の削除・失効が影響する文書を再検査する。影響範囲を確定できない場合は、既存の対象選択に従って通常検査へ戻す。申告があるが確認できなければ、通常検査の終了値とは別に失敗として扱う。
3. 公開出典に宛先まで書かれた具体例で接続後の独立検証を行う。表内引用への適用、Windows、本番の承認元・hook・CI 連携は未検証。今回は実資料を例外扱いしておらず、#86 全体の完了・マージの判定ではない。
