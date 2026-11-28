# README Writing Guide

Keep a README short enough to serve as a quick entry point. Move detailed design and operating procedures to their own documents and link to them.

## Root README

Briefly describe what the repository can do, its prerequisites, and the shortest command to run it. Link to the overall design and each project README. State where to run the command.

## Project README

Describe the project's role in one sentence, then include a minimal usage example and a link to its individual design. Resolve relative links from the README's own location. Use tables only to compare conditions or outcomes; keep ordinary procedures and usage examples in short code blocks.

## Examples

The names and values below are fictional. Run the root command from the repository root.

````markdown
# Acme Session Tools
Records and replays operator sessions.
Requires .NET 10 SDK.
Run from repository root:

```sh
dotnet run --project src/Acme.Capture/Acme.Capture.csproj -- --output artifacts/demo.json
```

[Overall design][overall-design] · [Capture][capture] · [Replay][replay]

[overall-design]: docs/basic-design.md
[capture]: src/Acme.Capture/README.md
[replay]: src/Acme.Replay/README.md
````

Run the project command from the repository root. The design link is relative to `src/Acme.Capture/README.md` and points to `src/Acme.Capture/docs/design.md`.

````markdown
# Acme.Capture
Records the sample session to `artifacts/demo.json`.
Run from repository root:

```sh
dotnet run --project src/Acme.Capture/Acme.Capture.csproj -- --output artifacts/demo.json
```

[Capture design][capture-design]

[capture-design]: docs/design.md
````
