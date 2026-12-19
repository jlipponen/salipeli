# Salipeli – Määrittelydokumentti (toteutusvalmis suunnitelma)

**Versio:** 1.0 (pohjana GDD v0.2)
**Päivämäärä:** 19.12.2026
**Tavoite:** Pelattava MVP kello 15:30 mennessä
**Tila:** Valmis siirrettäväksi tekniseen toteutukseen. Kohdat merkitty **[VAHVISTA]** perustuvat oletukseen ja vaativat vahvistuksen.

---

## 1. Yhteenveto

Salipeli on mobiilille optimoitu, isometrinen pikselityylinen kuntosalisimulaatio. Pelaaja valitsee hahmon, kiertää salin laitteilta toisille, valitsee painon ja toistot sekä yrittää maksimoida pisteensä piilotetulla energiamäärällä. Pisteitä saa tasapainoisesta "unelmatreenistä" ja muiden salikävijöiden (NPC) ihailusta. Pisteitä menetetään epäonnistuneista sarjoista ja salietiketin rikkomisesta (esim. nostolavan edestä kulkeminen). Tulokset menevät yhteiseen globaaliin tulostauluun.

### 1.1 Lukitut tekniset päätökset

| Aihe | Päätös |
| --- | --- |
| Laitteet | Puhelin, **vaakasuunta**, kosketusohjaus. Työpöytäselain toimii sivutuotteena (hiiri = kosketus). |
| Ohjaus | Napautus kohteeseen: hahmo kävelee automaattisesti laitteelle tai pisteeseen. Ei virtuaalitattia. |
| Pelimoottori | Phaser 3 + TypeScript, rakennustyökalu Vite. |
| Hostaus | AWS: S3 (yksityinen) + CloudFront (OAC) staattiselle pelille. |
| Tulostaulu | Yhteinen globaali: API Gateway (HTTP API) + Lambda (Node.js, TypeScript) + DynamoDB. |
| Pelaajan tunnistus | Nimimerkki ilman kirjautumista. Palvelin tarkistaa pisteiden järkevyyden ja rajoittaa lähetystiheyttä. |
| Yleisö ja kieli | Julkinen linkki, suomi. Tekstit eriytetään kielitiedostoon, jotta englanti on lisättävissä myöhemmin. |
| Infra koodina | AWS SAM (yksi `template.yaml`), sama työtapa kuin Voice API -projektissa. |

### 1.2 Tuettavat laitteet ja selaimet **[VAHVISTA]**

- iOS Safari 16 ja uudemmat (iPhone 11 tai uudempi).
- Android Chrome, kaksi viimeisintä pääversiota, keskitason laite vuodelta 2020 tai uudempi.
- Työpöytä: Chrome, Edge, Firefox ja Safari uusimmat versiot.
- Tavoite: vähintään 30 fps keskitason puhelimella. Latauskoko alle 5 Mt (ensilataus). Toimii ilman asennusta.

---

## 2. Pelisilmukka

1. Aloitusnäkymä: nimimerkki (3–12 merkkiä), hahmonvalinta, "Aloita treeni". Linkki tulostauluun.
2. Pelaaja napauttaa laitetta tai nostopaikkaa. Hahmo kävelee sinne.
3. Laitteella avautuu paneeli: liikkeen valinta, **paino** (±-painikkeet, askel 2,5 kg) ja **toistot** (1–15).
4. Valinnainen **Rähise**-painike: kuluttaa 5 energiaa ja antaa 60 sekunnin boostin.
5. "Tee sarja": animaatio (kesto noin toistot × 0,5 s), sitten tulos puhekuplana ja pistepoksahduksena (+/–). Energiamäärää ei näytetä.
6. Pelaaja jatkaa valitsemalla uuden laitteen. Treeni päättyy, kun energia on 0 tai pelaaja painaa "Lopeta treeni".
7. Loppunäkymä: pistelaskelma, arvonimi, sijoitus tulostaulussa, "Jaa tulos" ja "Uusi treeni".

Tavoiteaika yhdelle treenille on 6–10 minuuttia.

