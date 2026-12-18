# Power BI setup guide

## Connect

1. Start the stack with `docker compose up --build`.
2. In Power BI Desktop select **Get data → SQL Server**.
3. Use server `localhost,1433` and database `SadcFxMacroDwh`. Choose Import mode for the portfolio report (DirectQuery is also supported).
4. Import `DimDate`, `DimCurrencyPair`, `DimCountry`, `DimMacroIndicator`, `FactDailyFxRates`, and `FactMacroIndicators`.
5. Create one-to-many, single-direction relationships from every dimension key to its corresponding fact key. Mark `DimDate[FullDate]` as the date table.
6. Hide surrogate keys and technical timestamps from report view.

## Measures and parameters

First, in **Modeling → New parameter → Numeric range**, create:

- `Invoice Exposure (ZAR Millions)`: minimum 0, maximum 1000, increment 1, default 10.
- `Forward Cover Cost %`: minimum 0, maximum 20, increment 0.1, default 2.

In DAX Query View run [the complete query](03_PowerBI_DaxMeasures.dax), inspect the preview, then choose **Update model with changes**. Format spot rates to six decimals, the 30D change as a percentage and ZAR measures as currency. Volatility and macro values are already percentage points; use a literal percent suffix, not a 100× multiplier. Use a single-select PairCode slicer on the simulator. Cards need a single pair in context.

## Page 1 — FX Treasury Overview

- KPI cards: Latest Spot Rate, 30D Spot Change %, Current Annualized Volatility %, Volatility Risk Regime.
- Line chart: FullDate vs SpotRate, BollingerUpper20d, BollingerLower20d.
- Matrix by PairCode: spot, 30-day average, volatility, breakout signal.
- PairCode and date slicers.

## Page 2 — SADC Macro Corridors

- Country matrix with CountryName rows, IndicatorName columns and Latest Indicator Value as the value.
- Clustered bar charts comparing indicators by country.
- Pair policy-rate and monetary-regime detail card.

## Page 3 — Hedging Simulator

- Add both What-if parameter slicers.
- Cards: Unhedged Foreign Liability, Hedged Settlement Cost (ZAR), Net Hedging Gain or Loss (ZAR).
- Waterfall chart comparing the unhedged liability, forward cost, and resulting gain/loss.

Refresh after the ETL watermark status reports `Succeeded`. For production, use a Power BI gateway and a least-privileged read-only SQL login rather than `sa`.
