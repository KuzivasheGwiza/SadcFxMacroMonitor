using SadcFx.EtlWorker.Clients;
using SadcFx.EtlWorker.Workers;

var builder=Host.CreateApplicationBuilder(args);
builder.Services.AddHttpClient<FrankfurterFxClient>(c=>c.BaseAddress=new("https://api.frankfurter.dev/")).AddStandardResilienceHandler();
builder.Services.AddHttpClient<ExchangeRateSadcClient>(c=>c.BaseAddress=new("https://v6.exchangerate-api.com/")).RemoveAllLoggers().AddStandardResilienceHandler();
builder.Services.AddHttpClient<WorldBankMacroClient>(c=>c.BaseAddress=new("https://api.worldbank.org/")).AddStandardResilienceHandler(options =>
{
    options.AttemptTimeout.Timeout = TimeSpan.FromSeconds(45);
    options.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(95);
    options.CircuitBreaker.SamplingDuration = TimeSpan.FromMinutes(2);
});
builder.Services.AddHostedService<FxMacroEtlWorker>();
await builder.Build().RunAsync();
