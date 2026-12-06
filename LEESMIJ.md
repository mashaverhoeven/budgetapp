# Budget-app: installeren op je iPhone

De app heeft drie tabbladen: **Vaste lasten** (per maand afvinken), **Bestellingen** en **Retouren**. Daarnaast is er een tabblad **Backup**.
Al je gegevens staan alleen op je telefoon en gaan niet naar een server.

Je kunt de app op twee manieren installeren. Kies er één: elke manier bewaart zijn eigen gegevens. Wil je later wisselen, zet je gegevens dan over met *Backup exporteren* en daarna *Backup terugzetten*.

| | A. Web-app op je beginscherm | B. Getekende app (.ipa) via Sideloadly |
|---|---|---|
| Moeilijkheid | 5 minuten | ±30 minuten, eenmalig |
| Nodig | Gratis Netlify- of GitHub-account | GitHub-account, Apple ID, Sideloadly, USB-kabel |
| Verloopt? | Nee | Met een gratis Apple ID na **7 dagen** opnieuw ondertekenen (met betaald developer-account na 1 jaar) |
| Werkt offline | Ja | Ja |

**Advies:** begin met A. Kies B alleen als je per se een "echte" getekende app wilt.

---

## A. Web-app (aanbevolen)

1. Ga op je pc naar **app.netlify.com/drop** en maak een gratis account aan.
2. Sleep de map **`www`** naar de pagina. Je krijgt daarna een link, bijvoorbeeld `https://iets-iets.netlify.app`.
3. Open die link op je iPhone in **Safari**.
4. Tik op het deel-icoon (vierkant met pijl omhoog) en kies **Zet op beginscherm**.
5. Klaar. Vanaf nu open je de app via het icoon op je beginscherm.

*Gebruik je liever GitHub?* Zet de bestanden in een repository (zie B, stap 1). Ga daarna naar **Settings → Pages → Source: GitHub Actions**. De workflow "Web-app online zetten" zet de app dan op `https://<jouwnaam>.github.io/<repo>/`.

## B. Getekende iPhone-app (.ipa)

Een iPhone-app kan alleen op een Mac gebouwd worden. Je hebt Windows, daarom bouwt **GitHub** de app gratis op een Mac in de cloud. Daarna onderteken en installeer je hem met **Sideloadly** op je pc.

### 1. De app laten bouwen
1. Maak een gratis account op github.com en maak een **nieuwe repository** (bijv. `budget-app`).
   - Een *public* repository is gratis en onbeperkt. Let op: de code bevat dan je huurbedrag en je gemeente als voorbeeldgegevens (in `www/app.js`, functie `seed`). Wil je dat niet, haal ze daar dan weg of kies *private*. Bij *private* heb je per maand een beperkt aantal gratis Mac-bouwminuten. Dat is ruim genoeg voor een paar bouwrondes per maand.
2. Upload **alle bestanden uit deze map**, inclusief de map `.github`. Dat gaat het makkelijkst met **GitHub Desktop**. Upload je via de website, controleer dan dat `.github/workflows` erin staat.
3. Ga naar het tabblad **Actions** → **iPhone-app bouwen (.ipa)** → **Run workflow**.
4. Na ongeveer 5–10 minuten staat onderaan de run een download **Budget-ipa**. Pak die zip uit: daarin zit **Budget.ipa**.

### 2. Installeren met Sideloadly (Windows)
1. Installeer **iTunes** en **iCloud** via de website van Apple (de *web*-versies, dus niet uit de Microsoft Store). Installeer daarna **Sideloadly** (sideloadly.io).
2. Sluit je iPhone met een kabel aan en tik op de telefoon op **Vertrouw deze computer**.
3. Open Sideloadly, sleep **Budget.ipa** erin, vul je **Apple ID** in en klik op **Start**.
4. Ga op je iPhone naar:
   - **Instellingen → Privacy en beveiliging → Ontwikkelaarsmodus** → aan (je telefoon herstart).
   - **Instellingen → Algemeen → VPN en apparaatbeheer** → tik op je Apple ID → **Vertrouw**.
5. Open de app.

**Na 7 dagen** (gratis Apple ID) start de app niet meer. Herhaal dan stap 3 in Sideloadly met hetzelfde .ipa-bestand. Je gegevens blijven behouden. Sideloadly kan dit ook automatisch doen via de optie *auto-refresh*, zolang je pc en telefoon op hetzelfde wifi-netwerk zitten.

---

## Wat zit er al in

- **Huur – Omnia, € 989,48** op de 1e. Valt de 1e in het weekend of op een bankfeestdag (1 januari, Goede Vrijdag, 2e paasdag, 1 mei, kerst), dan schuift de verwachte datum door naar de eerstvolgende werkdag. Op die dagen verwerken banken geen incasso's.
- **Gemeentelijke lasten – Gemeente Amersfoort, € 37,40**, "rond de 30e", alleen van februari t/m november. In februari wordt dat de laatste dag van de maand.
- Lege regels die je zelf invult: Zorgverzekering, Energie, Water, Internet & tv, Mobiel abonnement, Verzekeringen. Je kunt ze hernoemen, verwijderen of nieuwe toevoegen.

## Zo gebruik je het

- **Afvinken:** tik op het rondje. De datum van afschrijving wordt automatisch ingevuld.
- **Datum of bedrag aanpassen:** tik op de regel. Je kunt per maand een afwijkend bedrag invullen, bijvoorbeeld als je energierekening verandert.
- **Een vaste last bewerken:** tik op de regel en daarna op **Vaste last bewerken**. Daar stel je de dag, de weekendregel en de maanden in.
- **Achteraf betalen:** kies je bij een bestelling "Achteraf betalen", dan zet de app de betaling op "Nog betalen" met een betaaldatum 30 dagen later.
- **Retour aanmelden:** open een bestelling en tik op **Retour aanmelden**. Winkel, artikel en bedrag worden dan overgenomen.
- **Rode bolletjes** op de tabbladen tellen wat nog openstaat: vaste lasten waarvan de datum voorbij is, bestellingen die je nog moet betalen en retouren waarvan je het geld nog niet terug hebt.
- **Maak af en toe een backup** (tabblad Backup) naar iCloud Drive of je mail.

## Mappen
- `www/`: de app zelf (HTML/JS). Pas je hier iets aan, dan bouwt GitHub automatisch een nieuwe versie.
- `ios/`: het iPhone-project (Capacitor).
- `.github/workflows/`: de bouwstappen voor de .ipa en voor GitHub Pages.
