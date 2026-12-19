# SADC FX Monitor · Power BI project

Open the report in Power BI Desktop on Windows. It uses Import mode and reads the six warehouse tables in [SadcFxMacroMonitor](https://github.com/KuzivasheGwiza/SadcFxMacroMonitor). The project contains no passwords, cached rows or sample market prices.

## First refresh

1. Follow the [repository quickstart](https://github.com/KuzivasheGwiza/SadcFxMacroMonitor#quickstart) to start SQL Server and the ETL worker. Wait for successful loads in **Pipeline health**.
2. Extract the entire archive or clone the repository. Keep `SadcFX.Report` and `SadcFX.SemanticModel` next to `SadcFX.pbip`.
3. The default server is `localhost,1433` and the database is `SadcFxMacroDwh`. For a different instance or port, replace all six occurrences of `localhost,1433` in `SadcFX.SemanticModel/model.bim` before opening the project.
4. Open `SadcFX.pbip` in a recent Power BI Desktop version with PBIP and PBIR support. Choose **Refresh**. When prompted, use a SQL Server or Windows account with read access to the warehouse. Keep credentials outside the project.
5. Compare a spot rate and its observation date with the same pair in the local web dashboard. Check the selected date range if they differ. A blank chart can mean the pair or indicator still needs to be selected.

## Explore the report

| Page | Try this |
| --- | --- |
| FX treasury overview | Select one currency pair and a date range. Compare spot with the 30-day average and check when it crosses a 20-day band. |
| SADC macro indicators | Select one indicator before comparing countries. Check the year and unit beside each observation. Different countries can have different latest years. |
| Hedge simulator | Select a pair. Change the invoice amount in millions of rand or the cost of forward cover in percentage points. The defaults are R10 million and 2%. |

The simulator uses the last available observation on or before the date 30 calendar days before the latest rate. It subtracts the covered cost from the uncovered cost. Positive values mean cover would have cost less under the scenario. It excludes spreads, fees and funding costs.

## Model

The date and currency pair dimensions filter daily rates. Country and indicator dimensions filter annual observations. The two scenario parameters are disconnected tables. Measures are included in the model. The separate DAX script is for building a report manually.

The report definitions were validated against Microsoft JSON schemas. The project still needs a first refresh and visual check in Power BI Desktop against a running SQL Server instance.
