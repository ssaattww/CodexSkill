using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Text;

/// <summary>追跡済みの旧ソースと比較し、宣言のヘッダーまたはXMLコメントが変わった位置を返します。</summary>
internal sealed class ChangeScope
{
    private readonly record struct DeclarationShape(string Owner, int Kind, string Header, string Documentation,
        bool PartialAccessorImplementation);

    private static readonly StringComparer Paths = OperatingSystem.IsWindows()
        ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
    private readonly Dictionary<string, HashSet<DeclarationShape>> previous = new(Paths);

    /// <summary>基点側の宣言を、今回ビルドしているソースと同じ構文条件で読みます。</summary>
    /// <param name="compilation">今回のコンパイルです。</param>
    /// <param name="inputs">コンパイラに渡された追加ファイルです。</param>
    /// <param name="manifest">変更ファイルと基点側のソースを対応づけた一覧のパスです。</param>
    /// <param name="cancellationToken">中止通知です。</param>
    /// <returns>変更ファイルの基点側契約です。</returns>
    public static ChangeScope Read(Compilation compilation, ImmutableArray<AdditionalText> inputs,
        string manifest, CancellationToken cancellationToken)
    {
        var scope = new ChangeScope();
        if (inputs.FirstOrDefault(file => Paths.Equals(file.Path, manifest))?.GetText(cancellationToken) is not {} text)
            return scope;
        var current = compilation.SyntaxTrees.GroupBy(tree => tree.FilePath, Paths)
            .ToDictionary(group => group.Key, group => group.First(), Paths);
        foreach (var line in text.Lines) {
            var cells = line.ToString().Split('\t');
            if (cells.Length != 2 || !current.TryGetValue(cells[0], out var tree)) continue;
            if (cells[1].Length == 0) {
                scope.previous[cells[0]] = [];
                continue;
            }
            using var bytes = new MemoryStream(Convert.FromBase64String(cells[1]), writable: false);
            var oldText = SourceText.From(bytes);
            var oldRoot = CSharpSyntaxTree.ParseText(oldText, (CSharpParseOptions)tree.Options,
                cancellationToken: cancellationToken).GetRoot(cancellationToken);
            scope.previous[cells[0]] = oldRoot.DescendantNodes()
                .Where(node => node is BaseTypeDeclarationSyntax or DelegateDeclarationSyntax or
                    BaseMethodDeclarationSyntax or PropertyDeclarationSyntax or IndexerDeclarationSyntax or
                    EventDeclarationSyntax or EventFieldDeclarationSyntax)
                .Select(Shape).ToHashSet();
        }
        return scope;
    }

    /// <summary>基点に同じヘッダーとXMLコメントがない宣言を見つけます。</summary>
    /// <param name="symbol">確認する公開宣言です。</param>
    /// <param name="cancellationToken">中止通知です。</param>
    /// <returns>変更された宣言の位置。対象でなければ <see langword="null"/>。</returns>
    public Location? FindChangedDeclaration(ISymbol symbol, CancellationToken cancellationToken)
    {
        foreach (var reference in symbol.DeclaringSyntaxReferences) {
            if (!previous.TryGetValue(reference.SyntaxTree.FilePath, out var baseline)) continue;
            var declaration = reference.GetSyntax(cancellationToken);
            if (declaration is VariableDeclaratorSyntax { Parent.Parent: EventFieldDeclarationSyntax eventField })
                declaration = eventField;
            if (baseline.Contains(Shape(declaration))) continue;
            return symbol.Locations.FirstOrDefault(l => l.SourceTree == reference.SyntaxTree &&
                declaration.Span.Contains(l.SourceSpan)) ?? declaration.GetLocation();
        }
        return null;
    }

    private static DeclarationShape Shape(SyntaxNode node)
    {
        var ancestors = node.Ancestors().Reverse().ToArray();
        var namespaceName = string.Join(".", ancestors.OfType<BaseNamespaceDeclarationSyntax>()
            .Select(ns => string.Concat(ns.Name.DescendantTokens().Select(token => token.ValueText))));
        var containingTypes = string.Concat(ancestors.OfType<TypeDeclarationSyntax>()
            .Select(type => Token(type.Identifier) + ":" + (type.TypeParameterList?.Parameters.Count ?? 0) + ";"));
        var owner = namespaceName + ";" + containingTypes;
        var boundary = node switch {
            BaseTypeDeclarationSyntax t => t.OpenBraceToken,
            BaseMethodDeclarationSyntax m => m.Body?.OpenBraceToken ?? m.ExpressionBody?.ArrowToken ?? default,
            PropertyDeclarationSyntax p => p.AccessorList?.OpenBraceToken ?? p.ExpressionBody?.ArrowToken ?? default,
            IndexerDeclarationSyntax i => i.AccessorList?.OpenBraceToken ?? i.ExpressionBody?.ArrowToken ?? default,
            EventDeclarationSyntax e => e.AccessorList?.OpenBraceToken ?? default,
            _ => default
        };
        var header = Tokens(node.DescendantTokens().TakeWhile(token =>
            boundary.RawKind == 0 || boundary.IsMissing || token.SpanStart < boundary.SpanStart));
        var documentation = string.Concat(node.GetLeadingTrivia()
            .Where(t => t.GetStructure() is DocumentationCommentTriviaSyntax)
            .Select(t => t.ToFullString().ReplaceLineEndings("\n")));
        var partialAccessorImplementation = node is BasePropertyDeclarationSyntax property &&
            property.Modifiers.Any(SyntaxKind.PartialKeyword) &&
            (boundary.IsKind(SyntaxKind.EqualsGreaterThanToken) ||
                property.AccessorList?.Accessors.Any(a => a.Body != null || a.ExpressionBody != null) == true);
        return new(owner, node.RawKind, header, documentation, partialAccessorImplementation);
    }

    private static string Tokens(IEnumerable<SyntaxToken> tokens) => string.Concat(tokens.Select(Token));
    private static string Token(SyntaxToken token) => token.Text.Length + ":" + token.Text;
}
