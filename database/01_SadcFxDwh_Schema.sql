USE master;
GO
IF DB_ID('SadcFxMacroDwh') IS NULL CREATE DATABASE SadcFxMacroDwh;
GO
USE SadcFxMacroDwh;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET LANGUAGE us_english;
SET DATEFIRST 7;

IF OBJECT_ID('dbo.EtlWatermarks') IS NULL
CREATE TABLE dbo.EtlWatermarks(PipelineName varchar(60) NOT NULL PRIMARY KEY,LastIngestedDate date NOT NULL,LastRunUtc datetime2(3) NULL,RowsProcessed int NOT NULL CONSTRAINT DF_EtlWatermarks_Rows DEFAULT 0,Status varchar(20) NOT NULL);
IF OBJECT_ID('dbo.EtlQuarantineLogs') IS NULL
CREATE TABLE dbo.EtlQuarantineLogs(QuarantineId bigint IDENTITY PRIMARY KEY,PipelineName varchar(60) NOT NULL,SourceKey varchar(50) NOT NULL,ObservationDate date NULL,RawPayloadJson nvarchar(max) NOT NULL,RejectionReason nvarchar(300) NOT NULL,QuarantinedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Quarantine_Utc DEFAULT SYSUTCDATETIME());
IF OBJECT_ID('dbo.StagingDailyFxRates') IS NULL
CREATE TABLE dbo.StagingDailyFxRates(StageId bigint IDENTITY PRIMARY KEY,PairCode varchar(10) NOT NULL,BaseCurrency char(3) NOT NULL,QuoteCurrency char(3) NOT NULL,ObservationDate date NOT NULL,SpotRate decimal(19,6) NOT NULL,SourceFeed varchar(40) NOT NULL,StagedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_StageFx_Utc DEFAULT SYSUTCDATETIME());
IF OBJECT_ID('dbo.StagingMacroIndicators') IS NULL
CREATE TABLE dbo.StagingMacroIndicators(StageId bigint IDENTITY PRIMARY KEY,Iso3Code char(3) NOT NULL,WorldBankCode varchar(30) NOT NULL,CalendarYear int NOT NULL,IndicatorValue decimal(19,4) NOT NULL,StagedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_StageMacro_Utc DEFAULT SYSUTCDATETIME());

IF OBJECT_ID('dbo.DimDate') IS NULL
CREATE TABLE dbo.DimDate(DateKey int NOT NULL PRIMARY KEY,FullDate date NOT NULL UNIQUE,[Year] smallint NOT NULL,[Quarter] tinyint NOT NULL,QuarterName varchar(2) NOT NULL,[Month] tinyint NOT NULL,MonthName varchar(10) NOT NULL,MonthShort char(3) NOT NULL,DayOfMonth tinyint NOT NULL,DayOfWeek tinyint NOT NULL,DayName varchar(10) NOT NULL,IsWeekend bit NOT NULL,IsMonthEnd bit NOT NULL,IsSaPublicHoliday bit NOT NULL);
IF NOT EXISTS(SELECT 1 FROM dbo.DimDate)
BEGIN
 ;WITH Dates AS(SELECT CONVERT(date,'20200101') Dt UNION ALL SELECT DATEADD(day,1,Dt) FROM Dates WHERE Dt<'20301231')
 INSERT dbo.DimDate
 SELECT CONVERT(int,CONVERT(char(8),Dt,112)),Dt,YEAR(Dt),DATEPART(quarter,Dt),CONCAT('Q',DATEPART(quarter,Dt)),MONTH(Dt),DATENAME(month,Dt),LEFT(DATENAME(month,Dt),3),DAY(Dt),DATEPART(weekday,Dt),DATENAME(weekday,Dt),IIF(DATEPART(weekday,Dt) IN(1,7),1,0),IIF(Dt=EOMONTH(Dt),1,0),IIF(FORMAT(Dt,'MM-dd') IN('01-01','03-21','04-27','05-01','06-16','08-09','09-24','12-16','12-25','12-26'),1,0) FROM Dates OPTION(MAXRECURSION 0);
END;

IF OBJECT_ID('dbo.DimCurrencyPair') IS NULL
BEGIN
 CREATE TABLE dbo.DimCurrencyPair(CurrencyPairKey int IDENTITY PRIMARY KEY,PairCode varchar(10) NOT NULL,BaseCurrency char(3) NOT NULL,QuoteCurrency char(3) NOT NULL,CorridorName nvarchar(100) NOT NULL,MonetaryRegime nvarchar(80) NOT NULL,PolicyInterestRatePct decimal(5,2) NOT NULL,ValidFrom date NOT NULL,ValidTo date NOT NULL CONSTRAINT DF_CurrencyPair_ValidTo DEFAULT '99991231',IsCurrent bit NOT NULL CONSTRAINT DF_CurrencyPair_Current DEFAULT 1,CONSTRAINT CK_CurrencyPair_Dates CHECK(ValidFrom<=ValidTo));
 CREATE INDEX IX_DimCurrencyPair_Lookup ON dbo.DimCurrencyPair(PairCode,IsCurrent) INCLUDE(ValidFrom,ValidTo);
END;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.DimCurrencyPair') AND name='UX_CurrentPair')
 CREATE UNIQUE INDEX UX_CurrentPair ON dbo.DimCurrencyPair(PairCode) WHERE IsCurrent=1;
