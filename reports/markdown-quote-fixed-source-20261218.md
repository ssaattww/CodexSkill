# 固定出典を使った直接引用の再検証（#86）

対象は [Draft #107](https://github.com/ssaattww/CodexSkill/pull/107) の候補 `eaef59b30a11d317ff78ea15ea43327a86759e1a`。既存の[合成検証](markdown-quote-candidate-20261217.md)に、同じ行の引用外を残す例と、固定出典から原文と宛先を別々に判断する確認を追加した。用語検査の既定動作、hook、CI、辞書、textlint は変更していない。

## 検証結果

警告数は、架空の対象文書のファイル名と行番号がある診断の数。

| 入力 | cspell | JS 用語検査 | Sudachi 用語検査 |
| --- | ---: | ---: | ---: |
| 承認済みの独立した直接引用だけ | 終了値 1 → 0 | 終了値 1 → 0 | 終了値 1 → 0 |
| 同じ語が地の文・別の引用にもある | 5 → 4 件 | 7 → 5 件 | 7 → 5 件 |
| 合成資料と一致する引用と地の文が、表の同じ行の別のセルにある | 2 → 2 件 | 2 → 2 件 | 2 → 2 件 |
| Duck 固定資料の 2 件を写した表に、引用外の未登録語を加える | 各行の地の文 1 件を維持 | 同左 | 同左 |

混在例では、承認のある 5 行目の引用本文だけを除外した。すべての検査で 1・7・9 行目の同語は元と同じ位置に残る。LF／CRLF は診断が完全一致した。承認が失効した場合と照合元が渡されなかった場合は、同じ入力に対する 3 検査器の標準出力・標準エラー・終了値をすべて保持した。表の引用はまだ例外対象外なので、同じ行の地の文を巻き込まずに両セルの診断を残す。

## Duck の固定出典

- [用語整理前の Duck 原記録（12〜13 行）](https://github.com/ibis-ssl/Duck/blob/f5482ab85d49832a21ef6029d6aa3354f6c7c4f4/feedback-points/feedback-points.md#L12-L13)
- [訂正時の照合記録](https://github.com/ibis-ssl/Duck/blob/982c760b3c7ac8722669a4b1de05fcce704ebbb0/reports/diagnostics/wording-occurrence-audit-20260916/quotation-preservation.json)

手元に用意した 2 ファイルの SHA-256 を固定値と照合してから、FP-001／002 の原文が訂正記録とそれぞれ一致することを確認した。利用者の指示であることは記録にあるが、宛先は記載されていない。本文に登場する人を宛先と見なさず、どちらの例外申告も `missing-approval`、除外範囲なしとなる。検査の再現にはこの 2 引用を含む小さな表を一時的に組み立て、診断の完全一致を確認した。実際の Duck の文書や設定は変更していない。引用本文はログにも書き出していない。

## 再実行

Linux、Node.js 24.24.0、cspell 9.8.0、yaml 2.9.0、`@textlint/markdown-to-ast` 15.7.0、Python 3.12.16、SudachiPy 0.6.11、sudachidict_core 20260428、PyYAML 6.0.3。依存を用意し、`NODE_PATH` に Node の依存先を設定する。次のファイル名は、上記の固定資料を手元に保存した名前。検証中には出典も追加依存も取得しない。

```sh
unshare -Urn node scripts/verify-markdown-quote.js
unshare -Urn node scripts/verify-markdown-quote.js --duck-fixed duck-source.md duck-preservation.json
```

両コマンドをネットワークから分離して実行し、終了値 0、標準エラーなしを確認した。第 2 コマンドの[標準出力](markdown-quote-fixed-source-20261218.json)では、実資料の箇所と判定だけを記録している。第 1 コマンドの標準出力との差は `duckFixed` 項目だけ。固定資料がない場合は `cannot read fixed record (ENOENT)`、別のファイルを渡した場合は `SHA-256 mismatch` を標準エラーに出し、いずれも終了値 1、標準出力なしだった。

既存の対象選択と 3 検査器のファイルは、調査時点の main `111e17ce1c228147b7f8e13699fb5742227c520a` とこの候補で同一。JS の構文、Git 差分、Skill 構造検査、配布用 ZIP の生成・整合検査もローカルで確認した。実運用の承認元や失効検出、表内引用の除外、Windows、本番の検査経路への組み込みは検証していない。これは #86 全体の完了や main へのマージ判定ではない。
