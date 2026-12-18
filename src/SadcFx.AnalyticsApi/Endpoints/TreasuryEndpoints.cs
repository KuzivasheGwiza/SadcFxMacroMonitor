using Dapper;
using Microsoft.Data.SqlClient;
using SadcFx.AnalyticsApi.Models;

namespace SadcFx.AnalyticsApi.Endpoints;

public static class TreasuryEndpoints
{
    public static IEndpointRouteBuilder MapTreasuryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1").WithTags("Treasury Analytics");
        group.MapGet("/fx/latest", LatestAsync).WithName("LatestFx");
        group.MapGet("/fx/series", SeriesAsync).WithName("DashboardSeries");
        group.MapGet("/fx/history/{baseCurrency}/{quoteCurrency}", HistoryAsync).WithName("FxHistory")
            .Produces<IEnumerable<FxHistoryPoint>>().ProducesValidationProblem();
        group.MapGet("/macro/corridors", MacroAsync).WithName("MacroCorridors");
        group.MapGet("/etl/status", StatusAsync).WithName("EtlStatus");
        return app;
    }

    private static Task<IEnumerable<LatestFxResponse>> LatestAsync(SqlConnection db, CancellationToken ct)
    {
        const string sql = """
            SELECT cp.PairCode, x.ObservationDate, x.SpotRate, x.Rolling30DayAvg, x.AnnualizedVolatilityPct,
              CASE WHEN x.SpotRate IS NULL THEN 'No observations'
                   WHEN x.SpotRate>x.BollingerUpper20d THEN 'Above Upper Band'
                   WHEN x.SpotRate<x.BollingerLower20d THEN 'Below Lower Band'
                   ELSE 'Within Bands' END BreakoutStatus
            FROM dbo.DimCurrencyPair cp
            OUTER APPLY (
                SELECT TOP (1) d.FullDate ObservationDate, f.SpotRate, f.Rolling30DayAvg,
                       f.AnnualizedVolatilityPct, f.BollingerUpper20d, f.BollingerLower20d
                FROM dbo.FactDailyFxRates f JOIN dbo.DimDate d ON d.DateKey=f.DateKey
                WHERE f.CurrencyPairKey=cp.CurrencyPairKey ORDER BY f.DateKey DESC
            ) x
            WHERE cp.IsCurrent=1 ORDER BY cp.PairCode;
            """;
        return db.QueryAsync<LatestFxResponse>(new CommandDefinition(sql, cancellationToken: ct));
    }

    // Read a single year plus a comparison buffer for all pairs in one trip.
    // The date/pair index allows ordered reads without five independent sorts.
    private static async Task<Dictionary<string, List<FxHistoryPoint>>> SeriesAsync(SqlConnection db, CancellationToken ct)
    {
        const string sql = """
            SELECT CurrencyPairKey, QuoteCurrency FROM dbo.DimCurrencyPair WHERE BaseCurrency='ZAR';
            DECLARE @last int = (SELECT MAX(DateKey) FROM dbo.FactDailyFxRates WITH (INDEX(UQ_Fx_DatePair)));
            DECLARE @cutoff int = CONVERT(int,CONVERT(char(8),DATEADD(day,-400,CONVERT(date,CONVERT(char(8),@last),112)),112));
            SELECT CurrencyPairKey, CONVERT(date,CONVERT(char(8),DateKey),112) ObservationDate,
                   SpotRate, BollingerUpper20d, BollingerLower20d, DailyReturnPct,
                   Rolling7DayAvg, Rolling30DayAvg, AnnualizedVolatilityPct
            FROM dbo.FactDailyFxRates WITH (INDEX(UQ_Fx_DatePair))
            WHERE DateKey >= @cutoff ORDER BY DateKey, CurrencyPairKey OPTION (MAXDOP 1);
            """;
        using var reader = await db.QueryMultipleAsync(new CommandDefinition(sql, cancellationToken: ct));
        var pairs = (await reader.ReadAsync<(int Id, string Quote)>()).ToDictionary(p => p.Id, p => p.Quote);
        var result = pairs.Values.Distinct().ToDictionary(q => q, _ => new List<FxHistoryPoint>());
        var rows = await reader.ReadAsync<(int Id, DateTime Day, decimal Spot, decimal? Upper, decimal? Lower,
            decimal? Daily, decimal? Avg7, decimal? Avg30, decimal? Vol)>();
        foreach (var row in rows)
            if (pairs.TryGetValue(row.Id, out var quote))
                result[quote].Add(new(row.Day, row.Spot, row.Upper, row.Lower, row.Daily, row.Avg7, row.Avg30, row.Vol));
        return result;
    }

    private static async Task<IResult> HistoryAsync(string baseCurrency, string quoteCurrency,
        SqlConnection db, CancellationToken ct, int days = 90)
    {
        if (days is < 1 or > 3660)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["days"] = ["Use 1 to 3660 observations."] });
        var pair = $"{baseCurrency.ToUpperInvariant()}/{quoteCurrency.ToUpperInvariant()}";
        const string sql = """
            SELECT TOP (@Days) d.FullDate ObservationDate, f.SpotRate, f.BollingerUpper20d,
                f.BollingerLower20d, f.DailyReturnPct, f.Rolling7DayAvg, f.Rolling30DayAvg, f.AnnualizedVolatilityPct
            FROM dbo.FactDailyFxRates f
            JOIN dbo.DimCurrencyPair cp ON cp.CurrencyPairKey=f.CurrencyPairKey
            JOIN dbo.DimDate d ON d.DateKey=f.DateKey
            WHERE cp.PairCode=@Pair ORDER BY f.DateKey DESC OPTION (MAXDOP 1, USE HINT('DISALLOW_BATCH_MODE'));
            """;
        var rows = await db.QueryAsync<FxHistoryPoint>(new CommandDefinition(sql, new { days, pair }, cancellationToken: ct));
        return Results.Ok(rows.Reverse());
    }

    private static Task<IEnumerable<MacroCorridorResponse>> MacroAsync(SqlConnection db, CancellationToken ct)
    {
        const string sql = """
            WITH observations AS (
                SELECT f.CountryKey, i.WorldBankCode code, f.CalendarYear yr, f.IndicatorValue val,
                    ROW_NUMBER() OVER(PARTITION BY f.CountryKey, f.IndicatorKey ORDER BY f.CalendarYear DESC) rn
                FROM dbo.FactMacroIndicators f JOIN dbo.DimMacroIndicator i ON i.IndicatorKey=f.IndicatorKey
            )
            SELECT c.Iso3Code, c.CountryName,
                MAX(CASE WHEN code='FP.CPI.TOTL.ZG' THEN val END) CpiInflationPct,
                MAX(CASE WHEN code='FP.CPI.TOTL.ZG' THEN yr END) CpiYear,
                MAX(CASE WHEN code='NY.GDP.MKTP.KD.ZG' THEN val END) GdpGrowthPct,
                MAX(CASE WHEN code='NY.GDP.MKTP.KD.ZG' THEN yr END) GdpYear,
                MAX(CASE WHEN code='NE.TRD.GNFS.ZS' THEN val END) TradeToGdpPct,
                MAX(CASE WHEN code='NE.TRD.GNFS.ZS' THEN yr END) TradeYear
            FROM dbo.DimCountry c LEFT JOIN observations o ON o.CountryKey=c.CountryKey AND o.rn=1
            GROUP BY c.Iso3Code, c.CountryName ORDER BY c.Iso3Code;
            """;
        return db.QueryAsync<MacroCorridorResponse>(new CommandDefinition(sql, cancellationToken: ct));
    }

    private static Task<IEnumerable<EtlStatusResponse>> StatusAsync(SqlConnection db, CancellationToken ct)
    {
        const string sql = """
            SELECT w.PipelineName, w.LastIngestedDate, w.LastRunUtc, w.RowsProcessed, w.Status,
               (SELECT COUNT(*) FROM dbo.EtlQuarantineLogs q WHERE q.PipelineName=w.PipelineName
                 AND q.QuarantinedAtUtc>=DATEADD(day,-1,SYSUTCDATETIME())) RecentQuarantineCount
            FROM dbo.EtlWatermarks w ORDER BY w.PipelineName;
            """;
        return db.QueryAsync<EtlStatusResponse>(new CommandDefinition(sql, cancellationToken: ct));
    }
}
