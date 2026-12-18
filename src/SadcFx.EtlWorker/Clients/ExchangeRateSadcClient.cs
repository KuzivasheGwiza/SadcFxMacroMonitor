using System.Net.Http.Json;
using SadcFx.EtlWorker.Models;

namespace SadcFx.EtlWorker.Clients;
public sealed class ExchangeRateSadcClient(HttpClient http,IConfiguration config,ILogger<ExchangeRateSadcClient> logger)
{
 public async Task<IReadOnlyList<FxRate>> GetLatestAsync(CancellationToken ct)
 {
  var key=config["ExchangeRateApiKey"];
  if(string.IsNullOrWhiteSpace(key)||key=="YOUR_API_KEY_HERE") { logger.LogWarning("ExchangeRate API key is not configured; skipping EXCHANGERATE_SADC."); return []; }
  var data=await http.GetFromJsonAsync<ExchangeRateResponse>($"v6/{Uri.EscapeDataString(key)}/latest/ZAR",ct) ?? throw new InvalidOperationException("ExchangeRate API returned no payload.");
  if(!string.Equals(data.Result,"success",StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("ExchangeRate API reported failure.");
  var date=DateOnly.FromDateTime(DateTimeOffset.FromUnixTimeSeconds(data.Time_Last_Update_Unix).UtcDateTime);
  var currencies=new[]{"BWP","NAD","ZMW","USD"};
  return currencies.Where(data.Conversion_Rates.ContainsKey).Select(c=>new FxRate($"ZAR/{c}","ZAR",c,date,data.Conversion_Rates[c],"EXCHANGERATE_SADC")).ToArray();
 }
}
