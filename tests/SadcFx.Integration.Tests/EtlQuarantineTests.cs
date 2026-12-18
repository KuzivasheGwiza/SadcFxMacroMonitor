using Dapper;
using Microsoft.Data.SqlClient;
using SadcFx.EtlWorker.Models;
using SadcFx.EtlWorker.Workers;

namespace SadcFx.Integration.Tests;

[Collection("Database")]
public sealed class EtlQuarantineTests(DatabaseFixture fixture)
{
    [Fact]
    public async Task Worker_persists_only_valid_observations_and_quarantines_rejected_payloads()
    {
        await using var db = new SqlConnection(fixture.ConnectionString);
        await db.OpenAsync();
        var today = new DateOnly(2025, 5, 10);
        const string pipeline = "FRANKFURTER_SADC";
        FxRate Rate(int offset, decimal spot) => new("ZAR/NAD", "ZAR", "NAD", today.AddDays(offset), spot, pipeline);
        FxRate[] rows = [Rate(-3, -1), Rate(-2, 0), Rate(-1, 100001), Rate(0, 1), Rate(1, 1.1m)];
        await WarehouseLoader.LoadFxAsync(db, pipeline, rows, today, CancellationToken.None);

        var rejected = await db.QueryAsync<decimal>("""
            SELECT CAST(JSON_VALUE(RawPayloadJson,'$.SpotRate') AS decimal(19,6))
            FROM dbo.EtlQuarantineLogs WHERE PipelineName=@pipeline AND SourceKey='ZAR/NAD'
                AND LEN(RejectionReason)>0 ORDER BY QuarantineId
            """, new { pipeline });
        Assert.Equal(new decimal[] { -1, 0, 100001, 1.1m }, rejected);
        var accepted = await db.QuerySingleAsync<(int DateKey, decimal SpotRate)>("""
            SELECT DateKey, SpotRate FROM dbo.FactDailyFxRates f
            JOIN dbo.DimCurrencyPair cp ON f.CurrencyPairKey=cp.CurrencyPairKey WHERE cp.PairCode='ZAR/NAD'
            """);
        Assert.Equal((20250510, 1m), accepted);
        Assert.Equal(0, await db.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM dbo.StagingDailyFxRates"));
        var mark = await db.QuerySingleAsync<(int Count, DateTime Last, string Status)>(
            "SELECT RowsProcessed,LastIngestedDate,Status FROM dbo.EtlWatermarks WHERE PipelineName=@pipeline", new { pipeline });
        Assert.Equal((1, new DateTime(2025, 5, 10), "Quarantined"), mark);
    }
}
