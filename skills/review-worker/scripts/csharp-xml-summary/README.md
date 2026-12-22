# C# XML summary lint

Use this compiler analyzer to check the C# declarations described in the
[source documentation policy](../../references/source-documentation-policy.md).
It checks classes (including record classes), methods, and properties,
including private declarations, in the C# project being built. It reports a
missing or empty XML summary as compiler error `KCS0043`. It ignores generated
C# source and does not determine the language or adequacy of the summary.
Other XML tags remain the responsibility of the project and the reviewer.

Projects marked `IsTestProject=true` skip the analyzer and its checks; the
reviewer still applies the test documentation rules. A production build fails if
the configured file is not the built analyzer assembly or if the compiler reports an
analyzer load or execution failure.

Leave analyzer failure diagnostics
enabled in lint builds. The import rejects `WarningLevel=0` and failure codes
in `NoWarn` or `WarningsNotAsErrors` without changing ordinary warning settings.

## Verify a project

Use the same .NET 10 SDK to build the analyzer and the project. Provide
absolute paths for `<lint>` (this directory), `<out>` (outside the Skill
directory), and the paths passed to MSBuild. This example uses the
default Debug configuration for the analyzer:

```sh
dotnet build "<lint>/CodexSkill.CSharpXmlSummary.csproj" --artifacts-path "<out>"
dotnet build "<target.csproj>" -t:Rebuild \
  "-p:CustomAfterMicrosoftCommonTargets=<lint>/CSharpXmlSummary.targets" \
  "-p:CodexSkillXmlSummaryAnalyzer=<out>/bin/CodexSkill.CSharpXmlSummary/debug/CodexSkill.CSharpXmlSummary.dll"
```

If the project already uses `CustomAfterMicrosoftCommonTargets`, do not
replace its hook. Set `CodexSkillXmlSummaryAnalyzer` and import
`CSharpXmlSummary.targets` from the project's own `Directory.Build.targets`
or existing hook. Use the same import in the project's regular lint build to
keep the check enabled. Do not disable the compiler or build analyzers.
