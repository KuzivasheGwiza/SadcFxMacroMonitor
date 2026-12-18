using System.Text.RegularExpressions;
using Dapper;
using Microsoft.Data.SqlClient;
using SadcFx.EtlWorker.Clients;

namespace SadcFx.EtlWorker.Workers;

public sealed partial class FxMacroEtlWorker(
    IConfiguration configuration, FrankfurterFxClient frankfurter, ExchangeRateSadcClient exchangeRate,
    WorldBankMacroClient worldBank, ILogger<FxMacroEtlWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var connection = configuration.GetConnectionString("Warehouse");
        if (string.IsNullOrWhiteSpace(connection))
            throw new InvalidOperationException("ConnectionStrings:Warehouse is required.");
        await BootstrapAsync(connection, stoppingToken);
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        do
        {
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            await Task.WhenAll(
                RunAsync("WORLDBANK_MACRO", connection, today, stoppingToken),
                LoadFxFeedsAsync(connection, today, stoppingToken));
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task LoadFxFeedsAsync(string connection, DateOnly today, CancellationToken ct)
    {
        foreach (var pipeline in new[] { "FRANKFURTER_FX", "FRANKFURTER_SADC", "EXCHANGERATE_SADC" })
            await RunAsync(pipeline, connection, today, ct);
    }

    private async Task RunAsync(string pipeline, string connection, DateOnly today, CancellationToken ct)
    {
        await using var db = new SqlConnection(connection);
        try
        {
            await db.OpenAsync(ct);
            await WarehouseLoader.MarkAsync(db, pipeline, "Running", 0, null, ct);
            if (pipeline == "WORLDBANK_MACRO")
            {
                await WarehouseLoader.LoadMacroAsync(db, await worldBank.GetAsync(ct), ct);
            }
            else
            {
                var last = await db.QuerySingleAsync<DateTime>(new CommandDefinition(
                    "SELECT LastIngestedDate FROM dbo.EtlWatermarks WHERE PipelineName=@pipeline",
                    new { pipeline }, cancellationToken: ct));
                // Re-read recently published observations to include corrections.
                var from = DateOnly.FromDateTime(last).AddDays(-5);
                if (from < new DateOnly(2024, 1, 1)) from = new DateOnly(2024, 1, 1);
                var rows = pipeline == "EXCHANGERATE_SADC"
                    ? await exchangeRate.GetLatestAsync(ct)
                    : await frankfurter.GetAsync(from, today, ct, pipeline == "FRANKFURTER_SADC");
                if (pipeline == "EXCHANGERATE_SADC" && rows.Count == 0)
                    await WarehouseLoader.MarkAsync(db, pipeline, "Skipped", 0, null, ct);
                else
                    await WarehouseLoader.LoadFxAsync(db, pipeline, rows, today, ct);
            }
            logger.LogInformation("Finished {Pipeline}", pipeline);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            // The ExchangeRate request URI contains a secret. Don't log raw HTTP exceptions here.
            logger.LogError("{Pipeline} failed: {Error}", pipeline,
                pipeline == "EXCHANGERATE_SADC" ? ex.GetType().Name : ex.Message);
            await using var status = new SqlConnection(connection);
            await WarehouseLoader.MarkAsync(status, pipeline, "Failed", 0, null, ct);
        }
    }

    public static async Task BootstrapAsync(string connection, CancellationToken ct)
    {
        var master = new SqlConnectionStringBuilder(connection) { InitialCatalog = "master" }.ConnectionString;
        await using var db = new SqlConnection(master);
        await db.OpenAsync(ct);
        foreach (var name in new[] { "01_SadcFxDwh_Schema.sql", "02_SadcFxDwh_Procedures.sql" })
        {
            var sql = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "database", name), ct);
            foreach (var batch in GoBatchRegex().Split(sql).Where(x => !string.IsNullOrWhiteSpace(x)))
                await db.ExecuteAsync(new CommandDefinition(batch, cancellationToken: ct, commandTimeout: 120));
        }
    }

    [GeneratedRegex(@"^\s*GO\s*(?:--.*)?$", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex GoBatchRegex();
}
