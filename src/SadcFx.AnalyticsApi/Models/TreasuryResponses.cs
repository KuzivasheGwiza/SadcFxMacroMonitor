namespace SadcFx.AnalyticsApi.Models;

public sealed record LatestFxResponse(string PairCode, DateTime? ObservationDate, decimal? SpotRate,
    decimal? Rolling30DayAvg, decimal? AnnualizedVolatilityPct, string BreakoutStatus);
public sealed record FxHistoryPoint(DateTime ObservationDate, decimal SpotRate, decimal? BollingerUpper20d,
    decimal? BollingerLower20d, decimal? DailyReturnPct, decimal? Rolling7DayAvg, decimal? Rolling30DayAvg,
    decimal? AnnualizedVolatilityPct);
public sealed record MacroCorridorResponse(string Iso3Code, string CountryName,
    decimal? CpiInflationPct, int? CpiYear, decimal? GdpGrowthPct, int? GdpYear, decimal? TradeToGdpPct, int? TradeYear);
public sealed record EtlStatusResponse(string PipelineName, DateTime LastIngestedDate, DateTime? LastRunUtc,
    int RowsProcessed, string Status, int RecentQuarantineCount);
