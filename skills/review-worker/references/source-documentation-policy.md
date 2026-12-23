# Source Documentation Policy

Open this when a review must check XML documentation, test documentation, or
inline comments.

This reference defines documentation rules the reviewer should apply. It does
not replace repository-specific design documents; when a design document gives a
stricter rule, use the design document as the source of truth.

## C# XML Documentation Rules

Write a Japanese XML `<summary>` for every C# class, method, and property,
regardless of accessibility. Explicitly or implicitly private declarations
need a summary too, including small helpers. Code identifiers and technical
names can stay as written.

Keep XML summaries for the rest of the public, protected, and internal API
surface (including records, interfaces, and enums) and for configuration schema,
DTO, UI state, and serialization schema properties. This rule does not replace
project requirements for additional XML tags.

Describe what a maintainer must preserve, not just what the declaration is
called. For example, the private class, property, and method below each explain
their contract:

```csharp
/// <summary>観測フレームの受理順を管理する処理をまとめます。</summary>
public sealed class FrameTracker
{
    /// <summary>処理済みの観測が再送されても状態を巻き戻さないようにします。</summary>
    private sealed class FrameOrder
    {
        /// <summary>最後に受理した番号です。まだ受理していない場合は -1 です。</summary>
        private long LastAcceptedFrame { get; set; } = -1;

        /// <summary>重複や逆順の観測を拒否し、より新しい番号だけを記録します。</summary>
        private bool TryAccept(long frame)
        {
            if (frame <= LastAcceptedFrame)
                return false;

            LastAcceptedFrame = frame;
            return true;
        }
    }
}
```

A summary such as `フレームを処理します。` is too vague because it does not say
what happens when a frame is repeated.

When a property represents an external setting, include the operational meaning
of null, zero, empty string, units, or default values when that meaning matters.

## Review procedure

Use the base and reviewed source, not only added lines or a public API list.
For each affected C# project, identify new or changed declarations and
declarations whose attached XML documentation changed or disappeared.
Resolve a documentation-only hunk to its declaration in the resulting
source, even when the declaration line itself is unchanged.

Record a required finding with the declaration location when the resulting
source violates the applicable XML documentation rule. A change confined to
private declarations or to XML comments does not waive this check.

Use the [C# XML summary lint](../scripts/csharp-xml-summary/README.md) on the
actual affected production project when a local .NET 10 SDK can build it.
For projects marked `IsTestProject=true`, apply the Test Documentation Rules
below rather than running the analyzer. A missing or empty summary reported on
an affected declaration is a required finding.
Record pre-existing findings elsewhere separately. If the lint cannot run,
record why and still inspect the relevant declarations in the reviewed
source. The lint checks presence and content, not Japanese wording or the
project-specific additional XML tags; reviewers check those separately.

## Test Documentation Rules

Every `[Fact]` and `[Theory]` test method should have an XML summary immediately
above the attribute.

Use this shape:

```csharp
/// <summary>
/// 要求された名前のプロファイルが解決され、調整役を通じて適用されることを確認します。
/// </summary>
[Fact]
public void RequestProfileSwitch_ResolvesNamedProfileAndAppliesItThroughCoordinator()
```

The summary should say what behavior the test proves. It should not merely
repeat the method name with spaces.

A test class summary should name the behavior it covers. A fixture, helper
class, or test double summary should explain what it provides to the tests.

Do not use a normal comment as the primary explanation for a test method.

Avoid:

```csharp
// 存在しないプロファイル名を指定すると解決に失敗します。
[Fact]
public void Resolve_WithMissingActiveProfile_Throws()
```

Prefer:

```csharp
/// <summary>
/// 存在しないプロファイルを解決すると、その名前を含むエラーになることを確認します。
/// </summary>
[Fact]
public void Resolve_WithMissingActiveProfile_Throws()
```

Normal comments inside a test method are acceptable for assertion groups, test
data setup, or local reasoning that is not the method's main contract.

## Inline Comment Rules

Use XML documentation for type, member, and test-method contracts.

Use `//` comments only for local explanations inside a method body.

Good uses of `//`:

- explaining why an order must be preserved
- marking assertion groups
- clarifying non-obvious test data
- documenting an invariant directly next to the code that relies on it

Avoid comments that merely restate the code.

Avoid comments that promise future behavior not implemented by the current code.

If a normal comment sits directly above a type, property, method, `[Fact]`, or
`[Theory]`, convert it to XML documentation unless it is intentionally a local
implementation note.
