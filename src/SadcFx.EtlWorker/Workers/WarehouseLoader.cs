using System.Data;
using System.Text.Json;
using Dapper;
using Microsoft.Data.SqlClient;
using SadcFx.EtlWorker.Models;

namespace SadcFx.EtlWorker.Workers;

public static class WarehouseLoader
{
    public static async Task MarkAsync(SqlConnection db, string pipeline, string status,
        int count, DateTime? last, CancellationToken ct, SqlTransaction? tx = null)
    {
        const string sql = """
            UPDATE dbo.EtlWatermarks
            SET LastIngestedDate = CASE WHEN @Last > LastIngestedDate THEN @Last ELSE LastIngestedDate END,
                LastRunUtc = SYSUTCDATETIME(), RowsProcessed = @Count, Status = @Status
            WHERE PipelineName = @Pipeline;
            """;
        await db.ExecuteAsync(new CommandDefinition(sql, new { pipeline, count, last, status }, tx, cancellationToken: ct));
    }

    public static async Task LoadFxAsync(SqlConnection db, string pipeline, IReadOnlyList<FxRate> rows,
        DateOnly today, CancellationToken ct)
    {
        using var table = new DataTable();
        table.Columns.Add("PairCode", typeof(string));
        table.Columns.Add("BaseCurrency", typeof(string));
        table.Columns.Add("QuoteCurrency", typeof(string));
        table.Columns.Add("ObservationDate", typeof(DateTime));
        table.Columns.Add("SpotRate", typeof(decimal));
        table.Columns.Add("SourceFeed", typeof(string));
        using var tx = db.BeginTransaction();
        DateTime? last = null;
        foreach (var row in rows)
        {
            var reason = row switch
            {
                { SpotRate: <= 0 } => "Spot rate must be positive.",
                { SpotRate: > 100_000m } => "Spot rate exceeds 100,000.",
                { SpotRate: < 0.0000005m } => "Spot rate rounds to zero.",
                _ when row.ObservationDate > today => "Observation date is in the future.",
                _ when row.ObservationDate.Year is < 2020 or > 2030 => "Date outside warehouse calendar.",
                _ => null
            };
            var date = row.ObservationDate.ToDateTime(TimeOnly.MinValue);
            if (reason is not null)
            {
                const string reject = """
                    INSERT dbo.EtlQuarantineLogs(PipelineName,SourceKey,ObservationDate,RawPayloadJson,RejectionReason)
                    VALUES(@Pipeline,@PairCode,@Date,@Json,@Reason)
                    """;
                await db.ExecuteAsync(new CommandDefinition(reject,
                    new { pipeline, row.PairCode, date, Json = JsonSerializer.Serialize(row), reason }, tx, cancellationToken: ct));
                continue;
            }
            table.Rows.Add(row.PairCode, row.BaseCurrency, row.QuoteCurrency, date, row.SpotRate, pipeline);
            if (last is null || date > last) last = date;
        }
        if (table.Rows.Count > 0)
        {
            // Serialize writers until staging has been drained and the watermark committed.
            using var bulk = new SqlBulkCopy(db, SqlBulkCopyOptions.TableLock, tx)
            {
                DestinationTableName = "dbo.StagingDailyFxRates"
            };
            foreach (DataColumn col in table.Columns)
                bulk.ColumnMappings.Add(col.ColumnName, col.ColumnName);
            await bulk.WriteToServerAsync(table, ct);
            await db.ExecuteAsync(new CommandDefinition("dbo.usp_ProcessStagedFxRates",
                transaction: tx, commandType: CommandType.StoredProcedure, cancellationToken: ct, commandTimeout: 120));
        }
        var status = rows.Count > table.Rows.Count ? "Quarantined" : "Succeeded";
        await MarkAsync(db, pipeline, status, table.Rows.Count, last, ct, tx);
        await tx.CommitAsync(ct);
    }

    public static async Task LoadMacroAsync(SqlConnection db, IReadOnlyList<MacroObservation> rows, CancellationToken ct)
    {
        if (rows.Count == 0) throw new InvalidDataException("No macro observations received.");
        using var tx = db.BeginTransaction();
        const string sql = """
            MERGE dbo.FactMacroIndicators WITH(HOLDLOCK) t
            USING (SELECT c.CountryKey, i.IndicatorKey, @CalendarYear CalendarYear, @Value IndicatorValue
                   FROM dbo.DimCountry c CROSS JOIN dbo.DimMacroIndicator i
                   WHERE c.Iso3Code=@Iso3Code AND i.WorldBankCode=@IndicatorCode) s
            ON t.CountryKey=s.CountryKey AND t.IndicatorKey=s.IndicatorKey AND t.CalendarYear=s.CalendarYear
            WHEN MATCHED THEN UPDATE SET IndicatorValue=s.IndicatorValue, LoadedAtUtc=SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT(CountryKey,IndicatorKey,CalendarYear,IndicatorValue)
            VALUES(s.CountryKey,s.IndicatorKey,s.CalendarYear,s.IndicatorValue);
            """;
        await db.ExecuteAsync(new CommandDefinition(sql, rows, tx, cancellationToken: ct));
        await MarkAsync(db, "WORLDBANK_MACRO", "Succeeded", rows.Count, DateTime.UtcNow.Date, ct, tx);
        await tx.CommitAsync(ct);
    }
}
