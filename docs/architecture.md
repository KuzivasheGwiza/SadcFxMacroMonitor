# Architecture and financial specifications

## Data flow

```mermaid
sequenceDiagram
  participant Timer as 6-hour scheduler
  participant APIs as Public APIs
  participant Worker as ETL worker
  participant Stage as SQL staging
  participant DWH as Star schema
  Timer->>Worker: Trigger cycle
  Worker->>APIs: Resilient HTTP requests
  Worker->>Worker: Validate observations
  Worker->>Stage: SqlBulkCopy valid FX
  Worker->>DWH: Quarantine invalid FX
  Worker->>DWH: Process staging and MERGE macro
  Worker->>DWH: Update watermarks
```

The grain of `FactDailyFxRates` is one currency pair on one observation date. The grain of `FactMacroIndicators` is one country, indicator, and calendar year. `DimCurrencyPair` is SCD Type 2; an FX observation resolves the version whose closed validity interval contains its date.

## Formula specifications

- Daily return: `(spot[t] - spot[t-1]) / spot[t-1]`.
- 7- and 30-day moving averages: arithmetic means over 7 and 30 observations, including the current row.
- Annualized volatility: sample standard deviation of the latest 30 daily returns × `sqrt(252)` × 100.
- Bollinger bands: 20-observation spot average ± two sample standard deviations of spot.
- 30-day spot change: `(latest spot - spot 30 days earlier) / spot 30 days earlier`.
- Hedged settlement cost: invoice exposure × `(1 + forward cover cost %)`. The net gain/loss is unhedged liability less hedged cost.

Window frames are observation-based, not calendar-day frames. A sparse series therefore uses the latest N available trading observations.

## Operational design

All database mutations are parameterized. Stored procedures use `XACT_ABORT`, explicit transactions, and update locks for concurrent SCD changes. The process procedure deduplicates staging by retaining the newest stage record for each date/pair. SQL scripts are idempotent and executed from `master`, enabling zero-touch startup.

Compose requires an externally provided SQL password. Keep the local stack bound to loopback. For shared deployments, separate bootstrap, ingestion and read-only identities, terminate TLS, authenticate access, and supply secrets through a secrets manager.

## App and semantic model

The browser and DAX use foreign currency per ZAR. With invoice exposure E in rand, the foreign principal is E × prior spot. Unhedged ZAR settlement is that principal divided by the latest spot. The prior spot is the last available observation on or before the 30-calendar-day cutoff. Forward cost is expressed in percentage points, so 2 means 2%. The comparison is retrospective, not a forecast. Single-pair DAX measures anchor on the latest fact in the filter context, not the end of the 2030 calendar.

The dashboard requests up to 400 calendar days of data in one series query. The separate history endpoint accepts a count of observations. Status counts rejected rows over 24 hours. The worker replays recent dates to pick up revisions; if enabled, ExchangeRate snapshots run after Frankfurter and replace matching pair/date values. Policy rates are illustrative seed values, not a live policy feed. The holiday flag covers only the fixed dates specified for this model.

## Star schema

```mermaid
erDiagram
  DimDate ||--o{ FactDailyFxRates : DateKey
  DimCurrencyPair ||--o{ FactDailyFxRates : CurrencyPairKey
  DimCountry ||--o{ FactMacroIndicators : CountryKey
  DimMacroIndicator ||--o{ FactMacroIndicators : IndicatorKey
```
