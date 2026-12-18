using Microsoft.Data.SqlClient;
using SadcFx.EtlWorker.Workers;
using Testcontainers.MsSql;

namespace SadcFx.Integration.Tests;
public sealed class DatabaseFixture : IAsyncLifetime
{
 private readonly MsSqlContainer _container=new MsSqlBuilder("mcr.microsoft.com/mssql/server:2022-latest").Build();
 public string ConnectionString { get; private set; }="";
 public async Task InitializeAsync()
 {
  await _container.StartAsync();
  await FxMacroEtlWorker.BootstrapAsync(_container.GetConnectionString(), CancellationToken.None);
  ConnectionString=new SqlConnectionStringBuilder(_container.GetConnectionString()){InitialCatalog="SadcFxMacroDwh"}.ConnectionString;
 }
 public async Task DisposeAsync()=>await _container.DisposeAsync();
}
[CollectionDefinition("Database")]
public sealed class DatabaseCollection : ICollectionFixture<DatabaseFixture>;
