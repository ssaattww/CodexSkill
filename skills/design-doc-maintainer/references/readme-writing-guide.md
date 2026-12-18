# README Writing Guide

Keep a README short enough to serve as a quick entry point. Move detailed design and operating procedures to their own documents and link to them.

The language of this guidance does not determine the language of the README. Write the README, including its headings, prose, and link labels, according to the target repository's language policy.

## Root README

Briefly describe what the repository can do, its prerequisites, and the shortest command to run it. Link to the overall design and each project README. State where to run the command.

## Project README

Describe the project's role in one sentence, then include a minimal usage example and a link to its individual design. Resolve relative links from the README's own location. Use tables only to compare conditions or outcomes; keep ordinary procedures and usage examples in short code blocks.

## Examples

The Japanese README examples below are illustrative; adapt their language to the target repository. The names and values are fictional. Run the root command from the repository root.

````markdown
# Acme Session Tools
操作セッションを記録・再生するツールです。
.NET 10 SDK が必要です。
リポジトリのルートで実行します。

```sh
dotnet run --project src/Acme.Capture/Acme.Capture.csproj -- --output artifacts/demo.json
```

[全体設計][overall-design] · [記録][capture] · [再生][replay]

[overall-design]: docs/basic-design.md
[capture]: src/Acme.Capture/README.md
[replay]: src/Acme.Replay/README.md
````

Run the project command from the repository root. The design link is relative to `src/Acme.Capture/README.md` and points to `src/Acme.Capture/docs/design.md`.

````markdown
# Acme.Capture
サンプルセッションを `artifacts/demo.json` に記録します。
リポジトリのルートで実行します。

```sh
dotnet run --project src/Acme.Capture/Acme.Capture.csproj -- --output artifacts/demo.json
```

[記録機能の設計][capture-design]

[capture-design]: docs/design.md
````