---

## 3. Hahmot ja tilastot

Kolme kyvykkyyttä: **Liikkuvuus (L)**, **Voima (V)** ja **Taito (T)**. Jokaisella hahmolla L+V+T = **15**. Jokainen arvo on vähintään 1 ja enintään 10.

Esimerkkihahmot (nimet ja ulkonäkö viimeistellään visuaalivaiheessa):

| Hahmo | L | V | T | Pelityyli |
| --- | --- | --- | --- | --- |
| Tasapaino-Tuuli | 5 | 5 | 5 | Helppo aloittaa, ei lukittuja liikkeitä. |
| Möykky-Make | 2 | 9 | 4 | Isot painot, mutta tekniset liikkeet lukossa. |
| Joustava-Jonna | 8 | 2 | 5 | Kaikki liikkeet auki, painot pieniä. |
| Kaikkitietävä-Timo | 6 | 3 | 6 | Tekninen show-off-pelaaja. |

---

## 4. Laskentamalli

Kaikki vakiot ovat tiedostossa `balance.json`, jotta tasapainotus onnistuu ilman koodimuutoksia. Laskenta on yhdessä jaetussa moduulissa (`shared/scoring.ts`), jota käyttävät sekä peli että palvelin.

### 4.1 Piiloenergia

- Aloitusenergia `E = 100`. Pelaajalle ei näytetä lukua, vain visuaalinen vihje (kohta 7.3).
- Sarjan energiakulutus: `kulutus = c × toistot × (0,5 + I)`, missä `c` on liikkeen kerroin ja `I` kuormitus (alla).
- Epäonnistunut sarja kuluttaa 1,2-kertaisesti.
- Energia ei palaudu itsestään. Palautusta voi saada vain salin proteiinibaarista (WOW-ominaisuus, kohta 10).

### 4.2 Kuormitus ja lukitut liikkeet

- Henkilökohtainen maksimipaino liikkeelle: `Wmax = Wperus × (0,4 + 0,12 × V)`. Esimerkki: V=5 antaa kertoimen 1,0.
- Kuormitus `I = paino / Wmax`. Suurin sallittu `I` on 1,25.
- Liike on **lukittu**, jos `L < L_vaatimus`. Lukittu liike näkyy harmaana ja siinä näkyy lukko ("Liikkuvuus ei riitä").

### 4.3 Epäonnistumistodennäköisyys

```
p_taito     = 0,50 × (10 − T) / 9          (T=1 → 50 %, T=10 → 0 %)
p_kuorma    = max(0, I − 0,75) × 1,2
p_väsymys   = max(0, 0,35 − E/100) × 1,2
p_raja      = 0,10 jos L == L_vaatimus, muuten 0
p_toistot   = max(0, toistot − 8) × 0,01
p_boosti    = 0,10 jos Rähise-boosti on aktiivinen, muuten 0

p_epäonn = clamp(p_taito + p_kuorma + p_väsymys + p_raja + p_toistot − p_boosti, 0,02, 0,95)
```

Vähäisellä taidolla riski on aina vähintään 50 % (T=1), kuten alkuperäisessä GDD:ssä. Satunnaisluku tulee yhdestä siemennetystä generaattorista (`mulberry32`), jolloin päivän haaste (WOW) ja testit ovat toistettavia.

### 4.4 Pisteet

```
sarjapisteet = k × (paino / Wperus) × toistot × 10        (onnistunut)
sarjapisteet = −0,5 × (sama kaava)                         (epäonnistunut)
```

Rähise-boosti vähentää energiakulutusta 15 % seuraavalta sarjalta. Boosti kuluu pois, kun sarja on tehty tai 60 s on kulunut.

**Unelmatreenikerroin** (lasketaan lopussa kaikille sarjapisteille):

