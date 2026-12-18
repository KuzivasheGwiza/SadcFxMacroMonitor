FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet restore src/SadcFx.EtlWorker/SadcFx.EtlWorker.csproj && dotnet publish src/SadcFx.EtlWorker/SadcFx.EtlWorker.csproj -c Release -o /app --no-restore
FROM mcr.microsoft.com/dotnet/runtime:10.0
WORKDIR /app
COPY --from=build /app .
ENTRYPOINT ["dotnet","SadcFx.EtlWorker.dll"]
