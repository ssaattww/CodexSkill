# 設計書の題名

## 目的・概要

対象と、読者がこの設計で分かることを書く。

## 全体の中の位置

概要の直後に全体図を置き、担当範囲と前後の処理を示す。詳細書で共通の全体図を使う場合は、処理名・順序・処理 ID をそろえる。

## 実装詳細

入力、処理や条件、出力を示す。設定や選定がある場合は、設定値の意味・適用条件・採用値と、採否の理由を記す。実装に対応する図は、下の関数対応例を参照する。

## 制限事項

設計上の制限と、再現に必要な OS・構成・版をまとめる。個別の PC 名と非公開の Todo リンクは省く。

## 受け入れ条件・テスト計画

条件、確認方法、期待結果を対応づける。実測結果は検証レポートへ置く。

## 記入例

- [設定合成の入出力と選定理由](examples/configuration-composition.md)
- 試合録画の共通図から追う詳細設計。 [録画の確定](examples/match-recording-finalization.md)、[通常再生と再計算](examples/match-recording-replay.md)
- [Aspire 自動試験の全体図・詳細図・確認条件](examples/aspire-acceptance.md)

### 図と実装関数の対応

実装に対応する図には、図と同じ処理名・実在する関数名を直下の表に記す。定義や概念ブロックの扱いは[図と実装の対応規定](../SKILL.md#trace-processing-blocks-to-implementation)を参照する。

![検証処理と実装関数の対応（記入例）](design-document-function-mapping.dio.svg)

| 処理名 | 関数名 | 短い説明 |
| --- | --- | --- |
| 検証項目 | —（概念） | 検証対象を示す入力の概念。 |
| 検証を実行 | [`run_step`](https://github.com/ssaattww/CodexSkill/blob/c0b9801abc69da1c86a2fb0e0d7fa53da70154d3/scripts/run_validation.py#L47-L48) | 1 件の検証を実行し、結果と診断を記録する。 |
| 結果を保存 | [`save_results`](https://github.com/ssaattww/CodexSkill/blob/c0b9801abc69da1c86a2fb0e0d7fa53da70154d3/scripts/run_validation.py#L75) | 集計結果を JSON と XML に保存する。 |

この例の呼び出し順は[固定コミットの検証ループ](https://github.com/ssaattww/CodexSkill/blob/c0b9801abc69da1c86a2fb0e0d7fa53da70154d3/scripts/run_validation.py#L124-L130)に基づく。
