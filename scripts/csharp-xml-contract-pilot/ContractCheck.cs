using System.Collections.Immutable;
using System.Xml.Linq;
using System.Xml.XPath;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;
using Slot = (string tag, string? name);

/// <summary>変更した公開宣言のXML契約欄を、明示的な試行時だけ確認します。</summary>
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class ContractCheck : DiagnosticAnalyzer
{
    private static readonly DiagnosticDescriptor Missing = new("KCS0042", "公開契約の XML 要素",
        "{0}: summary だけでは契約を示せません。該当する要素: {1}", "Documentation", DiagnosticSeverity.Warning, true);
    private static readonly DiagnosticDescriptor Deferred = new("KCS0042D", "公開契約の解決保留",
        "{0}: 公開契約の検査を保留しました。理由: {1}", "Documentation", DiagnosticSeverity.Info, true);
    /// <summary>試行で使う診断コードを示します。</summary>
    /// <value>確定不足と、情報として扱う解決保留の診断です。</value>
    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [Missing, Deferred];

    /// <summary>明示設定と差分範囲が与えられた製品プロジェクトの検査を登録します。</summary>
    /// <param name="context">コンパイラが渡す解析設定です。</param>
    public override void Initialize(AnalysisContext context)
    {
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.EnableConcurrentExecution();
        context.RegisterCompilationStartAction(start => {
            var config = start.Options.AnalyzerConfigOptionsProvider.GlobalOptions;
            if (!config.TryGetValue("build_property.KcsXmlPilotEnabled", out var enabled) ||
                !string.Equals(enabled, "true", StringComparison.OrdinalIgnoreCase)) return;
            if (config.TryGetValue("build_property.IsTestProject", out var test) &&
                string.Equals(test, "true", StringComparison.OrdinalIgnoreCase)) return;
            if (!config.TryGetValue("build_property.KcsXmlPilotRanges", out var input)) return;
            var scope = ChangeScope.Read(start.Options.AdditionalFiles, input, start.CancellationToken);
            start.RegisterSymbolAction(ctx => Check(ctx, scope), SymbolKind.NamedType, SymbolKind.Method, SymbolKind.Property);
        });
    }

    private static void Check(SymbolAnalysisContext ctx, ChangeScope scope)
    {
        var s = ctx.Symbol;
        if (s.IsImplicitlyDeclared || s.DeclaredAccessibility != Accessibility.Public ||
            s.DeclaringSyntaxReferences.IsEmpty) return;
        for (var container = s.ContainingType; container != null; container = container.ContainingType)
            if (container.DeclaredAccessibility != Accessibility.Public) return;
        if (s is IMethodSymbol { MethodKind: not (MethodKind.Ordinary or MethodKind.Constructor or MethodKind.UserDefinedOperator or MethodKind.Conversion) }) return;
        // Positional record properties and synthesized type-level constructors belong to the type's XML.
        if (s is IPropertySymbol && s.DeclaringSyntaxReferences.All(r => r.GetSyntax(ctx.CancellationToken) is ParameterSyntax)) return;
        if (s is IMethodSymbol { MethodKind: MethodKind.Constructor } && s.DeclaringSyntaxReferences.All(r => r.GetSyntax(ctx.CancellationToken) is TypeDeclarationSyntax)) return;
        var where = scope.FindChangedDeclaration(s, ctx.CancellationToken);
        if (where == null) return;
        var fields = Fields(s).ToArray();
        if (fields.Length == 0) return;
        var (doc, _) = ReadDoc(s, ctx.CancellationToken);
        // Existing missing-summary/XML rules retain ownership of undocumented members.
        if (doc == null || !(doc.Elements("summary").Any() ||
            doc.Descendants("inheritdoc").Any() || doc.Descendants("include").Any())) return;
        if (AnyMatch(doc, fields)) return;
        var expanded = Expand(s, doc, ctx.Compilation, new(SymbolEqualityComparer.Default), ctx.CancellationToken);
        if (expanded is null || AnyMatch(expanded.Value.Doc, fields)) return;
        var pending = expanded.Value.PendingInFirstSlots;
        if (pending != Pending.None) {
            ctx.ReportDiagnostic(Diagnostic.Create(Deferred, where, s.ToDisplayString(), Describe(pending)));
            return;
        }
        ctx.ReportDiagnostic(Diagnostic.Create(Missing, where, s.ToDisplayString(),
            string.Join(", ", fields.Select(x => x.name is null ? x.tag : x.tag + ":" + x.name))));
    }

    private static IEnumerable<Slot> Fields(ISymbol s)
    {
        if (s is IPropertySymbol p) {
            foreach (var a in p.Parameters) yield return ("param", a.Name);
            yield return ("value", null);
        }
        if (s is IMethodSymbol m) {
            foreach (var a in m.Parameters) yield return ("param", a.Name);
            foreach (var a in m.TypeParameters) yield return ("typeparam", a.Name);
            if (!m.ReturnsVoid && m.MethodKind != MethodKind.Constructor) yield return ("returns", null);
        }
        if (s is INamedTypeSymbol t) {
            foreach (var a in t.TypeParameters) yield return ("typeparam", a.Name);
            var syntax = t.DeclaringSyntaxReferences.Select(r => r.GetSyntax());
            var primary = syntax.OfType<TypeDeclarationSyntax>().Select(d => d.ParameterList)
                .FirstOrDefault(x => x != null);
            if (primary != null) foreach (var a in primary.Parameters) yield return ("param", a.Identifier.ValueText);
            if (t.TypeKind == TypeKind.Delegate && t.DelegateInvokeMethod is {} invoke) {
                foreach (var a in invoke.Parameters) yield return ("param", a.Name);
                if (!invoke.ReturnsVoid) yield return ("returns", null);
            }
        }
    }

    [Flags]
    private enum Pending { None = 0, ExternalXml = 1, Include = 2, UnreadableXml = 4, XPath = 8 }

    private static string Describe(Pending pending)
    {
        var reasons = new List<string>();
        if (pending.HasFlag(Pending.ExternalXml)) reasons.Add("参照アセンブリのXML文書が取得できない");
        if (pending.HasFlag(Pending.Include)) reasons.Add("外部includeは展開対象外");
        if (pending.HasFlag(Pending.UnreadableXml)) reasons.Add("継承元のXML文書を解析できない");
        if (pending.HasFlag(Pending.XPath)) reasons.Add("XPathの選択結果を確定できない");
        return string.Join("、", reasons);
    }

    private static (XElement? Doc, Pending Unknown) ReadDoc(ISymbol s, CancellationToken cancellationToken)
    {
        var xml = s.GetDocumentationCommentXml(expandIncludes:false, cancellationToken:cancellationToken);
        if (string.IsNullOrWhiteSpace(xml))
            return (null, s.Locations.Any(l => l.IsInSource) ? Pending.None : Pending.ExternalXml);
        try { return (XElement.Parse(xml, LoadOptions.PreserveWhitespace), Pending.None); }
        catch (System.Xml.XmlException) { return (null, Pending.UnreadableXml); }
    }

    private static bool IsSlot(XElement e, Slot s) =>
        e.Name == s.tag && (s.name == null || (string?)e.Attribute("name") == s.name);

    // The SDK renders the first returns/value, and the first param/typeparam for a given name.
    private static XElement? FirstSlot(XElement doc, Slot field) =>
        doc.Elements(field.tag).FirstOrDefault(e => IsSlot(e, field));

    private static bool AnyMatch(XElement doc, IEnumerable<Slot> fields) =>
        fields.Any(f => FirstSlot(doc, f) is {} e &&
           (!string.IsNullOrWhiteSpace(e.Value) || e.Descendants().Any(n =>
               (n.Name == "see" && (n.Attribute("cref") != null || n.Attribute("langword") != null || IsLink(n)))
               || ((n.Name == "paramref" || n.Name == "typeparamref") && n.Attribute("name") != null))));

    private static bool IsLink(XElement see) =>
        (string?)see.Attribute("href") is {} url && !string.IsNullOrWhiteSpace(url) &&
        Uri.TryCreate(url, UriKind.RelativeOrAbsolute, out _);

    private readonly record struct Binding(Slot Local, Slot Donor);
    private readonly record struct Expansion(XElement Doc, Pending PendingInFirstSlots,
        Pending PendingInAnySlot, Pending PendingAnywhere);
    private readonly record struct Selection(XNode[] Nodes, Pending Unknown = Pending.None);

    // Expand both explicit and implicit links before selecting nodes or judging coverage.
    // This is an isolated contract projection, not a replacement for the documentation generator.
    private static Expansion? Expand(ISymbol owner, XElement doc, Compilation compilation,
        HashSet<ISymbol> path, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var definition = owner.OriginalDefinition;
        if (!path.Add(definition)) return null;
        try {
            var fields = Fields(owner).ToArray();
            var pendingFirst = Pending.None;
            var pendingAnySlot = Pending.None;
            var pendingAnywhere = Pending.None;
            void NotePending(XElement location, Pending unresolved)
            {
                if (unresolved == Pending.None) return;
                pendingAnywhere |= unresolved;
                if (location.Parent == doc) {
                    pendingAnySlot |= unresolved;
                    pendingFirst |= unresolved;
                } else if (ContextElement(location, doc) is {} slot) {
                    if (fields.Any(f => IsSlot(slot, f))) pendingAnySlot |= unresolved;
                    if (fields.Any(f => FirstSlot(doc, f) == slot)) pendingFirst |= unresolved;
                }
            }

            foreach (var include in doc.Descendants("include"))
                NotePending(include, Pending.Include);
            foreach (var link in doc.Descendants("inheritdoc").ToArray()) {
                if (link.Parent == null) continue;
                var replacement = ResolveLink(owner, doc, link, compilation, path, cancellationToken);
                NotePending(link, replacement.Unknown);
                link.ReplaceWith(replacement.Nodes);
            }
            return new(doc, pendingFirst, pendingAnySlot, pendingAnywhere);
        } finally { path.Remove(definition); }
    }

    private static Selection ResolveLink(ISymbol owner, XElement doc, XElement link, Compilation compilation,
        HashSet<ISymbol> path, CancellationToken cancellationToken)
    {
        var edges = ImplicitSources(owner).ToArray();
        var id = (string?)link.Attribute("cref");
        // Roslyn chooses the first direct base interface for implicit type documentation.
        // Filtering that source must not silently switch to a later sibling.
        var candidates = id == null
            ? (owner is INamedTypeSymbol ? edges.Take(1) : edges)
            : DocumentationCommentId.GetSymbolsForDeclarationId(id, compilation).AsEnumerable();
        foreach (var donor in candidates) {
            var definition = donor.OriginalDefinition;
            var (raw, unknown) = ReadDoc(definition, cancellationToken);
            if (unknown != Pending.None) return new([], unknown);
            if (raw == null) {
                // An explicitly requested source may itself inherit from an undocumented override
                // or interface implementation. Reuse that chain without requiring it to write a tag.
                if (donor is not (IMethodSymbol or IPropertySymbol) || !ImplicitSources(donor).Any()) continue;
                raw = new XElement("member", new XElement("inheritdoc"));
            }
            var inherited = Expand(donor is INamedTypeSymbol ? definition : donor, raw, compilation, path, cancellationToken);
            if (inherited == null) continue;
            var edge = edges.FirstOrDefault(e => SymbolEqualityComparer.Default.Equals(e.OriginalDefinition, definition));
            var bindings = owner is INamedTypeSymbol { TypeKind: TypeKind.Interface } type && edge is INamedTypeSymbol direct
                ? BindInterfaceParameters(type, direct, link.Parent != doc && link.Attribute("path") != null).ToArray()
                : BindSlots(owner, donor, owner is not INamedTypeSymbol && edge != null).ToArray();
            var memberLevel = link.Parent == doc;
            var donorDoc = inherited.Value;
            var applied = memberLevel
                ? AtMember(doc, donorDoc.Doc, bindings, link)
                : InsideElement(doc, donorDoc.Doc, bindings, link);
            // Reusing XML fragments can select later occurrences even when they are not rendered at the donor.
            var pending = (memberLevel, link.Attribute("path") != null) switch {
                (true, false) => donorDoc.PendingInFirstSlots,
                (false, true) => donorDoc.PendingAnywhere,
                _ => donorDoc.PendingInAnySlot,
            };
            var unresolved = applied.Unknown | pending;
            if (applied.Nodes.Length > 0 || unresolved != Pending.None) return new(applied.Nodes, unresolved);
        }
        return new([]);
    }

    private static IEnumerable<Binding> BindInterfaceParameters(INamedTypeSymbol owner, INamedTypeSymbol donor,
        bool explicitContent)
    {
        // A fixed/constructed argument is not a type parameter of this interface even when names coincide.
        // At the member level Roslyn retains the donor XML name; a different name needs its own wrapper.
        foreach (var local in owner.TypeParameters) {
            for (var i = 0; i < donor.TypeArguments.Length; i++) {
                var remote = donor.TypeParameters[i];
                if ((explicitContent || local.Name == remote.Name) &&
                    SymbolEqualityComparer.Default.Equals(local, donor.TypeArguments[i]))
                    yield return new(("typeparam", local.Name), ("typeparam", remote.Name));
            }
        }
    }

    private static IEnumerable<Binding> BindSlots(ISymbol owner, ISymbol donor, bool positional)
    {
        var local = Fields(owner).ToArray();
        var remote = Fields(donor).ToArray();
        for (var i = 0; i < local.Length; i++) {
            if (positional && i < remote.Length && local[i].tag == remote[i].tag)
                yield return new(local[i], remote[i]);
            else if (remote.Contains(local[i]) && Compatible(owner, donor, local[i]))
                yield return new(local[i], local[i]);
        }
    }

    private static Selection AtMember(XElement doc, XElement inherited, Binding[] bindings, XElement link)
    {
        // /returns copies the element. /returns/node() copies text and inline elements, not the wrapper.
        var selected = link.Attribute("path") is {} p ? Select(inherited, p.Value) : new Selection(inherited.Elements().ToArray());
        var result = new List<XNode>();
        foreach (var n in selected.Nodes) {
            if (n is not XElement e || !IsContract(e)) {
                if (n is XElement tag && tag.Name.LocalName is "summary" or "remarks" && doc.Element(tag.Name) != null)
                    continue;
                result.Add(n);
                continue;
            }
            if (e.Parent != inherited) continue;
            foreach (var binding in bindings) {
                if (!IsSlot(e, binding.Donor) || doc.Elements(binding.Local.tag).Any(x => IsSlot(x, binding.Local)))
                    continue;
                var copied = new XElement(e);
                if (binding.Local.name != null) copied.SetAttributeValue("name", binding.Local.name);
                result.Add(copied);
                break;
            }
        }
        return new(result.ToArray(), selected.Unknown);
    }

    private static Selection InsideElement(XElement doc, XElement inherited, Binding[] bindings, XElement link)
    {
        // An explicit XPath inserts only the selected nodes into the author's own element.
        // Its destination, not the donor node's section or type, determines the contract role.
        if (link.Attribute("path") is {} selector) return Select(inherited, selector.Value);

        var parent = ContextElement(link, doc)!;
        // With no requested path, infer the corresponding donor element and take only its contents.
        if (IsContract(parent)) {
            var mapped = bindings.Where(b => IsSlot(parent, b.Local)).Select(b => b.Donor).ToArray();
            return new(inherited.Elements().Where(e => mapped.Any(s => IsSlot(e, s))).SelectMany(e => e.Nodes()).ToArray());
        }
        return new(inherited.Elements(parent.Name).SelectMany(e => e.Nodes()).ToArray());
    }

    private static XElement? ContextElement(XNode node, XElement doc) =>
        (node as XElement ?? node.Parent)?.AncestorsAndSelf().FirstOrDefault(x => x.Parent == doc);

    private static bool IsContract(XElement e) =>
        e.Name.Namespace == XNamespace.None && e.Name.LocalName is "param" or "typeparam" or "returns" or "value";

    private static Selection Select(XElement doc, string xpath)
    {
        xpath = xpath.Trim();
        if (xpath.Length == 0) return new([]);
        try {
            var chosen = doc.XPathEvaluate(xpath.StartsWith('/') ? "." + xpath : xpath);
            return new(chosen is System.Collections.IEnumerable nodes ? nodes.OfType<XNode>().ToArray() : []);
        } catch (XPathException) { return new([], Pending.XPath); }
    }

    // An explicitly named source must have a compatible slot, not merely a resolvable member name.
    private static bool Compatible(ISymbol source, ISymbol target, Slot field)
    {
        static ITypeSymbol? Result(ISymbol s) => s switch {
            IMethodSymbol m => m.ReturnType, IPropertySymbol p => p.Type,
            INamedTypeSymbol { DelegateInvokeMethod: {} invoke } => invoke.ReturnType, _ => null };
        static IParameterSymbol? Param(ISymbol s, string? n) => s switch {
            IMethodSymbol m => m.Parameters.FirstOrDefault(p => p.Name == n),
            IPropertySymbol p => p.Parameters.FirstOrDefault(p => p.Name == n),
            INamedTypeSymbol { DelegateInvokeMethod: {} m } => m.Parameters.FirstOrDefault(p => p.Name == n),
            INamedTypeSymbol t => t.InstanceConstructors.SelectMany(m => m.Parameters).FirstOrDefault(p => p.Name == n),
            _ => null };
        static bool Same(ITypeSymbol? a, ITypeSymbol? b) => a != null && b != null &&
            (SymbolEqualityComparer.Default.Equals(a,b) || (a is ITypeParameterSymbol x && b is ITypeParameterSymbol y &&
             x.TypeParameterKind == y.TypeParameterKind && x.Ordinal == y.Ordinal));
        if (field.tag is "returns" or "value") return Same(Result(source),Result(target));
        if (field.tag == "param") {
            var a = Param(source,field.name); var b = Param(target,field.name);
            return a != null && b != null && a.RefKind == b.RefKind && Same(a.Type,b.Type);
        }
        return true;
    }

    private static IEnumerable<ISymbol> ImplicitSources(ISymbol s)
    {
        if (s is INamedTypeSymbol type) {
            if (type.TypeKind == TypeKind.Interface) {
                foreach (var direct in type.Interfaces) yield return direct;
            } else if (type.BaseType is {} baseType) yield return baseType;
            yield break;
        }
        ISymbol? parent = s switch {
            IMethodSymbol m => m.OverriddenMethod,
            IPropertySymbol p => p.OverriddenProperty,
            _ => null
        };
        if (parent != null) yield return parent;
        if (s.ContainingType is not {} t0) yield break;
        foreach (var i in t0.AllInterfaces) foreach (var member in i.GetMembers())
            if (SymbolEqualityComparer.Default.Equals(t0.FindImplementationForInterfaceMember(member),s))
                yield return member;
    }
}
