# 共通の全体図から Tracker.Core の詳細を読む

## 読み始める場所

Duck [PR #192][pr] が取り込まれた版を題材にする。[全体設計の実装方針][plan]で[全体図][overview]を読み、[詳細設計の目次][toc]から知りたい処理の文書を選ぶ。

全体図は、両ホストからの入力、追跡の更新、結果の反映、保持・配信・通知のつながりを示す。全体図の青い箱は Core の処理を表す。詳細文書では、概要の直後に同じ位置関係の図を置き、青い枠でその文書の担当を示す。

## 詳細文書を読み比べる

| 知りたいこと | 詳細文書と対応範囲図 | 全体図での位置と前後の処理 |
| --- | --- | --- |
| 観測を統合し、位置や速度をどう推定するか | [ロボット・ボールの追跡とカメラ統合][estimation]・[対応範囲図][estimation-scope] | 「追跡を更新」を強調する。「受信済み入力を渡す」から検出情報を受け取り、確定状態と派生イベントを「イベント順に結果を反映」へ渡す。 |
| 検出情報をどこで受け取り、結果がどこへ届くか | [入力・出力と通信経路][io]・[対応範囲図][io-scope] | 両ホストと「受信済み入力を渡す」、更新後の保持・公式形式の配信・登録先への通知を強調する。「追跡を更新」と「イベント順に結果を反映」も同じ位置に残るため、対象間のつながりを追える。 |

二つの詳細図で処理名、並び、矢印を照合すると、**共通の全体像はそのままに、詳しく扱う範囲だけが変わる**ことが分かる。処理の位置が分からなくなったら、各詳細の冒頭にある全体設計へのリンクから目次に戻る。

[pr]: https://github.com/ibis-ssl/Duck/pull/192
[plan]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/tracker-architecture-plan.md#L34-L40
[toc]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/tracker-architecture-plan.md#L42-L52
[overview]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/Figures/tracker-core-overview.dio.svg
[estimation]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/Details/tracker-architecture-estimation.md#L5-L11
[estimation-scope]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/Figures/tracker-architecture-estimation-scope.dio.svg
[io]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/Details/tracker-architecture-io.md#L5-L11
[io-scope]: https://github.com/ibis-ssl/Duck/blob/8d2b383b8ff1cad8ff981b624f861c2dd6588005/Tracker/Design/Core/Figures/tracker-architecture-io-scope.dio.svg