- Ryhmät: Jalat, Työntävät, Vetävät, Keskivartalo.
- Ryhmä lasketaan "katetuksi", kun siinä on vähintään yksi onnistunut sarja (kaksiryhmäiset liikkeet antavat 0,5 kumpaankin).
- `kerroin = 1 + 0,25 × katetut_ryhmät` (1,0–2,0).
- Epätasapainorangaistus: jos yksi ryhmä on yli 50 % koko volyymistä, kerroin −0,15.

**Show-off-pisteet** (liikkeet, joissa show-off-kerroin `s` > 0):

- Ehto: `I ≥ 0,9` ja ainakin yksi NPC katsoo (alle 5 ruudun etäisyydellä, enintään 3 laskettavaa).
- `show-off = 50 × s × katsojat`, kun sarja onnistuu.
- Jos sarja epäonnistuu katsojien nähden, tulee **nolausrangaistus** `−25 × katsojat` ja NPC:ltä "naurupuhekupla".

**Lopputulos** = `Σ sarjapisteet × unelmatreenikerroin + Σ show-off − Σ etiketti-sakot`.

### 4.5 Esimerkkilasku (testitapaus yksikkötestiin)

Tuula (L5/V5/T5) tekee takakyykyn: 100 kg × 8 toistoa. Wmax = 100, I = 1,0.

- p_taito = 0,5 × 5/9 = 0,278
- p_kuorma = (1,0 − 0,75) × 1,2 = 0,30
- Epäonnistumisriski noin 58 % täydellä maksimilla. Painolla 85 kg: I = 0,85, p_kuorma = 0,12, riski noin 40 %.
- Onnistuneen sarjan pisteet (k=1,0, 85 kg): 1,0 × 0,85 × 8 × 10 = **68**.
- Energiakulutus (c=0,8): 0,8 × 8 × (0,5 + 0,85) = **8,6**.

---

## 5. Laitteet ja liikkeet (MVP-lista)

Laitteet perustuvat toimittamaasi alustavaan listaan. Lopullinen laitelista ja pohjapiirros päivittyvät, kun toimitat ne. Siksi kaikki liikkeet ovat **datavetoisia** (`equipment.json`), eikä uuden laitteen lisääminen vaadi koodimuutoksia.

| Laite | Liike | Ryhmä | Wperus (kg) | L-vaatimus | c (energia) | k (pisteet) | s (show-off) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Kyykkyteline | Takakyykky | Jalat | 100 | 4 | 0,8 | 1,0 | 1,0 |
| Penkki | Penkkipunnerrus | Työntävät | 80 | 2 | 0,7 | 1,0 | 1,5 |
| Nostolava | Tempaus | Vetävät 0,5 / Jalat 0,5 | 60 | 7 | 1,0 | 1,3 | 3,0 |
| Nostolava | Työntö | Työntävät | 70 | 6 | 0,9 | 1,2 | 2,0 |
| Nostolava | Maastaveto | Vetävät 0,5 / Keskivartalo 0,5 | 120 | 3 | 0,9 | 1,1 | 2,5 |
| Jalkapunnerrus | Jalkaprässi | Jalat | 200 | 1 | 0,6 | 0,8 | 0,5 |
| Käsipainot | Hauiskäännöt | Vetävät | 20 | 1 | 0,35 | 0,6 | 0,3 |
| Käsipainot | Vipunostot | Työntävät | 10 | 2 | 0,3 | 0,6 | 0,3 |
| Käsipainot | Pystypunnerrus | Työntävät | 25 | 3 | 0,5 | 0,8 | 0,8 |
| Alatalja | Soutu | Vetävät | 60 | 2 | 0,5 | 0,8 | 0,3 |
| Alatalja | Kaapelikierto | Keskivartalo | 30 | 3 | 0,4 | 0,7 | 0,3 |
| Reidenojennuslaite | Reidenojennus | Jalat | 60 | 1 | 0,35 | 0,6 | 0,3 |

Huomio: Keskivartalolle on vain kaksi lähdettä (maastaveto, kaapelikierto). Se pakottaa pelaajan käyttämään nostolavaa ja alataljaa ja nostaa lavan houkuttelevuutta, mutta tämä pitää tarkistaa pelitestissä. Vaihtoehtona on lisätä vatsarulla tai lankku.

