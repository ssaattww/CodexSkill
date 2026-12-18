# 公開 C# API の XML 検査を試す

[Issue #148](https://github.com/ssaattww/CodexSkill/issues/148) の既定OFFの試行です。親 [#42](https://github.com/ssaattww/CodexSkill/issues/42) の全面適用、既存の検査・CI・配布の変更はしません。

## 起動する

Linux、Git、.NET 10 SDK を使います。利用側リポジトリで依存関係を復元した上で、**1つの製品プロジェクト**と、比較する基底のコミットを指定します。

```sh
dotnet restore ./src/Target/Target.csproj
bash /path/to/CodexSkill/scripts/csharp-xml-contract-pilot/run.sh \
  --enable ./src/Target/Target.csproj <基底コミット>
```

`--enable` がなければビルドしません。起動は比較基点と作業ツリーの追跡済み C# ファイルの差分を使い、未追跡の新規ファイルは対象にしません。リポジトリの設定ファイルは書き換えません。ビルド出力は通常の `obj`／`bin` に生成されます。

すでに XML 文書を生成するプロジェクトを推奨します。生成していないプロジェクトは、元の資料や警告の出方を勝手に変えないよう停止します。**隔離コピーに限り**、末尾に `--generate-xml` を足して指定プロジェクトの今回のビルドだけ XML を出せます。この場合は SDK 自身の XML 警告も出ることがあります。自前の MSBuild 追加インポートがある場合は上書きしません。

## 対象と結果

| 対象 | 判定 |
|---|---|
| XMLコメント、属性、宣言のヘッダーに差分のある、外部に公開された宣言 | `param`、`typeparam`、`returns`、`value` の適用欄を確認 |
| 未変更の宣言、別プロジェクト、`IsTestProject=true`、生成コード | 対象外 |
| `KCS0042`：説明の確定不足 | この試行でエラーにする |
| `KCS0042D`：外部XMLなどを解決できない | 情報診断。これだけでは止めない |

行の差分を使うので、署名と本文を同じ行に書いている場合は行内を区別できません。削除のみの差分は、削除位置の前後が同じ宣言のヘッダーか XML コメントに属するときだけ扱います。通常のメソッド本文だけの差分では、既存の宣言を検査対象にしません。

保留も確認するには、既存ディレクトリの新しいファイルを `KCS_XML_PILOT_SARIF` に指定します。既存の結果ファイルやプロジェクトの出力設定は上書きしません。

```sh
KCS_XML_PILOT_SARIF=/tmp/contract-pilot.sarif \
  bash /path/to/CodexSkill/scripts/csharp-xml-contract-pilot/run.sh \
  --enable ./src/Target/Target.csproj <基底コミット>
```

## 根拠と範囲

V6 の継承・先頭欄・解決保留を判定する本体は維持しています。追加したのは起動時の選択、差分に該当する宣言の位置決めと一時試行の配線です。同名タグの後ろだけが埋まっている例は、SDKが使う先頭の欄で判定します。

Linux・SDK 10.0.405で、通常のC#プロジェクト、テスト、プロジェクト参照、固定版Duckの診断ライブラリを隔離比較しました。文書なし、非公開 API、日本語、本文の意味の正誤、Windows／IDE、任意の DocFX 処理、リポジトリ全体への適用は範囲外です。
