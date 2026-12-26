# Skjold OS – apper

Torget og alle Skjold-appene på ett sted.

**Android:** last ned [Skjold Torget](../../releases/tag/torget) (`SkjoldButikk.apk`) og åpne fila på telefonen. Torget
installerer og oppdaterer resten. Du kan også hente hver app for seg under.

**iPhone, iPad og Mac:** appene installeres gjennom TestFlight. Apple tillater ikke at de lastes ned som filer herfra.

| App | Android | iPhone og iPad |
|---|---|---|
| Skjold Torget | [Last ned](../../releases/tag/torget) | – |
| Skjold | [Last ned](../../releases/tag/skjold) | TestFlight |
| Musikk | [Last ned](../../releases/tag/musikk) | TestFlight |
| Media | [Last ned](../../releases/tag/media) | TestFlight |
| Media for TV | [Last ned](../../releases/tag/media-tv) | TestFlight (Apple TV) |
| Bilder | [Last ned](../../releases/tag/bilder) | TestFlight |
| Drive | [Last ned](../../releases/tag/drive) | TestFlight |
| Dokument | [Last ned](../../releases/tag/dokument) | TestFlight |
| Regneark | [Last ned](../../releases/tag/regneark) | TestFlight |
| Presentasjon | [Last ned](../../releases/tag/presentasjon) | TestFlight |
| Notater | [Last ned](../../releases/tag/notat) | TestFlight |
| Huske | [Last ned](../../releases/tag/huske) | TestFlight |
| Torden | [Last ned](../../releases/tag/torden) | TestFlight |
| Glimt | [Last ned](../../releases/tag/glimt) | TestFlight |
| Pakker | [Last ned](../../releases/tag/pakker) | TestFlight |
| Finans | [Last ned](../../releases/tag/finans) | TestFlight |
| Skriv | [Last ned](../../releases/tag/skriv) | TestFlight |
| Bifrost (nettleser) | [Last ned](../../releases/tag/bifrost) | – |
| Ikoner | [Last ned](../../releases/tag/ikoner) | – |

## Slik virker det

Appene bygges og signeres i `SebastianKristo/skjold`. `kopier.mjs` henter de ferdige filene hit tre ganger i timen,
kontrollerer sjekksummen og legger hver app i sin egen utgivelse. Filene er identiske, så en app som er installert fra
før, kan oppdateres herfra. Katalogen Torget leser, ligger som `katalog.json` i utgivelsen `torget`.

- **Hente med en gang:** Actions → «Kopier appene» → Run workflow.
- **La være å kopiere en app:** legg den i `utelat.json` med en grunn. Den blir med i katalogen, men lastes ned fra
  `skjold`.

Går en kopiering galt, peker katalogen til `skjold` for den appen til neste kjøring. Tidligere utgaver ligger i `skjold`.