---

## 6. NPC:t ja salietiketti

### 6.1 NPC-käyttäytyminen

- Salilla on 4–6 NPC:tä. Jokainen toimii tilakoneessa: `lepo → kävely laitteelle → käyttö → lepo/jutustelu → seuraava laite`.
- NPC:t varaavat laitteen. Pelaaja ei voi käyttää varattua laitetta, vaan näkee puhekuplan "Hetki vielä".
- NPC-tyypit: **Nostaja** (käyttää nostolavaa), **Ihailija** (katsoo ja reagoi pelaajan show-off-suorituksiin), **Puhelinpelaaja** (istuu penkillä ja haittaa), **Peilihirmu** (poseeraa peilin edessä).

### 6.2 "ÄLÄ KULJE EDESTÄ" -mekaniikka

- Nostolavan ympärillä on **vaarasektori** (esim. 4 × 3 ruutua). Kun NPC aloittaa nostosuorituksen, sektori **vilkkuu keltaisena ja punaisena** 1,5 sekuntia ennen nostoa ja pysyy merkittynä noston ajan (noin 6 s).
- Jos pelaajan hahmo on sektorissa nostoaikana: NPC:n puhekupla **"ÄLÄ KULJE EDESTÄ"**, pelaaja menettää **100 pistettä**, hahmo jähmettyy 2 sekunniksi ja uusi sakko on aikaisintaan 3 sekunnin kuluttua.
- Lavalla on NPC-nosto kerran 20–35 sekunnin välein, ja nostaja valitaan satunnaisesti.
- Automaattinen reitinhaku **ei** väistä sektoria itsestään. Pelaaja voi napauttaa välipisteen tai pysäyttää hahmon napauttamalla uudelleen. Vaihtoehto: reitti väistää automaattisesti helpossa tilassa **[VAHVISTA pelitestissä]**.
- Vakiot (`sakko`, `varoitusaika`, `sektorin koko`) ovat `balance.json`:ssa.

### 6.3 Viestintä

Puhekuplat sisältävät vain emojeja, huudahduksia ja symboleja. Ei ääninäyttelyä. Tekstit ovat `fi.json`-tiedostossa.

---

## 7. Käyttöliittymä (mobiili, vaakasuunta)

### 7.1 Näyttö

- Looginen resoluutio 960 × 540, skaalaus FIT, pikselitarkka renderöinti (`pixelArt: true`).
- Isometriset ruudut 64 × 32 px.
- Pystysuunnassa näytetään kokoruudun peittokuva "Käännä puhelin vaakaan".
- Estetään tuplatapautuksella zoomaus (`touch-action: manipulation`, viewport-meta), ja pidetään näyttö hereillä Wake Lock API:lla (jos tuettu).

### 7.2 Kosketuskäyttö

- Kaikki kosketuskohteet vähintään 44 × 44 pikseliä.
- Laitepaneeli aukeaa näytön alareunaan. Paino ja toistot säädetään isoilla +/- -painikkeilla ja pikavalinnoilla (esim. 50 %, 75 %, 90 %, 100 % maksimista).
- Rähise-painike on aina näkyvissä oikeassa alakulmassa.
- Pistelaskuri ja nopeasti vaihtuva "komboteksti" näytön ylälaidassa.

### 7.3 Väsymyksen visuaaliset vihjeet (vastaus avoimeen kysymykseen)

| Energia | Vihje |
| --- | --- |
| yli 60 % | Normaali ryhti. |
| 35–60 % | Hikipisaroita päälle. |
| 15–35 % | Hahmo kumartuu, raskas hengitys (kuplaemoji 😮‍💨), punertava iho. |
| alle 15 % | Hahmo vapisee, silmät ristissä, harmaa "tunneli" näytön reunoilla. |
| 0 % | Hahmo romahtaa, "Sali suljettu" -loppu. |

### 7.4 Rähise-efekti

