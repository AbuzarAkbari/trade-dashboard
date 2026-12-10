# Account Desk · Tradejournaal

Een zelfstandig, Nederlandstalig handelsjournaal voor gesloten trades uit Tradovate en TopstepX. Importeer je eigen bestand en bekijk je resultaten, statistieken en notities. De zijbalk, themakeuze en handelskalender volgen Account Desk. Iedere gebruiker bewaart een eigen journaal in de lokale IndexedDB-database van zijn browser.

![Openingsanimatie, achtergrondtemplate en Overzicht van Account Desk](docs/opening-demo.gif)

Via **Opening & achtergrond** in de zijbalk stel je de tekst van de openingsanimatie, een eigen achtergrondkleur en een eigen achtergrondfoto in (inclusief de ingebouwde achtergrondtemplate, zichtbaarheidsschuif en voorbeeldknop).

## Starten met Docker

Open Docker Desktop, of start Docker Engine met de Compose-plugin. Voer in de repo uit:

```sh
docker compose up --build -d
```

Open [Account Desk op 127.0.0.1:4297](http://127.0.0.1:4297/). Controleer de container met `docker compose ps`. Stop hem met `docker compose down`. Bij een update haal je de nieuwe code op en voer je `docker compose up --build -d` opnieuw uit. [Docker Desktop installeren](https://docs.docker.com/desktop/) · [Docker Compose installeren](https://docs.docker.com/compose/install/)

Docker serveert de dashboardbestanden via Nginx en bindt standaard alleen aan dit apparaat. De trades blijven in IndexedDB op de pc van iedere gebruiker. Voor de trades is geen Docker-volume nodig.

## Starten zonder Docker

Met Node.js 22 en npm, vanuit de repo:

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4297 --strictPort
```

Open hetzelfde [lokale adres](http://127.0.0.1:4297/). Laat het terminalvenster open zolang je het dashboard gebruikt. Stop de preview met **Ctrl+C**. [Node.js downloaden](https://nodejs.org/en/download)

Laat Docker Compose en de Node-preview om de beurt draaien als je hetzelfde adres wilt gebruiken. Als je toch een tweede instantie wilt, gebruik bijvoorbeeld `TRADE_DASHBOARD_PORT=4298` in je shell of zet die variabele in een lokaal `.env`-bestand voor Compose. Een andere hostnaam of poort opent een afzonderlijk journaal.

### Delen als HTML-bestand

Download bij een geslaagde GitHub Actions-run het artifact **trade-journal**, of gebruik `dist/index.html` uit je eigen build. Pak het artifact uit en deel **index.html**. Voor een privé-repo heb je toegang nodig om het artifact zelf te downloaden.

Open het bestand in een gewone browser. Als de browser geen database toelaat voor een los HTML-bestand, serveer het via localhost met een van de twee methoden hierboven, of via een statische host.

Gebruik steeds hetzelfde browserprofiel en hetzelfde adres. Je journaal blijft bestaan na herladen en afsluiten. Voor een overstap naar een andere browser, poort of pc gebruik je **JSON-back-up** in het Dagjournaal.


## Importeren

1. Kies in **Tradovate** voor **Reports → Performance**. Kies in **TopstepX** je account en open **Trades → Export** of **Orders → Export**. Exporteer de gewenste periode als CSV. [TopstepX Exporting Trades](https://help.topstep.com/en/articles/14434175-topstepx)
2. Klik op **Importeer trades** en kies het platform: **Tradovate** of **TopstepX**. Gebruik voor elk account een eigen naam, bijvoorbeeld *Topstep Combine* of *Express Funded*. Gebruik bij herimport van hetzelfde account diezelfde naam. Een accountnaam uit het bestand heeft voorrang.
3. Selecteer een CSV, XLSX, XLS of JSON. Controleer het aantal nieuwe, dubbele en overgeslagen regels. Klik op **Voeg trades toe**.

Iedere geldige rapportregel telt als één gesloten trade of gesloten deeltrade.

Een **TopstepX Orders**-export bevat fills in plaats van trades. Het journaal koppelt openings- en sluitfills per account en contract (FIFO) en berekent de P&L met de puntwaarde van het contract, bijvoorbeeld $2 per punt voor MNQ. Die P&L is bruto, want de Orders-export bevat geen kosten. Posities die buiten de export zijn geopend of nog openstaan worden gemeld en niet meegeteld. Gebruik de Trades-export als je netto P&L wilt. Gebruik de **Tradovate Performance**-export of **TopstepX Trades**-export ook als bron voor Excel en JSON. [Tradovate-platformdocumentatie](https://www.tradovate.com/platform/tradovate-release-notes/) · [Voorbeeldkolommen van een Performance-CSV](https://inquant.app/guides/tradovate-performance-csv)

## Wat je ziet

| Tab | Inhoud |
| --- | --- |
| Overzicht | Totale P&L, winrate, verwachting per trade, cumulatieve P&L en recente trades |
| Dagjournaal | Handelskalender met winst en verlies per dag. Klik op een dag voor bijbehorende trades, prijzen, aantallen en notities. Hier kun je ook een JSON-back-up maken. |
| Accounts | Gekochte accounts, kosten, payouts en netto cashresultaat per valuta |
| Statistieken | Gemiddelde winst en verlies, long- en short-winrate, resultaten per weekdag en maximale reeks verliezen op het overzicht |
| Monte Carlo | 1.000 steekproeven uit de selectie, met instelbaar startsaldo (standaard $500.000) en aantal trades |

Tradefilters gelden voor de tradeweergaven. Accounts heeft een eigen accountfilter. Voor een rondleiding zonder export klik je op **Toon fictief voorbeeld**. Die data worden apart van je journaal gehouden.

## Accounts, kosten en payouts

1. Open **Accounts** en kies **Account toevoegen**. Vul de naam, propfirm, aankoopdatum, fase en status in. Vul eventueel de aankoopprijs in. Die wordt meteen één keer als kostenpost aan dat account gekoppeld.
2. Boek overige uitgaven met **Kosten toevoegen**. Je kunt algemene kosten boeken of ze koppelen aan één account. Wijzig een bestaande boeking met **Bewerk**.
3. Maak een payout aan voor het bijbehorende account. Gebruik **Aangevraagd**, **Ontvangen** of **Afgewezen**. Werk dezelfde payout bij wanneer de status verandert.
4. Gebruik **JSON-back-up** in Accounts of Dagjournaal om trades, notities, accounts en boekingen samen te bewaren. Importeer de JSON via **Importeer trades** om te herstellen. Bestaande account- en boeking-ID’s worden bij herimport overgeslagen.

Het cashresultaat is de som van ontvangen payouts min geboekte kosten. Aangevraagde payouts staan apart, en afgewezen payouts tellen niet mee. De bedragen worden per valuta getoond. De P&L uit je trades blijft apart beschikbaar in Overzicht en Dagjournaal.


## Bestandsformaten en tellingen

- **Tradovate Performance.** Het dashboard leest onder meer `symbol`, `qty`, `buyPrice`, `sellPrice`, `pnl`, `boughtTimestamp` en `soldTimestamp`. Koop vóór verkoop geeft long. Verkoop vóór koop geeft short. Bij gelijke tijden zonder expliciete richting telt de P&L mee, met *Onbekend* als richting.
- **TopstepX Trades.** Het dashboard herkent `ContractName`, `EnteredAt` en `ExitedAt`. Het leest ook `Type`, `Size`, `EntryPrice`, `ExitPrice`, `PnL`, `Fees` en `Commissions`. Als `TradeDay` is ingevuld, gebruikt het dashboard die handelsdag in de kalender, filters en weekdagstatistieken. [TopstepX-voorbeeldkolommen](https://traderonin.com/help/how-to-upload-topstepx-trades) · [Kostenkolommen](https://setupbook.io/blog/import-topstepx-trades-trading-journal)
- **Excel.** Gebruik dezelfde kolomnamen op een of meer werkbladen. Geldige Excel-datumcellen worden herkend.
- **JSON.** Gebruik een lijst of een object met een lijst onder `trades` of `data`. Dezelfde velden als CSV werken. Voor al genormaliseerde gesloten trades gebruik je bijvoorbeeld:

  ```json
  [
    {
      "symbol": "MNQZ6",
      "account": "Demo",
      "side": "Long",
      "qty": 2,
      "entryTime": "2026-10-29T09:35:01",
      "exitTime": "2026-10-29T09:41:10",
      "entryPrice": 20100.25,
      "exitPrice": 20110.75,
      "pnl": 42
    }
  ]
  ```

- **Tijden.** Datums met slashes worden gelezen als maand/dag/jaar. Tijdstippen met offset worden naar UTC omgerekend. Tijden zonder zone behouden de kloktijd uit het bestand. Zonder `TradeDay` volgen de dagstatistieken de sluitdatum.
- **Bedragen.** De app rekent in USD. `netPnl` heeft voorrang. Bij een TopstepX-rapport met `PnL` trekt het dashboard de aanwezige `Fees` en `Commissions` op als kosten en verrekent het totaal één keer. Zonder apart kostenveld wordt `pnl` overgenomen zoals aangeleverd. Winrate is het aandeel winsttrades onder alle gesloten trades, inclusief vlakke trades.
- **Duplicaten.** TopstepX koppelt de `Id` uit het bestand aan de accountnaam. Tradovate gebruikt account, symbool, fill-ID’s en aantal als beide fill-ID’s bekend zijn. In overige gevallen gebruikt het dashboard account, symbool, richting, tijden, aantal, prijzen en P&L.
- **Monte Carlo.** Het model trekt onafhankelijk met teruglegging uit de geselecteerde trade-uitkomsten met dezelfde positiematen. Het rapporteert saldi en drawdown na gesloten trades. [Uitleg van de bootstrapmethode](https://en.wikipedia.org/wiki/Bootstrapping_(statistics)).
- **Privacy.** Geen backend, telemetrie of brokerverbinding. Bestandsinhoud, accounts en notities worden verwerkt in de browser. IndexedDB bewaart trades, notities, accounts, kosten en payouts op schijf per browserprofiel en websiteadres. Bij de overstap worden gegevens van de eerdere preview op hetzelfde adres eenmalig uit lokale browseropslag overgezet. Een JSON-back-up bevat die data en is bedoeld voor persoonlijk herstel.

## Ontwikkelen en testen

```sh
npm ci
npm test
npm run dev -- --host 127.0.0.1 --port 4297
```

De build produceert één zelfstandig HTML-bestand in `dist/index.html`. De browserbundel gebruikt [SheetJS](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) voor CSV en Excel. Archivo is lokaal gebundeld onder de [SIL Open Font License](src/assets/OFL.txt).
