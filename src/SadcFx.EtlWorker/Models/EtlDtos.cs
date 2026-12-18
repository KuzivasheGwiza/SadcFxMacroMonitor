namespace SadcFx.EtlWorker.Models;

public sealed record FxRate(string PairCode,string BaseCurrency,string QuoteCurrency,DateOnly ObservationDate,decimal SpotRate,string SourceFeed);
public sealed record MacroObservation(string Iso3Code,string IndicatorCode,int CalendarYear,decimal Value);
public sealed class FrankfurterResponse { public Dictionary<string,Dictionary<string,decimal>> Rates { get; init; } = []; }
public sealed record ExchangeRateResponse(string Result, long Time_Last_Update_Unix, Dictionary<string,decimal> Conversion_Rates);