- Ruudun tärinä (200 ms), punainen aura hahmon ympärillä, iso kuplateksti ("RÄÄÄÄH!") ja Androidissa värinä (`navigator.vibrate`). iOS ei tue värinää, joten sieltä värinä puuttuu.
- Aura pysyy 60 sekuntia ja pienenee ajastimen mukana, joten pelaaja näkee boostin jäljellä olevan keston ilman numeroa.
- Toistuva Rähise 3 minuutin sisällä antaa vain puolikkaan boostin (hauska "ääni käheänä" -kupla).

### 7.5 Äänet

Kevyet 8-bittiset äänet Web Audiolla tai pienillä tiedostoilla. Ääni alkaa vasta ensimmäisen napautuksen jälkeen (iOS vaatii tämän). Mykistyspainike aina näkyvissä. Ääni on valinnainen MVP:ssä.

---

## 8. Tekninen arkkitehtuuri

### 8.1 Kokonaiskuva

```
Puhelin (selain)
   │  HTTPS
   ▼
CloudFront ──► S3 (peli: HTML/JS/assetit, yksityinen, OAC)
   │
   └── /api/* ──► API Gateway (HTTP API) ──► Lambda (TypeScript) ──► DynamoDB
```

Peli ja API tulevat samasta CloudFront-osoitteesta (`*.cloudfront.net`), joten CORS-ongelmia ei ole. Oma verkkotunnus on myöhempi lisäys.

### 8.2 Repositorion rakenne

```
salipeli/
  game/           Phaser 3 + TS + Vite (scenet, UI, NPC, i18n)
  shared/         scoring.ts, types.ts, balance.json, equipment.json
  backend/        Lambdat: getScores, postScore, startSession
  infra/          template.yaml (AWS SAM)
  tests/          Vitest: scoring.ts, API-validointi
```

### 8.3 Pelin scenet (Phaser)

`Boot/Preload` → `Menu` (nimimerkki, hahmo) → `Gym` (sali, NPC:t, laitepaneeli) → `Result` (pisteet, tulostaulu) → `Leaderboard`.

Isometrinen kartta tehdään Tiled-työkalulla (JSON), jolloin pohjapiirros päivittyy ilman koodimuutoksia. Reitinhaku: EasyStar.js tai vastaava A* ruudukossa.

### 8.4 Tulostaulun API

| Metodi | Polku | Tarkoitus |
| --- | --- | --- |
| POST | `/api/session` | Palauttaa allekirjoitetun istuntotunnisteen (HMAC, sisältää aloitusajan). Kutsutaan treenin alussa. |
| POST | `/api/scores` | Tallentaa tuloksen: `{ token, nick, charId, score, sets[], version }`. |
| GET | `/api/scores?limit=50` | Palauttaa top 50 -listan. Välimuisti 15 s CloudFrontissa. |
| GET | `/api/scores/me?nick=X` | Pelaajan paras tulos ja sijoitus. |

### 8.5 Palvelinpuolen tarkistukset (huijauksen esto)

Taso "nimimerkki ilman kirjautumista" tarkoittaa kevyttä, mutta tehokasta suojausta:

1. **Istuntotunniste:** tulos hyväksytään vain, jos sen mukana on palvelimen myöntämä tunniste ja treenin kesto on vähintään 60 s ja enintään 30 min.
2. **Uudelleenlaskenta:** palvelin laskee pisteet uudelleen lähetetystä sarjalokista (`sets[]`: liike, paino, toistot, tulos) käyttäen samaa `scoring.ts`-moduulia. Jos tulos poikkeaa, hylätään. Epäonnistumisten satunnaisuutta ei voi todentaa, joten tarkistetaan uskottavuus: kokonaisenergiakulutus ei saa ylittää budjettia (100) ja painot ovat sallituissa rajoissa.
3. **Maksimiraja:** pisteet eivät voi ylittää teoreettista maksimia (lasketaan configista).
4. **Nimimerkki:** regex `^[A-Za-zÅÄÖåäö0-9 _-]{3,12}$` ja suomalais-englantilainen kiroilusanasuodatin.
5. **Rate limit:** API Gatewayn throttling (esim. 5 pyyntöä/s, burst 10) ja max 10 tulosta per nimimerkki per tunti.
6. Ei kirjata IP-osoitteita DynamoDB:hen. Nimimerkki on julkinen, joten aloitusnäkymässä on yksityisyysmaininta ("älä käytä oikeaa nimeäsi").

