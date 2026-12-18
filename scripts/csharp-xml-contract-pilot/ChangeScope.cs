using System.Collections.Immutable;
using System.Globalization;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Text;

/// <summary>追跡された差分を、宣言に属する範囲へ対応させます。</summary>
internal sealed class ChangeScope
{
    private readonly record struct Hunk(int Start, int Count);
    private readonly record struct Lines(int Start, int End)
    {
        public bool Contains(int line) => line >= Start && line <= End;
    }

    private static readonly StringComparer Paths = OperatingSystem.IsWindows()
        ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
    private readonly Dictionary<string, List<Hunk>> changes = new(Paths);

    /// <summary>今回の試行が指定した差分範囲だけを読みます。</summary>
    /// <param name="inputs">コンパイラが検査器に渡した追加ファイルです。</param>
    /// <param name="manifest">この試行が作った差分範囲ファイルの絶対パスです。</param>
    /// <param name="cancellationToken">中止通知です。</param>
    /// <returns>変更箇所を、ファイルと行範囲で保持します。</returns>
    public static ChangeScope Read(ImmutableArray<AdditionalText> inputs, string manifest, CancellationToken cancellationToken)
    {
        var scope = new ChangeScope();
        var text = inputs.FirstOrDefault(f => Paths.Equals(f.Path, manifest))?.GetText(cancellationToken);
        if (text == null) return scope;

        foreach (var line in text.Lines) {
            var cells = line.ToString().Split('\t');
            if (cells.Length != 3 || !Path.IsPathFullyQualified(cells[0]) ||
                !int.TryParse(cells[1], NumberStyles.None, CultureInfo.InvariantCulture, out var start) ||
                !int.TryParse(cells[2], NumberStyles.None, CultureInfo.InvariantCulture, out var count))
                continue;
            if (!scope.changes.TryGetValue(cells[0], out var spans))
                scope.changes[cells[0]] = spans = [];
            spans.Add(new(start, count));
        }

        return scope;
    }

    /// <summary>宣言のヘッダーまたはXMLコメントに変更がある位置を探します。</summary>
    /// <param name="symbol">確認する公開宣言です。</param>
    /// <param name="cancellationToken">中止通知です。</param>
    /// <returns>変更された宣言の位置。対象でなければ <see langword="null"/>。</returns>
    public Location? FindChangedDeclaration(ISymbol symbol, CancellationToken cancellationToken)
    {
        foreach (var reference in symbol.DeclaringSyntaxReferences) {
            if (!changes.TryGetValue(reference.SyntaxTree.FilePath, out var hunks)) continue;
            var declaration = reference.GetSyntax(cancellationToken);
            var text = reference.SyntaxTree.GetText(cancellationToken);
            var ranges = declaration.GetLeadingTrivia()
                .Where(t => t.GetStructure() is DocumentationCommentTriviaSyntax)
                .Select(t => ToLines(text, t.Span))
                .Append(ToLines(text, Header(declaration))).ToArray();

            if (!hunks.Any(h => Intersects(ranges, h))) continue;
            return symbol.Locations.FirstOrDefault(l => l.SourceTree == reference.SyntaxTree &&
                declaration.Span.Contains(l.SourceSpan)) ?? declaration.GetLocation();
        }
        return null;
    }

    private static bool Intersects(Lines[] ranges, Hunk hunk)
    {
        // An empty new-side hunk is a deletion between surviving lines. Both sides
        // must still belong to this declaration; don't attribute the prior member's deletion.
        if (hunk.Count == 0)
            return ranges.Any(r => r.Contains(hunk.Start)) &&
                ranges.Any(r => r.Contains(hunk.Start + 1));
        return ranges.Any(r => r.Start <= (long)hunk.Start + hunk.Count - 1 && hunk.Start <= r.End);
    }

    private static Lines ToLines(SourceText text, TextSpan span) =>
        new(text.Lines.GetLineFromPosition(span.Start).LineNumber + 1,
            text.Lines.GetLineFromPosition(Math.Max(span.Start, span.End - 1)).LineNumber + 1);

    private static TextSpan Header(SyntaxNode node)
    {
        var boundary = node switch {
            TypeDeclarationSyntax t => t.OpenBraceToken,
            BaseMethodDeclarationSyntax m => m.Body?.OpenBraceToken ?? m.ExpressionBody?.ArrowToken ?? default,
            PropertyDeclarationSyntax p => p.AccessorList?.OpenBraceToken ?? p.ExpressionBody?.ArrowToken ?? default,
            IndexerDeclarationSyntax i => i.AccessorList?.OpenBraceToken ?? i.ExpressionBody?.ArrowToken ?? default,
            _ => default
        };
        return TextSpan.FromBounds(node.SpanStart,
            boundary.RawKind == 0 || boundary.IsMissing ? node.Span.End : boundary.SpanStart);
    }
}
