using System.Net.Http.Json;
using SadcFx.EtlWorker.Models;

namespace SadcFx.EtlWorker.Clients;
public sealed class WorldBankMacroClient(HttpClient http)
{
 private static readonly string[] Indicators=["FP.CPI.TOTL.ZG","NY.GDP.MKTP.KD.ZG","NE.TRD.GNFS.ZS"];
 public async Task<IReadOnlyList<MacroObservation>> GetAsync(CancellationToken ct)
 {
  var result=new List<MacroObservation>();
  foreach(var code in Indicators)
  {
   var payload=await http.GetFromJsonAsync<System.Text.Json.JsonElement>($"v2/country/ZAF;BWA;NAM;ZMB;ZWE/indicator/{code}?format=json&per_page=500&date=2018:2026",ct);
   if(payload.ValueKind!=System.Text.Json.JsonValueKind.Array||payload.GetArrayLength()<2)
    throw new InvalidDataException($"Invalid World Bank response for {code}.");
   foreach(var p in payload[1].EnumerateArray()) if(p.GetProperty("value").ValueKind==System.Text.Json.JsonValueKind.Number)
    result.Add(new(p.GetProperty("countryiso3code").GetString()!,code,int.Parse(p.GetProperty("date").GetString()!),p.GetProperty("value").GetDecimal()));
  }
  return result;
 }
}
