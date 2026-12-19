# SADC FX Volatility & Macroeconomic Trade Monitor

[![Warehouse CI](https://github.com/KuzivasheGwiza/SadcFxMacroMonitor/actions/workflows/ci.yml/badge.svg)](https://github.com/KuzivasheGwiza/SadcFxMacroMonitor/actions/workflows/ci.yml)

How much would a currency movement have changed the cost of a supplier invoice? This dashboard compares historical settlements with a 30-day forward cover scenario, tracks five ZAR currency pairs and displays macroeconomic indicators for Southern African economies.

A **.NET 10 ETL worker** loads public data into a **SQL Server 2022 star schema**. You can explore the results in the browser, export a CSV or connect Power BI.

[Explore the Power BI project](#power-bi) · [See the hedge simulator](docs/images/hedge.png) · [Run locally](#quickstart)

## Dashboard preview

These screenshots use the web application with **synthetic rates** supplied through a local mock API. The numbers illustrate the workflow and do not represent historical market data.

![Market overview showing a six-month ZAR/USD chart with a moving average, five pairs and volatility from sample rates](docs/images/overview.png)

[Inspect the FX analytics screen](docs/images/fx.png) · [Compare settlement costs](docs/images/hedge.png)

In the [sample invoice](docs/images/hedge.png), forward cover at 2% would have cost about **R48,209 more** than settling at the simulated spot rate. The simulator shows both costs so you can check the difference.

## Follow a rate through the pipeline

1. The [scheduled worker](src/SadcFx.EtlWorker/Workers/FxMacroEtlWorker.cs) fetches observations every six hours and rereads recent dates to capture corrections.
2. The [warehouse loader](src/SadcFx.EtlWorker/Workers/WarehouseLoader.cs) records rejected rates with a reason and bulk loads accepted rows into staging.
3. The [SQL procedures](database/02_SadcFxDwh_Procedures.sql) match each observation to the currency pair version valid on that date and calculate rolling averages and volatility.
4. The [integration tests](tests/SadcFx.Integration.Tests/DatabasePipelineTests.cs) check historical keys and calculations. A [separate test](tests/SadcFx.Integration.Tests/EtlQuarantineTests.cs) checks what happens to invalid observations.

[Data model and formulas](docs/architecture.md) · [Power BI setup](powerbi/POWERBI_SETUP_GUIDE.md) · [Docker setup](#quickstart)

## Run locally on Windows

With the .NET 10 SDK and a local SQL Server 2022 default instance, run `.\Start-Monitor.ps1` from PowerShell. Open [Market overview](http://localhost:8086/). The script starts both processes, uses Windows authentication, and stops its worker when the API exits. Use `-Port 8087` to change the port. For a named instance set `ConnectionStrings__Warehouse` first; the database name must be `SadcFxMacroDwh`. The bootstrap identity needs permission to create this database and apply the schema.

The first backfill may take a few minutes. Check **Pipeline health** for individual feed results. Click a pair to change the chart, toggle the overlays, or use the chart’s left/right keys to inspect observations. **FX analytics** exports the selected period. **Hedge simulator** compares settlement today with a 30-day forward scenario. Refresh reloads the warehouse; it does not call the upstream feeds.

## Architecture

```mermaid
flowchart LR
  F[Frankfurter API] --> W[.NET ETL Worker]
  E[ExchangeRate API] --> W
  B[World Bank API] --> W
  W --> Q[(Quality quarantine)]
  W --> S[(SQL staging)]
  S --> D[(SadcFxMacroDwh)]
  D --> A[Analytics API]
  A --> UI[Browser dashboard]
  D --> P[Power BI]
```

```mermaid
erDiagram
  DimDate ||--o{ FactDailyFxRates : DateKey
  DimCurrencyPair ||--o{ FactDailyFxRates : CurrencyPairKey
  DimCountry ||--o{ FactMacroIndicators : CountryKey
  DimMacroIndicator ||--o{ FactMacroIndicators : IndicatorKey
  DimCurrencyPair {
    int CurrencyPairKey PK
    string PairCode
    date ValidFrom
    date ValidTo
    bool IsCurrent
  }
```

The worker runs immediately and every six hours. HTTP clients have standard retry, timeout, and circuit-breaker policies. FX observations pass a quality gate before `SqlBulkCopy`; invalid payloads are retained in quarantine. The warehouse uses SCD Type 2 currency-pair history, temporal surrogate-key resolution, a nonclustered columnstore analytics index, and SQL window functions.

## Quickstart

For the container alternative, use Docker Desktop with Linux containers. Set a strong, unique `SQL_SA_PASSWORD` in the environment or an ignored `.env` using [.env.example](.env.example) as the template. Use a connection-string-safe value. Set `APP_PORT` or `SQL_PORT` if 8080 or 1433 is occupied. Do not run both stacks against the same database.

```bash
docker compose up --build
```

Open the [dashboard](http://localhost:8080/) or [Scalar](http://localhost:8080/scalar/v1) on the default Compose port. The ExchangeRate feed is skipped safely until `EXCHANGE_RATE_API_KEY` is supplied; [Frankfurter](https://frankfurter.dev/) supplies USD/EUR via v1 and BWP/NAD/ZMW reference history via v2. World Bank indicators are annual and may have different reporting years. These are reference data, not executable quotes. The bundled SQL Developer configuration and unauthenticated, loopback-bound API are for local use.

## API

```bash
curl http://localhost:8080/api/v1/fx/latest
curl http://localhost:8080/api/v1/fx/series
curl "http://localhost:8080/api/v1/fx/history/ZAR/USD?days=90"
curl http://localhost:8080/api/v1/macro/corridors
curl http://localhost:8080/api/v1/etl/status
```

## Development and tests

.NET 10 SDK and a running Docker engine are required. Tests start an isolated SQL Server 2022 container. [Replay and quarantine tests](tests/SadcFx.Integration.Tests/EtlQuarantineTests.cs) check that corrected rates replace old values and rejected batches leave the last accepted date intact.

Run `bash scripts/smoke-compose.sh` with Docker Compose, OpenSSL, curl and jq for an independent stack check. It builds both images, starts a disposable SQL Server instance and checks that the API can read all five seeded pairs. It removes its own project and volume on exit. External market feeds can be offline during the check.

```bash
dotnet restore
dotnet build --no-restore
dotnet test --no-build
```

The SQL bootstrapper splits scripts on standalone `GO` batches and can safely rerun them. No API key or production secret is committed.

## Power BI

[Download the editable Power BI project (ZIP)](https://raw.githubusercontent.com/KuzivasheGwiza/SadcFxMacroMonitor/main/powerbi/SadcFX-PowerBI.zip) · [Browse the source](powerbi/SadcFX/) · [Connection guide](powerbi/SadcFX/README.md)

The three pages cover exchange rates, macroeconomic indicators and the hedge simulator. The model includes 18 measures and two adjustable inputs. Extract the entire ZIP and open `SadcFX.pbip` in Power BI Desktop. Refresh it against your local SQL Server warehouse. The report definitions passed schema checks. Desktop rendering and the first database refresh remain unverified.

For a manual build, see the [setup guide](powerbi/POWERBI_SETUP_GUIDE.md), [DAX measures](powerbi/03_PowerBI_DaxMeasures.dax) and [financial definitions](docs/architecture.md).

## Repository map

- `database/`: idempotent warehouse DDL, seeds, SCD2, and analytics procedures.
- `src/SadcFx.EtlWorker/`: resilient ingestion, validation, bulk loading, and scheduling.
- `src/SadcFx.AnalyticsApi/`: parameterized Dapper read API and OpenAPI/Scalar UI.
- `tests/SadcFx.Integration.Tests/`: Testcontainers SQL Server integration tests.
- `powerbi/`: editable report, semantic model, measures and setup guides.