### 8.6 DynamoDB-taulu `SalipeliScores`

- Primääriavain: `nick_lower` (merkkijono). Tallennetaan vain pelaajan **paras** tulos (ehdollinen päivitys: `score > olemassa oleva`).
- Attribuutit: `nick`, `score`, `charId`, `ts`, `version`, `board` (`"GLOBAL"`).
- GSI `board-score`: osioavain `board`, lajitteluavain `score` (numero). Haku `ScanIndexForward=false, Limit=50`.
- Päivän tulostaulu (WOW) saadaan lisäämällä kirjoitukseen toinen rivi, jossa `board = "D#2026-12-19"`.
- Laskutus: PAY_PER_REQUEST (kustannus käytännössä nolla pelin mittakaavassa).

### 8.7 Julkaisu

1. `npm run build` (game) tuottaa `dist/`.
2. `sam deploy --guided` luo S3:n, CloudFrontin, API:n, Lambdat ja DynamoDB:n.
3. `aws s3 sync dist/ s3://<bucket>` ja CloudFront-invalidointi (`/*`).
4. Alue: `eu-north-1` (Tukholma) tai `eu-west-1`. CloudFront on globaali. **[VAHVISTA alue ja AWS-tili]**
5. Ympäristöt: `dev` ja `prod` (sama SAM-templatea, eri parametri). Kehityksessä riittää paikallinen `vite dev` ja tarvittaessa `sam local`.

### 8.8 Testaus

- **Yksikkötestit (Vitest):** `scoring.ts` (kohdan 4.5 esimerkki ja reunatapaukset), nimimerkkivalidointi.
- **Käsin:** testilaitelista (vähintään yksi iPhone ja yksi Android), pystysuunnan peittokuva, kosketuskohteiden koko, keskeytys (puhelu tai sovelluksen vaihto, jolloin peli pysähtyy automaattisesti).
- **Savutesti:** `GET /api/scores` ja `POST` testitulokselle `dev`-ympäristössä ennen tuotantoa.

---

## 9. Työpaketit ja MVP-rajaus

MoSCoW-rajaus 15:30 MVP:lle. Pakolliset kohdat ovat sellaisia, joilla pelattava versio toimii alusta loppuun (hahmovalinta → treeni → loppupisteet → ranking).

| # | Työpaketti | Prioriteetti | Riippuvuus |
| --- | --- | --- | --- |
| 1 | Repo, Vite + Phaser -pohja, jaettu `shared`-moduuli, `balance.json` ja `equipment.json` | Must | – |
| 2 | `scoring.ts` + Vitest (kohdat 4.1–4.5) | Must | 1 |
| 3 | Sali: isometrinen kartta (alustava pohjapiirros), hahmon liikkuminen napautuksella, A*-reitti | Must | 1 |
| 4 | Laitepaneeli (paino, toistot, Rähise), sarjan suoritus ja tulokset | Must | 2, 3 |
| 5 | Piiloenergia ja väsymysvihjeet | Must | 4 |
| 6 | Hahmonvalinta, aloitus- ja loppunäkymä, arvonimi | Must | 4 |
| 7 | Tulostaulu-API (SAM, DynamoDB, 3 Lambdaa) ja pelin liitos | Must | 2 (rinnakkain 3–6 kanssa) |
| 8 | CloudFront + S3 -julkaisu | Must | 7 |
| 9 | NPC:t (liike, laitteen varaus, puhekuplat) | Should | 3 |
| 10 | Nostolavan NPC-nosto ja "ÄLÄ KULJE EDESTÄ" | Should | 9 |
| 11 | Show-off-pisteet ja nolausrangaistus | Should | 9 |
| 12 | Palvelinpuolen uudelleenlaskenta ja istuntotunniste | Should | 7 |
| 13 | Äänet, tärinä, PWA (kotinäytölle) | Could | 4 |
| 14 | WOW-ominaisuudet (kohta 10) | Could | 4 |