IF NOT EXISTS(SELECT 1 FROM dbo.DimCurrencyPair)
INSERT dbo.DimCurrencyPair(PairCode,BaseCurrency,QuoteCurrency,CorridorName,MonetaryRegime,PolicyInterestRatePct,ValidFrom)
VALUES('ZAR/USD','ZAR','USD','South Africa–United States','SARB Inflation Target (3-6%)',7.75,'20200101'),('ZAR/EUR','ZAR','EUR','South Africa–Euro Area','SARB Free Float',7.75,'20200101'),('ZAR/BWP','ZAR','BWP','South Africa–Botswana','Botswana Crawling Basket Peg',1.90,'20200101'),('ZAR/NAD','ZAR','NAD','South Africa–Namibia','Common Monetary Area (1:1 Peg)',7.25,'20200101'),('ZAR/ZMW','ZAR','ZMW','South Africa–Zambia','BoZ Managed Float',14.00,'20200101');

IF OBJECT_ID('dbo.DimCountry') IS NULL CREATE TABLE dbo.DimCountry(CountryKey int IDENTITY PRIMARY KEY,Iso3Code char(3) NOT NULL UNIQUE,CountryName nvarchar(80) NOT NULL,CurrencyCode char(3) NOT NULL,RegionalBloc varchar(30) NOT NULL);
IF NOT EXISTS(SELECT 1 FROM dbo.DimCountry) INSERT dbo.DimCountry(Iso3Code,CountryName,CurrencyCode,RegionalBloc) VALUES('ZAF','South Africa','ZAR','SADC'),('BWA','Botswana','BWP','SADC'),('NAM','Namibia','NAD','SADC'),('ZMB','Zambia','ZMW','SADC'),('ZWE','Zimbabwe','ZWL','SADC');
IF OBJECT_ID('dbo.DimMacroIndicator') IS NULL CREATE TABLE dbo.DimMacroIndicator(IndicatorKey int IDENTITY PRIMARY KEY,WorldBankCode varchar(30) NOT NULL UNIQUE,IndicatorName nvarchar(120) NOT NULL,Category varchar(40) NOT NULL,UnitOfMeasure varchar(30) NOT NULL);
IF NOT EXISTS(SELECT 1 FROM dbo.DimMacroIndicator) INSERT dbo.DimMacroIndicator(WorldBankCode,IndicatorName,Category,UnitOfMeasure) VALUES('FP.CPI.TOTL.ZG','CPI Inflation','Prices','Percent'),('NY.GDP.MKTP.KD.ZG','GDP Growth','Growth','Percent'),('NE.TRD.GNFS.ZS','Trade of GDP','Trade','Percent of GDP');

IF NOT EXISTS (SELECT 1 FROM dbo.EtlWatermarks WHERE PipelineName='FRANKFURTER_SADC')
 INSERT dbo.EtlWatermarks(PipelineName,LastIngestedDate,Status) VALUES('FRANKFURTER_SADC','20240101','Pending');

IF OBJECT_ID('dbo.FactDailyFxRates') IS NULL
BEGIN
 CREATE TABLE dbo.FactDailyFxRates(FxFactId bigint IDENTITY PRIMARY KEY,DateKey int NOT NULL REFERENCES dbo.DimDate(DateKey),CurrencyPairKey int NOT NULL REFERENCES dbo.DimCurrencyPair(CurrencyPairKey),SpotRate decimal(19,6) NOT NULL,DailyReturnPct decimal(10,6) NULL,Rolling7DayAvg decimal(19,6) NULL,Rolling30DayAvg decimal(19,6) NULL,Rolling30DayStdDev decimal(10,6) NULL,AnnualizedVolatilityPct decimal(10,4) NULL,BollingerUpper20d decimal(19,6) NULL,BollingerLower20d decimal(19,6) NULL,LoadedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Fx_Loaded DEFAULT SYSUTCDATETIME(),CONSTRAINT UQ_Fx_DatePair UNIQUE(DateKey,CurrencyPairKey));
 CREATE NONCLUSTERED COLUMNSTORE INDEX NCCI_FactDailyFxRates_Analytics ON dbo.FactDailyFxRates(DateKey,CurrencyPairKey,SpotRate,DailyReturnPct,Rolling7DayAvg,Rolling30DayAvg,AnnualizedVolatilityPct);
END;
IF OBJECT_ID('dbo.FactMacroIndicators') IS NULL CREATE TABLE dbo.FactMacroIndicators(MacroFactId bigint IDENTITY PRIMARY KEY,CountryKey int NOT NULL REFERENCES dbo.DimCountry(CountryKey),IndicatorKey int NOT NULL REFERENCES dbo.DimMacroIndicator(IndicatorKey),CalendarYear int NOT NULL,IndicatorValue decimal(19,4) NOT NULL,LoadedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Macro_Loaded DEFAULT SYSUTCDATETIME(),CONSTRAINT UQ_Macro UNIQUE(CountryKey,IndicatorKey,CalendarYear));

MERGE dbo.EtlWatermarks AS t USING(VALUES('FRANKFURTER_FX',CONVERT(date,'20240101')),('EXCHANGERATE_SADC',DATEADD(day,-1,CONVERT(date,SYSUTCDATETIME()))),('WORLDBANK_MACRO',CONVERT(date,'20200101'))) s(PipelineName,LastDate) ON t.PipelineName=s.PipelineName WHEN NOT MATCHED THEN INSERT(PipelineName,LastIngestedDate,Status) VALUES(s.PipelineName,s.LastDate,'Pending');
GO
