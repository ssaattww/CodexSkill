# 設定合成の記入例

## 目的

共通設定を読み、入口の指定を重ねてサービスの実効設定を作る。設計を説明するための値であり、Duck の製品設定を示す例ではない。

## 入力

`parts/base.yaml` の全文。

```yaml
version: 1
parameters:
  instanceName: { type: string, default: base-worker }
  enabled: { type: bool, default: false }
  port: { type: int, default: 7000 }
  gain: { type: double, default: 0.75 }
instances:
  - name: { parameter: instanceName }
    kind: service
    settings:
      port: { parameter: port }
      enabled: { parameter: enabled }
      gain: { parameter: gain }
```

`entry.yaml` の全文。この例では呼び出し元から引数を渡さない。

```yaml
version: 1
parameters:
  instanceName: { type: string, default: worker }
  enabled: { type: bool, default: true }
  port: { type: int, default: 8001 }
  gain: { type: double, default: 1.5 }
includes:
  - file: parts/base.yaml
    when: 'enabled && port >= 8000'
    args:
      instanceName: { parameter: instanceName }
      port: { parameter: port }
instances:
  - name: { parameter: instanceName }
    kind: service
    settings:
      port: 9000
      gain: { parameter: gain }
```

## 適用順

![設定の読込から利用側の検証と起動先の選択まで](configuration-composition-startup.dio.svg)

共通の合成と利用側の検証、起動先の分岐を示す概念図。図と設定例の書き方は[設計書の共通規定](../../SKILL.md#design-document-content)を参照する。

1. 入口の既定値で条件を評価する。入口の `enabled` は `true`、`port` は `8001` なので、共通設定を取り込む。
2. 入口が明示した名前とポートを共通設定に渡す。共通設定から `worker` の `port: 8001`、`enabled: false`、`gain: 0.75` が得られる。
3. 同じ名前・種別のサービスに入口の値を重ねる。合成結果を利用側で検証してから、本番の単体起動または開発用 AppHost の起動に渡す。合成か検証に失敗した場合は起動を止める。

| 項目 | 意味 | 適用条件 | 採用値 |
| --- | --- | --- | --- |
| `name` | サービスの識別名 | 共通設定に入口の名前を明示して渡す | `worker` |
| `kind` | サービスの種別 | 子と入口の名前・種別が一致すると項目単位で合成 | `service` |
| `port` | 通信に使うポート番号 | 同じ項目は後の値で上書き | `9000` |
| `enabled` | サービスの有効・無効 | 入口の条件用引数は子へ渡さず、入口の設定項目でも上書きしない | `false` |
| `gain` | 値に掛ける倍率 | 入口の設定項目が入口の引数を参照して上書き | `1.5` |

## 出力

説明用に表した合成結果の全文。

```yaml
instances:
  - name: worker
    kind: service
    settings:
      port: 9000
      enabled: false
      gain: 1.5
```

対照として、入口の `parameters.enabled.default` だけを `false` に変えると、共通設定を開かない。出力に残る設定は `port: 9000` と `gain: 1.5` の二つになる。

## 依存の選定

YAML 読込には YamlDotNet を採用する。文書を解析し、読み込んだ項目の型と出典を確認するためである。CEL は取込条件を評価する別の役割である。

| CEL 評価器の候補 | 判断材料 |
| --- | --- |
| Celly | 式木へ変換せず評価できる点から契約試験で先に試した。 |
| CelDotNet | 式木を使う候補。同じ条件での検証結果はない。 |

CEL 評価器は未決。同じ入力と境界値での評価結果、取消、上限超過の扱いを両候補で確認してから判断する。[題材の固定版](https://github.com/ibis-ssl/Duck/blob/3d5de7a1a8e6d4f955086e80cd8ad8a45e2d853b/Configuration/Design/configuration-composition-design.md#L407-L431)

## 読みにくい例との比較

入口の `port: 9000` だけを掲載すると、`enabled` が誰に由来し、条件が偽のとき何が残るかを追えない。上の全文と表を読むと、同じ名前の引数と設定項目の役割を区別できる。