**Aikataulu (GDD:n pohjalta, tarkennettu):**

| Aika | Sisältö |
| --- | --- |
| 09:00–09:45 | Tämän dokumentin vahvistus, laskentamallin lukitus, laitelista ja pohjapiirros lopullisiksi (työpaketti 1–2). |
| 09:45–10:30 | Visuaalinen iterointi: pohjapiirros, hahmot, puhekupla-UI. Rinnalla AWS-pohjan pystytys (työpaketti 7–8 aloitus). |
| 10:45–12:00 | PoC: työpaketit 3–5 yhdellä laitteella. |
| 12:45–14:15 | Työpaketit 6, 9–12. Tulostaulu tuotantoon. |
| 14:30–15:30 | Viimeistely, tasapainotus puhelimella, WOW-ominaisuuksia jäljellä olevan ajan mukaan. |
| 15:30 | **MVP-virstanpylväs.** |
| 15:30–16:00 | Retrospektiivi ja jatkokehitys. |

**Riski ja varasuunnitelma:** MVP-aikataulu on tiukka, koska siinä on yksi päivä, 12 liikettä, NPC:t ja AWS-tulostaulu. Jos tulostaulu-API ei ole toiminnassa kello 14:30, peli julkaistaan feature flagilla (`USE_REMOTE_LEADERBOARD=false`) paikallisella `localStorage`-rankingilla ja globaali taulu otetaan käyttöön heti kun API on valmis. Tämä toteutetaan käyttämällä yhtä `LeaderboardService`-rajapintaa, jolla on kaksi toteutusta.

---

## 10. WOW- ja huumoriehdotukset

Merkintä: **MVP** = halpa, kannattaa tehdä heti. **Myöhemmin** = jatkokehitys.

| Idea | Kuvaus | Kokoluokka |
| --- | --- | --- |
| **Levy vierii (MVP)** | Epäonnistuneessa sarjassa levy putoaa ja vierii lattialla. Jos se osuu NPC:hen, tämä huutaa "HEI!" ja pelaaja menettää pisteitä. | Pieni |
| **Rähisevä-kupla (MVP)** | Jokainen Rähise-painallus tekee kuplatekstistä isomman ja kirjoitetun enemmän isoin kirjaimin ("RÄH" → "RÄÄÄH!!" → "NYT RÄHÄHTÄÄ!!!"). | Pieni |
| **Arvonimet (MVP)** | Loppunäkymässä pistemäärän mukaan titteli: Sohvaperuna, Torstain treenaaja, Salin kuningas, Rauta-Jumala. Valmentajan ironinen kommentti. | Pieni |
| **NPC-persoonat (MVP)** | Jokaisella NPC-tyypillä omat repliikit emojeilla: Puhelinpelaaja ("📱 vielä yks setti"), Peilihirmu ("💪😍"), Proteiini-Pena ("🥤🥤🥤"). | Pieni |
| **Pyyhi laite -etiketti** | Käytön jälkeen laitteessa on hikilätäkkö. Jos pelaaja ei pyyhi sitä (napautus), NPC huomauttaa "PYYHI LAITE" ja pisteitä lähtee. Toinen etiketti, joka tukee peliteemaa. | Keskikokoinen |
| **Proteiinibaari** | Pelaaja voi hakea shaken (+10 energiaa), mutta kävely baarille maksaa aikaa ja liian monta juomaa tekee hahmosta tärisevän (kosketustarkkuus heikkenee). | Keskikokoinen |
| **Peilipose** | Peilin napautus antaa show-off-bonuksen, jos katsojia on, mutta rikkoo etiketin ("ÄLÄ KATSO PEILISTÄ, SE ON VARATTU"), jos peilillä on jo toinen. | Keskikokoinen |
| **Jaa tulos** | Peli luo tulosta jaettavan kuvan (nimimerkki, pisteet, titteli, pikselihahmo) ja avaa puhelimen jakovalikon (Web Share API). Kasvattaa leviämistä. | Keskikokoinen |
| **Päivän haaste** | Sama NPC-ajoitus ja siemen kaikille päivän pelaajille, oma päivätulostaulu (data valmiina DynamoDB-mallissa). | Keskikokoinen |
| **Sali-ilmoitukset** | Satunnaiset kuulutukset: "Sali suljetaan 10 minuutin kuluttua", "Auton ABC-123 omistaja, auto on tukkimassa". Pieniä tapahtumia pisteineen. | Pieni–keskikokoinen |
| **Pääsiäismuna** | 10 painallusta Rähise-painikkeeseen: "Nyt on kurkku kipeä", painike pois käytöstä 30 s. | Pieni |
| **Kuntosalimusiikki** | 8-bittinen eurodance-luuppi, jonka tempo kiihtyy Rähisessä. | Keskikokoinen |
| **Haamuhahmo** | Edellisen parhaan treenin "haamu" kulkee salilla taustalla. | Myöhemmin |
| **Kausi- ja ilmiöpuvut** | Joulutonttulakki hahmolle jouluviikolla (ajankohta: 19.12.2026). | Pieni |

