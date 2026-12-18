using System.Globalization;
using System.Net.Http.Json;
using SadcFx.EtlWorker.Models;

namespace SadcFx.EtlWorker.Clients;

public sealed class FrankfurterFxClient(HttpClient http)
{
    private sealed record RegionalRate(DateOnly Date, string Quote, decimal Rate);

    public async Task<IReadOnlyList<FxRate>> GetAsync(DateOnly from, DateOnly to, CancellationToken ct, bool regional = false)
    {
        var rows = new List<FxRate>();
        for (var start = from; start <= to; start = start.AddDays(365))
        {
            var end = start.AddDays(364) > to ? to : start.AddDays(364);
            if (regional)
            {
                var url = FormattableString.Invariant($"v2/rates?from={start:yyyy-MM-dd}&to={end:yyyy-MM-dd}&base=ZAR&quotes=BWP,NAD,ZMW");
                var rates = await http.GetFromJsonAsync<RegionalRate[]>(url, ct)
                    ?? throw new InvalidDataException("Empty regional FX response.");
                foreach (var item in rates)
                    rows.Add(new($"ZAR/{item.Quote}", "ZAR", item.Quote, item.Date, item.Rate, "FRANKFURTER_SADC"));
            }
            else
            {
                var url = FormattableString.Invariant($"v1/{start:yyyy-MM-dd}..{end:yyyy-MM-dd}?base=ZAR&symbols=USD,EUR");
                var data = await http.GetFromJsonAsync<FrankfurterResponse>(url, ct)
                    ?? throw new InvalidDataException("Empty Frankfurter response.");
                foreach (var (date, rates) in data.Rates)
                    foreach (var (quote, spot) in rates)
                        rows.Add(new($"ZAR/{quote}", "ZAR", quote, DateOnly.ParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture), spot, "FRANKFURTER_FX"));
            }
        }
        return rows;
    }
}
