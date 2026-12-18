using Dapper;
using Microsoft.Data.SqlClient;
using SadcFx.EtlWorker.Models;
using SadcFx.EtlWorker.Workers;

namespace SadcFx.Integration.Tests;
[Collection("Database")]
public sealed class DatabasePipelineTests(DatabaseFixture fixture)
{
 [Fact]
 public async Task Bootstrap_is_replayable_and_does_not_duplicate_active_pairs_or_dates()
 {
  await FxMacroEtlWorker.BootstrapAsync(fixture.ConnectionString, CancellationToken.None);
  await using var db=new SqlConnection(fixture.ConnectionString);
  Assert.Equal(5,await db.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM dbo.DimCurrencyPair WHERE IsCurrent=1"));
  Assert.Equal(4018,await db.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM dbo.DimDate"));
  Assert.True(await db.ExecuteScalarAsync<bool>("SELECT IsSaPublicHoliday FROM dbo.DimDate WHERE DateKey=20240924"));
  Assert.True(await db.ExecuteScalarAsync<bool>("SELECT IsWeekend FROM dbo.DimDate WHERE DateKey=20240204"));
 }

 [Fact]
 public async Task Macro_revisions_replace_the_value_without_duplicating_the_grain()
 {
  await using var db=new SqlConnection(fixture.ConnectionString);
  await db.OpenAsync();
  var point=new MacroObservation("ZAF","FP.CPI.TOTL.ZG",2024,5.2m);
  await WarehouseLoader.LoadMacroAsync(db,[point],CancellationToken.None);
  await WarehouseLoader.LoadMacroAsync(db,[point with { Value=4.95m }],CancellationToken.None);
  Assert.Equal(4.95m,await db.QuerySingleAsync<decimal>("SELECT IndicatorValue FROM dbo.FactMacroIndicators WHERE CalendarYear=2024"));
 }

 [Fact]
 public async Task Scd2_preserves_history_and_resolves_temporal_keys()
 {
  await using var db=new SqlConnection(fixture.ConnectionString); await db.OpenAsync();
  var oldKey=await db.QuerySingleAsync<int>("SELECT CurrencyPairKey FROM dbo.DimCurrencyPair WHERE PairCode='ZAR/USD' AND IsCurrent=1");
  await db.ExecuteAsync("dbo.usp_UpsertDimCurrencyPairScd2",new{PairCode="ZAR/USD",MonetaryRegime="Test Regime",PolicyInterestRatePct=8.25m,EffectiveDate=new DateTime(2025,1,1)},commandType:System.Data.CommandType.StoredProcedure);
  var old=await db.QuerySingleAsync<(DateTime ValidTo,bool IsCurrent)>("SELECT ValidTo,IsCurrent FROM dbo.DimCurrencyPair WHERE CurrencyPairKey=@oldKey",new{oldKey});
  Assert.Equal(new DateTime(2024,12,31),old.ValidTo); Assert.False(old.IsCurrent);
  await db.ExecuteAsync("INSERT dbo.StagingDailyFxRates(PairCode,BaseCurrency,QuoteCurrency,ObservationDate,SpotRate,SourceFeed) VALUES('ZAR/USD','ZAR','USD','2024-12-31',0.055,'TEST'),('ZAR/USD','ZAR','USD','2025-01-01',0.056,'TEST'); EXEC dbo.usp_ProcessStagedFxRates;");
  var keys=(await db.QueryAsync<int>("""
      SELECT f.CurrencyPairKey FROM dbo.FactDailyFxRates f
      JOIN dbo.DimCurrencyPair cp ON f.CurrencyPairKey=cp.CurrencyPairKey
      WHERE cp.PairCode='ZAR/USD' ORDER BY DateKey
      """)).ToArray();
  var newKey=await db.QuerySingleAsync<int>("SELECT CurrencyPairKey FROM dbo.DimCurrencyPair WHERE PairCode='ZAR/USD' AND IsCurrent=1");
  Assert.NotEqual(oldKey,newKey);
  Assert.Equal(new[]{oldKey,newKey},keys);
 }

 [Fact]
 public async Task Window_metrics_match_reference_math()
 {
  await using var db=new SqlConnection(fixture.ConnectionString); await db.OpenAsync();
  var key=await db.QuerySingleAsync<int>("SELECT CurrencyPairKey FROM dbo.DimCurrencyPair WHERE PairCode='ZAR/EUR' AND IsCurrent=1");
  for(var i=0;i<30;i++) await db.ExecuteAsync("INSERT dbo.StagingDailyFxRates(PairCode,BaseCurrency,QuoteCurrency,ObservationDate,SpotRate,SourceFeed) VALUES('ZAR/EUR','ZAR','EUR',@Date,@Rate,'TEST')",new{Date=new DateTime(2025,2,1).AddDays(i),Rate=10m+i});
  await db.ExecuteAsync("dbo.usp_ProcessStagedFxRates",commandType:System.Data.CommandType.StoredProcedure);
  var row=await db.QuerySingleAsync<(decimal DailyReturnPct,decimal Rolling7DayAvg,decimal Rolling30DayAvg,decimal AnnualizedVolatilityPct,decimal BollingerUpper20d,decimal BollingerLower20d)>("SELECT DailyReturnPct,Rolling7DayAvg,Rolling30DayAvg,AnnualizedVolatilityPct,BollingerUpper20d,BollingerLower20d FROM dbo.FactDailyFxRates WHERE CurrencyPairKey=@key AND DateKey=20250302",new{key});
  static double SampleDeviation(double[] values)
  {
      var mean=values.Average();
      return Math.Sqrt(values.Sum(v=>(v-mean)*(v-mean))/(values.Length-1));
  }
  var returns=Enumerable.Range(10,29).Select(n=>(double)Math.Round(1m/n,6,MidpointRounding.AwayFromZero)).ToArray();
  var prices=Enumerable.Range(20,20).Select(n=>(double)n).ToArray();
  Assert.Equal(Math.Round(1m/38m,6),row.DailyReturnPct);
  Assert.Equal(36m,row.Rolling7DayAvg);
  Assert.Equal(24.5m,row.Rolling30DayAvg);
  Assert.Equal(SampleDeviation(returns)*Math.Sqrt(252)*100,(double)row.AnnualizedVolatilityPct,4);
  Assert.Equal(prices.Average()+2*SampleDeviation(prices),(double)row.BollingerUpper20d,6);
  Assert.Equal(prices.Average()-2*SampleDeviation(prices),(double)row.BollingerLower20d,6);
 }
}