**Suositus:** valitse MVP:hen neljä ensimmäistä ja lisää "Jaa tulos" heti kun perustoiminnot toimivat.

---

## 11. Avoimet kysymykset ja vahvistettavat oletukset

Edellisen kierroksen vastausten jälkeen jäljellä on:

1. **Laitelista ja pohjapiirros:** toimitat myöhemmin. Rakenne on datavetoinen, joten päivitys ei estä aloitusta. Kerro erityisesti, onko mukana keskivartalolaite.
2. **Grafiikan lähde:** piirtääkö joku pikselihahmot, käytetäänkö vapaita pikselipaketteja (esim. CC0-lisenssi) vai tehdäänkö aluksi yksinkertaiset paikkamerkkigrafiikat koodilla? Habbo Hotelin omia grafiikoita ei käytetä (tekijänoikeus).
3. **AWS-tili ja alue:** kuka julkaisee, missä tilissä ja alueella? Tarvitaanko oma verkkotunnus jo MVP:ssä?
4. **Tuettavat laitteet:** onko kohdan 1.2 lista riittävä, vai onko tiedossa tietty pääkohderyhmä (esim. oman tiimin iPhonet)?
5. **Etikettisakko:** 100 pistettä ja 2 sekunnin jähmetys on ehdotus. Tarkistetaan pelitestissä.
6. **Nimimerkkien moderointi:** riittääkö automaattinen suodatin, vai poistetaanko loukkaavat nimet käsin (esim. yksinkertainen ylläpitokomento)?
7. **Äänet:** tehdäänkö MVP:hen, vai vasta myöhemmin?
8. **Hahmojen nimet ja ulkonäkö:** kohdan 3 nimet ovat ehdotuksia.

---

## 12. Hyväksymiskriteerit (MVP)

- Pelaaja pääsee avaamalla linkin puhelimella (vaaka) aloitusnäkymästä loppunäkymään ilman virheitä.
- Kaikki sovitut laitteet ovat käytettävissä, ja liikkuvuusvaatimukset lukitsevat liikkeet oikein.
- Epäonnistumisen todennäköisyys, energiankulutus ja pisteet vastaavat `scoring.ts`-yksikkötestejä.
- Energiaa ei näytetä numerona, mutta väsymys näkyy hahmossa.
- Rähise antaa 60 s boostin ja näkyy ruudulla.
- NPC:t liikkuvat, varaavat laitteita ja reagoivat puhekuplilla. "ÄLÄ KULJE EDESTÄ" laukeaa ja vähentää pisteitä.
- Tulos tallentuu globaaliin tulostauluun ja top 50 näkyy pelissä. Virhetilanteessa (ei verkkoa) peli kertoo asian eikä kaadu.
- Peli toimii vähintään 30 fps keskitason puhelimella.