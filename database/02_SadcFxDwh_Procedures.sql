USE SadcFxMacroDwh;
GO
CREATE OR ALTER PROCEDURE dbo.usp_UpsertDimCurrencyPairScd2
 @PairCode varchar(10), @MonetaryRegime nvarchar(80), @PolicyInterestRatePct decimal(5,2), @EffectiveDate date
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRANSACTION;
 DECLARE @Key int,@OldRegime nvarchar(80),@OldRate decimal(5,2),@Base char(3),@Quote char(3),@Corridor nvarchar(100),@ValidFrom date;
 SELECT @Key=CurrencyPairKey,@OldRegime=MonetaryRegime,@OldRate=PolicyInterestRatePct,@Base=BaseCurrency,@Quote=QuoteCurrency,@Corridor=CorridorName,@ValidFrom=ValidFrom FROM dbo.DimCurrencyPair WITH(UPDLOCK,HOLDLOCK) WHERE PairCode=@PairCode AND IsCurrent=1;
 IF @Key IS NULL THROW 50001,'Active currency pair not found.',1;
 IF @OldRegime<>@MonetaryRegime OR @OldRate<>@PolicyInterestRatePct
 BEGIN
  IF @EffectiveDate<=@ValidFrom THROW 50002,'Effective date must follow current version start date.',1;
  UPDATE dbo.DimCurrencyPair SET ValidTo=DATEADD(day,-1,@EffectiveDate),IsCurrent=0 WHERE CurrencyPairKey=@Key;
  INSERT dbo.DimCurrencyPair(PairCode,BaseCurrency,QuoteCurrency,CorridorName,MonetaryRegime,PolicyInterestRatePct,ValidFrom,ValidTo,IsCurrent) VALUES(@PairCode,@Base,@Quote,@Corridor,@MonetaryRegime,@PolicyInterestRatePct,@EffectiveDate,'99991231',1);
 END;
 COMMIT;
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_ProcessStagedFxRates
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRANSACTION;
 ;WITH SourceRows AS(
  SELECT d.DateKey,cp.CurrencyPairKey,s.SpotRate,ROW_NUMBER() OVER(PARTITION BY d.DateKey,cp.CurrencyPairKey ORDER BY s.StageId DESC) rn
  FROM dbo.StagingDailyFxRates s JOIN dbo.DimDate d ON d.FullDate=s.ObservationDate JOIN dbo.DimCurrencyPair cp ON cp.PairCode=s.PairCode AND s.ObservationDate BETWEEN cp.ValidFrom AND cp.ValidTo
 )
 MERGE dbo.FactDailyFxRates WITH(HOLDLOCK) t USING(SELECT DateKey,CurrencyPairKey,SpotRate FROM SourceRows WHERE rn=1) s ON t.DateKey=s.DateKey AND t.CurrencyPairKey=s.CurrencyPairKey
 WHEN MATCHED THEN UPDATE SET SpotRate=s.SpotRate,LoadedAtUtc=SYSUTCDATETIME()
 WHEN NOT MATCHED THEN INSERT(DateKey,CurrencyPairKey,SpotRate) VALUES(s.DateKey,s.CurrencyPairKey,s.SpotRate)
 OPTION (MAXDOP 1, USE HINT('DISALLOW_BATCH_MODE'));

 ;WITH R AS(SELECT FxFactId,CONVERT(decimal(10,6),(SpotRate-LAG(SpotRate) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey))/NULLIF(LAG(SpotRate) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey),0)) Ret FROM dbo.FactDailyFxRates)
 UPDATE f SET DailyReturnPct=r.Ret FROM dbo.FactDailyFxRates f JOIN R r ON r.FxFactId=f.FxFactId
 OPTION (MAXDOP 1, USE HINT('DISALLOW_BATCH_MODE'));

 ;WITH M AS(
  SELECT FxFactId,
   AVG(SpotRate) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) Avg7,
   AVG(SpotRate) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey ROWS BETWEEN 29 PRECEDING AND CURRENT ROW) Avg30,
   STDEV(DailyReturnPct) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey ROWS BETWEEN 29 PRECEDING AND CURRENT ROW) ReturnSd30,
   AVG(SpotRate) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey ROWS BETWEEN 19 PRECEDING AND CURRENT ROW) Avg20,
   STDEV(SpotRate) OVER(PARTITION BY CurrencyPairKey ORDER BY DateKey ROWS BETWEEN 19 PRECEDING AND CURRENT ROW) PriceSd20
  FROM dbo.FactDailyFxRates
 )
 UPDATE f SET Rolling7DayAvg=m.Avg7, Rolling30DayAvg=m.Avg30, Rolling30DayStdDev=m.ReturnSd30,
    AnnualizedVolatilityPct=ISNULL(m.ReturnSd30,0)*SQRT(252.0)*100.0,
    BollingerUpper20d=m.Avg20+2.0*ISNULL(m.PriceSd20,0),
    BollingerLower20d=m.Avg20-2.0*ISNULL(m.PriceSd20,0)
 FROM dbo.FactDailyFxRates f JOIN M m ON m.FxFactId=f.FxFactId
 OPTION (MAXDOP 1, USE HINT('DISALLOW_BATCH_MODE'));
 TRUNCATE TABLE dbo.StagingDailyFxRates;
 COMMIT;
END;
GO
