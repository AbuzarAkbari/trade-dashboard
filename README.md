# Account Desk · Tradovate

Een zelfstandig, Nederlandstalig handelsjournaal voor gesloten trades uit Tradovate. Importeer je eigen bestand en bekijk je resultaten, statistieken en notities. De zijbalk, themakeuze en handelskalender volgen Account Desk. Iedere gebruiker bewaart een eigen journaal in de lokale IndexedDB-database van zijn browser.

## Openen

1. Download bij een geslaagde GitHub Actions-run het artifact **trade-journal**. Voor een privé-repo heb je toegang nodig om het artifact zelf te downloaden.
2. Pak het ZIP-bestand uit. Het bevat één HTML-bestand dat je direct kunt delen. Open het in een gewone browser. Als de browser geen database toelaat voor een los bestand, serveer het bestand via localhost of een statische website.
3. Gebruik steeds hetzelfde browserprofiel en hetzelfde adres, inclusief de poort. De database blijft bestaan na herladen en afsluiten. Maak een **JSON-back-up** via het Dagjournaal om het journaal naar een andere browser of pc mee te nemen.

## Importeren

1. Ga in Tradovate naar **Reports → Performance**. Kies je account en periode en download het rapport als CSV.
2. Klik op **Importeer trades**. Geef het account eventueel een eigen naam, bijvoorbeeld *Sim* of *Evaluatie*. Gebruik bij overlappende rapporten van dat account steeds dezelfde naam. Een accountnaam uit het bestand heeft voorrang.
3. Selecteer een CSV, XLSX, XLS of JSON. Controleer het aantal nieuwe, dubbele en overgeslagen regels. Klik op **Voeg trades toe**.

Rapporten van het type **Performance** bevatten gematchte koop- en verkooptransacties. Iedere geldige rapportregel telt als één gesloten trade of gesloten deeltrade. Gebruik de Performance-export als bron voor Excel en JSON. Een export met alleen Orders of Fills heeft een andere structuur. [Tradovate-platformdocumentatie](https://www.tradovate.com/platform/tradovate-release-notes/) · [Voorbeeldkolommen van een Performance-CSV](https://inquant.app/guides/tradovate-performance-csv)

## Wat je ziet

| Tab | Inhoud |
| --- | --- |
| Overzicht | Totale P&L, winrate, verwachting per trade, cumulatieve P&L en recente trades |
| Dagjournaal | Handelskalender met winst en verlies per dag. Klik op een dag voor bijbehorende trades, prijzen, aantallen en notities. Hier kun je ook een JSON-back-up maken. |
| Statistieken | Gemiddelde winst en verlies, long- en short-winrate, resultaten per weekdag en maximale reeks verliezen op het overzicht |
| Monte Carlo | 1.000 steekproeven uit de selectie, met instelbaar startsaldo (standaard $500.000) en aantal trades |

Filters gelden voor alle tabbladen. Voor een rondleiding zonder export klik je op **Toon fictief voorbeeld**. Die data worden apart van je journaal gehouden.

## Bestandsformaten en tellingen

- **Tradovate Performance.** Het dashboard leest onder meer `symbol`, `qty`, `buyPrice`, `sellPrice`, `pnl`, `boughtTimestamp` en `soldTimestamp`. Koop vóór verkoop geeft long. Verkoop vóór koop geeft short. Bij gelijke tijden zonder expliciete richting telt de P&L mee, met *Onbekend* als richting.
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

- **Tijden.** Datums met slashes worden gelezen als maand/dag/jaar, volgens het Tradovate-voorbeeld. Tijden zonder zone behouden de kloktijd uit het bestand. Tijden met offset worden naar UTC omgerekend. Gebruik één tijdzone in overlappende exports. Dag- en weekdagstatistieken volgen de weergegeven sluitdatum.
- **Bedragen.** De app rekent in USD. `netPnl` heeft voorrang. Anders wordt opgegeven commissie afgetrokken van `pnl`. Zonder apart kostenveld wordt `pnl` overgenomen zoals aangeleverd. Winrate deelt winsttrades door alle gesloten trades, inclusief vlakke trades.
- **Duplicaten.** Met beide fill-ID’s vergelijkt de app account, symbool, fill-ID’s en aantal. Anders vergelijkt de app account, symbool, richting, tijden, aantal, prijzen en P&L. Identieke regels zonder fill-ID’s gelden als dezelfde trade.
- **Monte Carlo.** Het model trekt onafhankelijk met teruglegging uit de geselecteerde trade-uitkomsten met dezelfde positiematen. Het rapporteert saldi en drawdown na gesloten trades. [Uitleg van de bootstrapmethode](https://en.wikipedia.org/wiki/Bootstrapping_(statistics)).
- **Privacy.** Geen backend, telemetrie of brokerverbinding. Bestandsinhoud, accounts en notities worden verwerkt in de browser. IndexedDB bewaart trades en notities op schijf per browserprofiel en websiteadres. Bij de overstap worden gegevens van de eerdere preview op hetzelfde adres eenmalig uit lokale browseropslag overgezet. Een JSON-back-up bevat die data en is bedoeld voor persoonlijk herstel.

## Lokaal ontwikkelen

Met Node.js 20 of hoger:

```sh
npm ci
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4297 --strictPort
```

Open daarna [de lokale preview](http://127.0.0.1:4297/). Gebruik bij het ontwikkelen eventueel npm run dev met dezelfde host en poort.

De build produceert één zelfstandig HTML-bestand in `dist/index.html`. Een statische host kan hetzelfde bestand direct serveren. De browserbundel gebruikt [SheetJS](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) voor CSV en Excel.

Het lettertype Archivo is lokaal gebundeld onder de [SIL Open Font License](src/assets/OFL.txt).
