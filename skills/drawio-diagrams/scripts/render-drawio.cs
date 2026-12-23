#:property PublishAot=false
// File-based app for .NET SDK 10. No NuGet package dependencies.
using System.Diagnostics;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

if (args.Length != 4 || args.Any(string.IsNullOrWhiteSpace))
{
    Console.Error.WriteLine("Usage: dotnet run --file render-drawio.cs -- INPUT.drawio|INPUT.dio.svg OUTPUT_PREFIX DRAWIO_WEBAPP CHROMIUM_HEADLESS_SHELL");
    return 2;
}

var claimed = new List<string>();
DirectoryInfo? workspace = null;
try
{
    var source = Path.GetFullPath(args[0]);
    var prefix = Path.GetFullPath(args[1]);
    var assets = Path.GetFullPath(args[2]);
    var renderer = Path.GetFullPath(args[3]);
    var targets = new[] { prefix + ".png", prefix + ".dio.svg", prefix + ".json" };
    if (targets.Any(p => File.Exists(p) || Directory.Exists(p)))
        throw new IOException("既存の出力は上書きしません。");

    var model = ReadModel(source);
    workspace = Directory.CreateTempSubdirectory("drawio-dotnet-");
    var tmp = workspace.FullName;
    var template = File.ReadAllText(Path.Combine(assets, "export3.html"));
    var exportScript = File.ReadAllText(Path.Combine(assets, "js", "export.js"));
    const string anchor = "document.body.appendChild(doneDiv);";
    if (exportScript.Split(anchor, StringSplitOptions.None).Length != 2)
        throw new InvalidDataException("この Draw.io のエクスポート処理には未対応です。v32.7.4 を使用してください。");
    var bridge = Path.Combine(tmp, "svg-bridge.js");
    File.WriteAllText(bridge, exportScript.Replace(anchor, anchor + """

        try {
          const root = getSvg();
          root.setAttribute('content', getFileXml(true));
          const result = document.createElement('div');
          result.id = 'autodraw-svg'; result.hidden = true;
          result.setAttribute('data-svg', btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(root)))));
          document.body.appendChild(result);
        } catch (e) { document.body.setAttribute('data-autodraw-svg-error', String(e)); }
        """, StringComparison.Ordinal));

    async Task<(string File, string Dom, int Width, int Height)> Prepare(string label, string xml, string format)
    {
        var file = Path.Combine(tmp, label + ".html");
        var parameters = WriteJson(writer =>
        {
            writer.WriteString("xml", xml);
            writer.WriteString("format", format);
            writer.WriteNumber("scale", 1);
            writer.WriteNumber("border", 12);
            writer.WriteBoolean("transparent", false);
            writer.WriteNull("pageId");
        });
        var baseUri = WebUtility.HtmlEncode(FileUri(Path.TrimEndingDirectorySeparator(assets) + Path.DirectorySeparatorChar));
        var html = template.Replace("<head>", $"""<head><base href="{baseUri}">""", StringComparison.Ordinal)
            .Replace("</body>", $"""<script>addEventListener("load",()=>render({parameters}));</script></body>""", StringComparison.Ordinal);
        if (format == "svg")
            html = html.Replace("js/export.js", FileUri(bridge), StringComparison.Ordinal);
        File.WriteAllText(file, html);
        var dom = await RenderAsync(renderer, tmp, file, "--dump-dom");
        var complete = RequireCompletedPage(dom, label);
        var boundsText = WebUtility.HtmlDecode(Regex.Match(complete.Groups[1].Value, "\\bbounds=\"([^\"]*)\"").Groups[1].Value);
        using var bounds = JsonDocument.Parse(boundsText);
        var b = bounds.RootElement;
        return (file, dom,
            Dimension(b.GetProperty("x").GetDouble(), b.GetProperty("width").GetDouble()),
            Dimension(b.GetProperty("y").GetDouble(), b.GetProperty("height").GetDouble()));
    }

    var original = await Prepare("original", model, "png");
    var exported = await Prepare("export", model, "svg");
    var packed = Regex.Match(exported.Dom, "id=\"autodraw-svg\"[^>]*data-svg=\"([A-Za-z0-9+/=]+)\"");
    if (!packed.Success)
        throw new InvalidDataException("編集モデルを含む SVG を生成できませんでした。");
    var svg = Convert.FromBase64String(packed.Groups[1].Value);
    var candidate = Path.Combine(tmp, "candidate.dio.svg");
    File.WriteAllBytes(candidate, svg);
    var reloaded = await Prepare("reloaded", ReadModel(candidate, isGeneratedSvg: true), "png");
    if ((original.Width, original.Height) != (reloaded.Width, reloaded.Height))
        throw new InvalidDataException("SVG 読み戻し後に図の寸法が変わりました。");
    var size = FormattableString.Invariant($"--window-size={original.Width},{original.Height}");
    var first = Path.Combine(tmp, "original.png");
    var second = Path.Combine(tmp, "reloaded.png");
    foreach (var (page, path, label) in new[] { (original.File, first, "original PNG"), (reloaded.File, second, "reloaded PNG") })
        RequireCompletedPage(await RenderAsync(renderer, tmp, page, size, "--dump-dom", "--screenshot=" + path), label);
    var png = File.ReadAllBytes(first);
    if (png.Length < 8 || !png.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
        || !png.AsSpan().SequenceEqual(File.ReadAllBytes(second)))
        throw new InvalidDataException("SVG 読み戻し後の PNG が元の PNG と一致しません。");

    var report = WriteJson(writer =>
    {
        writer.WriteString("source", Path.GetFileName(source));
        writer.WriteNumber("width", original.Width);
        writer.WriteNumber("height", original.Height);
        writer.WriteBoolean("editableSvgGenerated", true);
        writer.WriteBoolean("modelReloaded", true);
        writer.WriteBoolean("pngByteIdentical", true);
    });
    var contents = new[] { png, svg, Encoding.UTF8.GetBytes(report + "\n") };
    for (var i = 0; i < targets.Length; i++)
    {
        using var output = new FileStream(targets[i], FileMode.CreateNew, FileAccess.Write, FileShare.None);
        claimed.Add(targets[i]);
        output.Write(contents[i]);
    }
    Console.WriteLine(report);
    return 0;
}
catch (Exception error)
{
    foreach (var file in claimed)
        try { File.Delete(file); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    Console.Error.WriteLine(error.Message);
    return 1;
}
finally
{
    try { workspace?.Delete(recursive: true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
}

static Match RequireCompletedPage(string dom, string label)
{
    var complete = Regex.Match(dom, """id="LoadingComplete"([^>]*)>""");
    if (!complete.Success || !Regex.IsMatch(complete.Groups[1].Value, """\bpagecount="1" """.TrimEnd(), RegexOptions.IgnoreCase))
        throw new InvalidDataException($"Draw.io が1ページの描画完了を報告しませんでした: {label}");
    return complete;
}

static int Dimension(double start, double length)
{
    var value = Math.Ceiling(start + length + 20);
    if (!double.IsFinite(value) || value is < 1 or > 5000 || length <= 0)
        throw new InvalidDataException("図の寸法は 1～5000 ピクセルに限ります。");
    return (int)value;
}

static string FileUri(string path) => new Uri(path, UriKind.Absolute).AbsoluteUri;

static string WriteJson(Action<Utf8JsonWriter> writeProperties)
{
    using var stream = new MemoryStream();
    using (var writer = new Utf8JsonWriter(stream))
    {
        writer.WriteStartObject();
        writeProperties(writer);
        writer.WriteEndObject();
    }
    return Encoding.UTF8.GetString(stream.ToArray());
}

static XDocument LoadXml(string value)
{
    using var reader = XmlReader.Create(new StringReader(value), new XmlReaderSettings
    {
        DtdProcessing = DtdProcessing.Prohibit,
        XmlResolver = null,
        MaxCharactersInDocument = 6 * 1024 * 1024,
    });
    return XDocument.Load(reader, LoadOptions.PreserveWhitespace);
}

static string ReadModel(string file, bool isGeneratedSvg = false)
{
    if (new FileInfo(file).Length > 6 * 1024 * 1024)
        throw new InvalidDataException(isGeneratedSvg
            ? "生成した SVG が 6 MiB を超えたため、編集モデルを読み戻せません。図形やラベルを減らして再実行してください。"
            : "入力が 6 MiB を超えています。");
    var original = File.ReadAllText(file);
    // Safely strip only the exact standard Draw.io SVG declaration; never resolve a DTD.
    const string svg11 = """<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">""";
    var declaration = original.IndexOf(svg11, StringComparison.Ordinal);
    var svgStart = original.IndexOf("<svg ", StringComparison.Ordinal);
    var mxStart = original.IndexOf("<mxfile", StringComparison.Ordinal);
    if (declaration >= 0 && declaration < svgStart && (mxStart < 0 || mxStart > svgStart))
        original = original.Remove(declaration, svg11.Length);
    var root = LoadXml(original).Root ?? throw new InvalidDataException("XML にルート要素がありません。");
    var xml = root.Name.LocalName switch
    {
        "mxfile" => original,
        "svg" => (string?)root.Attribute("content") ?? "",
        _ => "",
    };
    if (string.IsNullOrWhiteSpace(xml))
        throw new InvalidDataException("展開済み .drawio、または編集モデル入りの .dio.svg を指定してください。");
    var inspection = LoadXml(xml);
    var model = inspection.Root;
    var pages = model?.Elements("diagram").ToArray() ?? [];
    if (model?.Name != "mxfile" || pages.Length != 1 || pages[0].Elements("mxGraphModel").Count() != 1)
        throw new InvalidDataException("展開済みの1ページ図だけに対応しています。");
    // Only in the inspection copy: distinguish mxGraph cell metadata from HTML <object>.
    // Keep the original model for rendering, and still scan every label, attribute and child.
    var wrappers = pages[0].Elements("mxGraphModel").Elements("root").Elements("object").ToArray();
    foreach (var wrapper in wrappers)
    {
        if (wrapper.Attribute("id") is null || wrapper.Attribute("label") is null ||
            wrapper.Element("mxCell") is not { } cell ||
            !wrapper.Nodes().All(node => node == cell || node is XText text && string.IsNullOrWhiteSpace(text.Value)) ||
            wrapper.Attributes().Any(a => Regex.IsMatch(a.Name.LocalName,
                @"^(?:data|type|code|codebase|archive|classid|usemap|href|src|link|style)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)))
            throw new InvalidDataException("object は図形の注記用に mxCell を1つ含む形式だけに対応しています。");
        wrapper.Name = "UserObject";
    }
    var inspected = wrappers.Length == 0 ? xml : inspection.ToString(SaveOptions.DisableFormatting);
    var decoded = WebUtility.HtmlDecode(WebUtility.HtmlDecode(inspected));
    if (Regex.IsMatch(decoded, """<\s*(?:script|iframe|foreignObject|object|embed)\b|\bon[a-z]+\s*=|@import\b|\b(?:href|src|image)\s*=\s*['"]?\s*(?:[a-z][a-z0-9+.-]*:|//)|url\s*\(""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
        throw new InvalidDataException("外部素材とスクリプトを含む図には対応していません。");
    return xml;
}

static async Task<string> RenderAsync(string renderer, string tmp, string page, params string[] flags)
{
    var start = new ProcessStartInfo(renderer)
    {
        UseShellExecute = false,
        RedirectStandardOutput = true,
        RedirectStandardError = true,
        RedirectStandardInput = true,
        StandardOutputEncoding = Encoding.UTF8,
        StandardErrorEncoding = Encoding.UTF8,
        CreateNoWindow = true,
    };
    start.Environment["XDG_CACHE_HOME"] = Path.Combine(tmp, "cache");
    foreach (var argument in new[] { "--disable-gpu", "--hide-scrollbars", "--host-resolver-rules=MAP * ~NOTFOUND",
        "--user-data-dir=" + Path.Combine(tmp, "profile"), "--virtual-time-budget=6000" }.Concat(flags).Append(FileUri(page)))
        start.ArgumentList.Add(argument);
    using var process = Process.Start(start) ?? throw new IOException("Chromium を起動できません。");
    process.StandardInput.Close();
    var output = process.StandardOutput.ReadToEndAsync();
    var errors = process.StandardError.ReadToEndAsync();
    using var timer = new CancellationTokenSource(TimeSpan.FromSeconds(30));
    try { await process.WaitForExitAsync(timer.Token); }
    catch (OperationCanceledException)
    {
        try { process.Kill(entireProcessTree: true); } catch (InvalidOperationException) { }
        throw new TimeoutException("Chromium の描画が30秒で完了しませんでした。");
    }
    if (process.ExitCode != 0)
    {
        var detail = (await errors).Trim();
        throw new IOException($"Chromium の終了コード: {process.ExitCode}。{detail[..Math.Min(detail.Length, 400)]}");
    }
    return await output;
}
