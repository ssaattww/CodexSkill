using System.Text.Json;
using System.Text.Json.Nodes;

internal static class SarifReport
{
    private const string Version = "1.0.0";

    private static int Main(string[] args)
    {
        try
        {
            var frameworks = args[2].Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            var reports = Directory.EnumerateFiles(args[1], "*.sarif").ToDictionary(
                path => Path.GetFileNameWithoutExtension(path), StringComparer.OrdinalIgnoreCase);
            if (frameworks.Length == 1 && reports.Count == 1 && reports.TryGetValue(frameworks[0], out var single))
            {
                File.Copy(single, args[0]);
                return 0;
            }

            var runs = new JsonArray();
            foreach (var (framework, path) in reports.OrderBy(entry => entry.Key, StringComparer.OrdinalIgnoreCase))
            {
                var report = Read(path);
                foreach (var item in report["runs"]!.AsArray())
                {
                    if (item?.DeepClone() is not JsonObject run)
                        throw new JsonException($"Invalid SARIF run: {path}");
                    run["id"] = framework;
                    runs.Add(run);
                }
            }

            var products = Directory.EnumerateFiles(args[1], "*.product-project")
                .Select(path => Path.GetFileNameWithoutExtension(path));
            var excluded = Directory.EnumerateFiles(args[1], "*.test-project")
                .Select(path => Path.GetFileNameWithoutExtension(path))
                .Except(products, StringComparer.OrdinalIgnoreCase);
            var missing = frameworks.Except(reports.Keys.Concat(excluded), StringComparer.OrdinalIgnoreCase)
                .Order(StringComparer.OrdinalIgnoreCase).ToArray();
            foreach (var framework in missing)
                runs.Add(Missing(framework));

            if (runs.Count == 0) return 0;
            var merged = new JsonObject
            {
                ["$schema"] = "http://json.schemastore.org/sarif-1.0.0",
                ["version"] = Version,
                ["runs"] = runs
            };
            using var output = File.Open(args[0], FileMode.CreateNew, FileAccess.Write);
            JsonSerializer.Serialize(output, merged);
            return missing.Length == 0 ? 0 : 2;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            Console.Error.WriteLine($"XML pilot could not save the SARIF report: {error.Message}");
            return 2;
        }
    }

    private static JsonObject Missing(string framework)
    {
        var message = $"XML pilot did not verify {framework}: no compiler SARIF was produced.";
        Console.Error.WriteLine(message);
        return new JsonObject
        {
            ["id"] = framework,
            ["tool"] = new JsonObject { ["name"] = "CodexSkill XML pilot" },
            ["toolNotifications"] = new JsonArray(new JsonObject
            {
                ["id"] = "NoCompilerReport",
                ["level"] = "warning",
                ["message"] = message
            })
        };
    }

    private static JsonObject Read(string path)
    {
        using var input = File.OpenRead(path);
        return JsonNode.Parse(input) is JsonObject report && report["runs"] is JsonArray
            && JsonNode.DeepEquals(report["version"], JsonValue.Create(Version))
            ? report : throw new JsonException($"Invalid SARIF {Version} report: {path}");
    }
}
