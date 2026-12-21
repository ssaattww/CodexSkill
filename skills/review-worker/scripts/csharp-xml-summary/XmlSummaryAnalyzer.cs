using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;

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
        context.RegisterSyntaxTreeAction(CheckDeclarations);
    }

    /// <summary>対象の構文木を一度だけ読み、要約がない宣言の識別子を診断位置にします。</summary>
    private static void CheckDeclarations(SyntaxTreeAnalysisContext context)
    {
        var tree = context.Tree;
        var options = (CSharpParseOptions)tree.Options;
        // XML ファイルを生成しないプロジェクトでも、文書コメントを構文として確認します。
        if (options.DocumentationMode != DocumentationMode.Diagnose)
            tree = CSharpSyntaxTree.ParseText(tree.GetText(context.CancellationToken),
                options.WithDocumentationMode(DocumentationMode.Diagnose), tree.FilePath, context.CancellationToken);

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

            if (identifier.RawKind != 0 && !identifier.IsMissing && !HasSummary(node))
                context.ReportDiagnostic(Diagnostic.Create(MissingSummary,
                    Location.Create(context.Tree, identifier.Span), identifier.ValueText));
        }
    }

    /// <summary>宣言直前の文書コメントから、最上位にある空でない要約だけを受け入れます。</summary>
    private static bool HasSummary(SyntaxNode declaration)
    {
        foreach (var trivia in declaration.GetLeadingTrivia().Reverse())
        {
            if (trivia.GetStructure() is DocumentationCommentTriviaSyntax documentation)
                return documentation.Content.OfType<XmlElementSyntax>().Any(IsNonEmptySummary);

            // 空白以外が文書コメントと宣言の間にあれば、宣言の要約として使いません。
            if (!trivia.IsKind(SyntaxKind.WhitespaceTrivia) && !trivia.IsKind(SyntaxKind.EndOfLineTrivia))
                return false;
        }

        return false;
    }

    /// <summary>空白とタグの外の説明だけを持つ宣言は、要約のある宣言として扱いません。</summary>
    private static bool IsNonEmptySummary(XmlElementSyntax element) =>
        element.StartTag.Name.ToString() == "summary" &&
        !element.ContainsDiagnostics &&
        element.Content.Any(HasDocumentationContent);

    /// <summary>空白、空要素、コメントではなく、記述または有効な参照があるかを調べます。</summary>
    private static bool HasDocumentationContent(XmlNodeSyntax node) => node switch
    {
        XmlTextSyntax text => text.TextTokens.Any(token => !string.IsNullOrWhiteSpace(token.ValueText)),
        XmlCDataSectionSyntax cdata => cdata.TextTokens.Any(token => !string.IsNullOrWhiteSpace(token.ValueText)),
        XmlElementSyntax element => element.Content.Any(HasDocumentationContent),
        XmlEmptyElementSyntax element => element.Attributes.Any(attribute =>
            attribute is XmlCrefAttributeSyntax or XmlNameAttributeSyntax && !attribute.ContainsDiagnostics),
        _ => false,
    };
}
