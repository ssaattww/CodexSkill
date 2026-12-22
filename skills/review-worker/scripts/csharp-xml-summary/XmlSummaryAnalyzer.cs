using System.Collections.Immutable;
using System.Xml;
using System.Xml.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Text;

namespace CodexSkill.CSharpXmlSummary;

/// <summary>人が記述した型とメンバーに、内容のある XML 要約が付いていることを確認します。</summary>
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class XmlSummaryAnalyzer : DiagnosticAnalyzer
{
    private static readonly DiagnosticDescriptor MissingSummary = new(
        "KCS0043",
        "XML 要約がありません",
        "'{0}' の宣言に内容のある XML <summary> を追加してください",
        "Documentation",
        DiagnosticSeverity.Error,
        isEnabledByDefault: true,
        customTags: WellKnownDiagnosticTags.NotConfigurable);

    /// <summary>検査が出力する診断を返します。</summary>
    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [MissingSummary];

    /// <summary>アクセス修飾子を問わず、対象の宣言が解析されるときに要約を確認します。</summary>
    public override void Initialize(AnalysisContext context)
    {
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.EnableConcurrentExecution();
        context.RegisterSemanticModelAction(CheckDeclarations);
    }

    /// <summary>対象の構文木を一度だけ読み、要約がない宣言の識別子を診断位置にします。</summary>
    private static void CheckDeclarations(SemanticModelAnalysisContext context)
    {
        var model = context.SemanticModel;
        var sourceTree = model.SyntaxTree;
        var tree = sourceTree;
        var options = (CSharpParseOptions)tree.Options;
        // XML ファイルを生成しないプロジェクトでも、文書コメントを構文として確認します。
        if (options.DocumentationMode == DocumentationMode.None)
        {
            tree = CSharpSyntaxTree.ParseText(tree.GetText(context.CancellationToken),
                options.WithDocumentationMode(DocumentationMode.Diagnose), tree.FilePath, context.CancellationToken);
            model = model.Compilation.ReplaceSyntaxTree(sourceTree, tree).GetSemanticModel(tree);
        }

        foreach (var node in tree.GetRoot(context.CancellationToken).DescendantNodes())
        {
            context.CancellationToken.ThrowIfCancellationRequested();
            var identifier = node switch
            {
                ClassDeclarationSyntax declaration => declaration.Identifier,
                RecordDeclarationSyntax declaration when declaration.IsKind(SyntaxKind.RecordDeclaration) => declaration.Identifier,
                MethodDeclarationSyntax declaration => declaration.Identifier,
                PropertyDeclarationSyntax declaration => declaration.Identifier,
                _ => default,
            };

            if (identifier.RawKind != 0 && !identifier.IsMissing && !HasSummary(model, node, context.CancellationToken))
                context.ReportDiagnostic(Diagnostic.Create(MissingSummary,
                    Location.Create(sourceTree, identifier.Span), identifier.ValueText));
        }
    }

    /// <summary>コンパイラが宣言に結び付け、外部文書を展開した後の要約を調べます。</summary>
    private static bool HasSummary(SemanticModel model, SyntaxNode declaration, CancellationToken token)
    {
        if (!declaration.GetLeadingTrivia().Any(trivia => trivia.GetStructure() is DocumentationCommentTriviaSyntax))
            return false;
        var symbol = model.GetDeclaredSymbol(declaration, token);
        if (symbol is not null && declaration is MemberDeclarationSyntax member && member.Modifiers.Any(SyntaxKind.PartialKeyword))
            symbol = WithoutOtherPartsDocumentation(model, declaration, symbol, token);
        if (symbol is null)
            return false;
        var xml = symbol.GetDocumentationCommentXml(expandIncludes: true, cancellationToken: token);
        if (string.IsNullOrWhiteSpace(xml))
            return false;
        try
        {
            return XDocument.Parse(xml).Root?.Elements("summary").Any(summary =>
                !string.IsNullOrWhiteSpace(summary.Value) || summary.Descendants().Any(IsReference)) == true;
        }
        catch (XmlException)
        {
            // 不正な文書では、コンパイラが member 要素の代わりに警告コメントだけを返す場合があります。
            return false;
        }
    }

    /// <summary>別の部分宣言の要約で現在の宣言が合格しないように、その文書だけを解析用コピーで除きます。</summary>
    private static ISymbol? WithoutOtherPartsDocumentation(
        SemanticModel model, SyntaxNode declaration, ISymbol symbol, CancellationToken token)
    {
        var counterpart = symbol switch
        {
            IMethodSymbol method => (ISymbol?)(method.PartialDefinitionPart ?? method.PartialImplementationPart),
            IPropertySymbol property => property.PartialDefinitionPart ?? property.PartialImplementationPart,
            _ => null
        };
        var references = symbol.DeclaringSyntaxReferences.Concat(counterpart?.DeclaringSyntaxReferences ?? []);
        var compilation = model.Compilation;
        var current = declaration.SyntaxTree;
        foreach (var group in references.Where(r => r.SyntaxTree != declaration.SyntaxTree || r.Span != declaration.Span)
                     .GroupBy(r => r.SyntaxTree))
        {
            var original = group.Key;
            var changes = group.SelectMany(r => r.GetSyntax(token).GetLeadingTrivia())
                .Where(t => t.GetStructure() is DocumentationCommentTriviaSyntax)
                .Select(t => new TextChange(t.FullSpan,
                    string.Concat(t.ToFullString().Select(c => c is '\r' or '\n' ? c : ' ')))).ToArray();
            if (changes.Length == 0) continue;
            var edited = original.WithChangedText(original.GetText(token).WithChanges(changes));
            compilation = compilation.ReplaceSyntaxTree(original, edited);
            if (current == original) current = edited;
        }
        if (compilation == model.Compilation) return symbol;
        // 置換は同じ長さで改行も保持するため、宣言の位置は変わりません。
        return compilation.GetSemanticModel(current).GetDeclaredSymbol(current.GetRoot(token).FindNode(declaration.Span), token);
    }

    /// <summary>空要素・開始終了タグの表記差を無視し、表示内容を持つ参照だけを受理します。</summary>
    private static bool IsReference(XElement element)
    {
        if (element.Name == "paramref" || element.Name == "typeparamref")
            return !string.IsNullOrWhiteSpace((string?)element.Attribute("name"));
        if (element.Name != "see" && element.Name != "seealso")
            return false;
        var cref = (string?)element.Attribute("cref");
        var keyword = (string?)element.Attribute("langword");
        return (!string.IsNullOrWhiteSpace(cref) && !cref.StartsWith("!:", StringComparison.Ordinal)) ||
            !string.IsNullOrWhiteSpace((string?)element.Attribute("href")) ||
            (!string.IsNullOrWhiteSpace(keyword) && (SyntaxFacts.GetKeywordKind(keyword) != SyntaxKind.None ||
                SyntaxFacts.GetContextualKeywordKind(keyword) != SyntaxKind.None));
    }
}
