# 表セルの引用範囲と同じ行の診断の検証（#86）

担当：サブエージェント（表の引用境界の実装・検証）。[Draft #107](https://github.com/ssaattww/CodexSkill/pull/107) の `e0854eaa0922bb6a01eadb8fdeb60d27781759c4` から、合成入力で確認できる表の引用を追加した。既定の検査器・対象選択・辞書・hook・CI・配布設定は変更していない。

## 現行の診断で分かる範囲

cspell 9.8.0 は元ファイルの行と列を出した。既存の [JS 検査](https://github.com/ssaattww/CodexSkill/blob/e0854eaa0922bb6a01eadb8fdeb60d27781759c4/skills/review-enforcer/scripts/check-markdown-whitelist.js#L248-L260) と [Sudachi 検査](https://github.com/ssaattww/CodexSkill/blob/e0854eaa0922bb6a01eadb8fdeb60d27781759c4/skills/review-enforcer/scripts/check-markdown-whitelist-sudachi.py#L86-L103) は行と語を出すが列は出さない。したがって同一行の全部を除外する方法は使えない。また [JS 検査の前処理](https://github.com/ssaattww/CodexSkill/blob/e0854eaa0922bb6a01eadb8fdeb60d27781759c4/skills/review-enforcer/scripts/check-markdown-whitelist.js#L208-L221) はリンク先の改行を落とす場合があるため、対象行までにその記法がある場合は行番号を当てにしない。

検証専用の候補では、最上位の単純な表のデータ行を対象にする。承認が文書・行・セル・固定原文に対応し、引用セルには `「原文」` が一つ、直後のセルには発言者・宛先・出典が必要。セルと本文の位置は Markdown 解析器の結果を元の行と照合した。cspell の診断語は列の位置で一致を確かめ、それ以外の2検査器は報告された英字語が元の行に一度だけ現れるときに限り位置を採用する。括弧や同じセルの説明は除外しない。

## 実測

絵文字を含む合成の表で、指定セルの引用本文だけを除外した。3検査器とも文書全体の診断は **6 → 5 件**（表の行は 5 → 4 件）、終了値は 1 のまま。隣のセル、同じセルの前後の説明、同じ行の別引用、別の行にある同じ語の診断はいずれも元の位置と出力を維持した。LF と CRLF で3検査器の診断は一致し、本文のコードポイント範囲は LF で `[71,80)`、CRLF で `[73,82)` だった。元文書は変更していない。

| 入力・診断の状態 | 結果 |
| --- | --- |
| 同じ語を同じセルの説明または隣のセルにも置く | JS／Sudachi の行と語で場所を確定できないため除外なし |
| 同じ行にカタカナの指摘がある | 現行の位置確認方式の対象外として除外なし |
| 承認とセルが違う、帰属が違う、セルに引用が2つ、装飾がある、手前にリンクがある | 除外なし。3検査器の元診断を維持 |
| cspell の列欠落、検出結果の省略を模した診断 | 除外なし |
| マスク後に引用外の警告が消える結果を模した場合 | 3検査器とも元診断に戻す |

上3行の8条件は実際の3検査器で確認し、下2行の3条件では実際の出力を使った模擬の応答で、例外なしに戻ることを確認した。すべて理由を区別して記録した。[表の検証結果と診断の抜粋](markdown-quote-table-20261218.json)を参照。

## 再現と残る条件

Linux、Node.js 24.24.0、cspell 9.8.0、yaml 2.9.0、`@textlint/markdown-to-ast` 15.7.0、Python 3.12.16、SudachiPy 0.6.11、sudachidict_core 20260428、PyYAML 6.0.3。[前回と同じ依存と固定資料](markdown-quote-fixed-source-20261218.md#再実行)でネットワークから分離して実行した。

```sh
unshare -Urn node scripts/verify-markdown-quote.js --duck-fixed duck-source.md duck-preservation.json
```

検証コマンドは終了値 0、標準エラーなし。表の追加項目を除き、複数行・承認の失効・既存の固定資料を含む前回の出力と完全一致した。構文・Git 差分・Skill 構造・配布用 ZIP も確認した。Duck の実資料の宛先を補ったり、例外にしたりしていない。

確認したのは標準の検査器が出した診断の保存で、どの設定・書式でも診断位置を復元できるという結果ではない。表の複雑な書式や同じ語の複数出現、カタカナの診断まで広げるなら、既存検査器の前処理・形態素処理を通して元の位置を返す方法が次の選択肢になる。本番の承認元・変更なしでの失効再検査・Windows・既定検査への接続は未確認。
