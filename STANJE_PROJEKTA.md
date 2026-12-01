# NautiStaff Live – stanje projekta

**Zadnje ažurirano:** 29. 11. 2026. · **Trenutna verzija:** 2.9 (radi na 2 Android mobitela, sve je na GitHubu)

> Za nastavak rada u NOVOM razgovoru s Claudeom: priložite ovu datoteku (i po potrebi zip projekta)
> i napišite „Nastavljamo NautiStaff Live, ovo je stanje projekta".

---

## Što je aplikacija

Mobilna aplikacija za hitno i sezonsko zapošljavanje posade u nautičkom turizmu na Jadranu (skiperi, hostese, kuhari, mornari, serviseri…). Poslodavac (čarter) objavi oglas s rokom za prijave, posada se prijavi jednim dodirom, poslodavac prihvati, a obje strane dobiju međusobni kontakt. Ideja je od cure, a tehničku pomoć daje dečko.

## Tehnologija

| Dio | Alat | Napomena |
| --- | --- | --- |
| Mobilna aplikacija | React Native + Expo (TypeScript) | mapa `Documents\nautistaff` na Windows laptopu |
| Server i baza | Supabase, projekt u regiji Frankfurt | URL `https://suefcxhphcryztwwxiyq.supabase.co` (javni ključ je u `src/config.ts`) |
| Izrada APK-a i ažuriranja | Expo EAS | profil `preview`, kanal `preview`, paket `hr.nautistaff.app` |
| Push obavijesti | Expo push + Google Firebase (FCM V1) | `google-services.json` je u projektu; TAJNI Firebase ključ je u `Documents\tajno` (NE u Git) |
| Kod | Git + GitHub (privatni repozitorij `nautistaff`) | |

## Instalacija na novi mobitel

Zadnja APK izrada (25. 11. 2026., Version code 2, Channel preview, Runtime 1.0.0):
`https://expo.dev/artifacts/eas/9uulKnhqPAl2p7fwyJreOj7eiw66NQsSoFbF4RbhUx8.apk`

Link poslati kao običnu poruku i otvoriti u Chromeu. Nakon instalacije aplikacija sama preuzme najnoviju verziju (provjera: dno Profila → „Verzija aplikacije: 1.0.0 · … (datum)").
NE koristiti staru izradu od 19. 11. (Version code 1, bez Channel) – ona se ne zna ažurirati.
Nakon svake nove APK izrade link se mijenja: `eas build:list --platform android --limit 3` → izrada s najnovijim datumom i retkom *Channel: preview*.

## Kako se šalju promjene

| Vrsta promjene | Postupak |
| --- | --- |
| Samo kod u `src\` ili `App.tsx` | kopirati datoteke → `eas update --channel preview --environment preview --message "opis"` → na mobitelu zatvoriti i otvoriti aplikaciju |
| Baza | pokrenuti novu `0X_nadogradnja_….sql` u Supabase SQL Editoru (prazan prozor, Run) |
| Novi dodatak (`npx expo install …`), dozvole, `app.config.js`, `app.json` | povećati `"version"` u `app.json` (1.0.0 → 1.0.1) → `eas build -p android --profile preview` → link: `eas build:list --platform android --limit 1` (redak *Application Archive URL*) → instalirati PREKO stare verzije |
| Nakon svake promjene | `git add .` → `git commit -m "opis"` → `git push` |

Pravilo: zip uvijek raspakirati u NOVU mapu (`nautistaff_v2_X`), pa kopirati `src` i `supabase` u projekt. Pri kopiranju NE prebrisati `src\legal.ts` ako su u njega upisani pravi podaci.

## Baza – redoslijed SQL datoteka (mapa `supabase\`)

| Datoteka | Što radi | Pokrenuto na pravoj bazi |
| --- | --- | --- |
| `00_postavi_bazu_ispocetka.sql` | POSTAVLJA SVE ISPOČETKA – BRIŠE oglase, prijave, tvrtke i profile (računi ostaju). Samo za novi projekt! | ne pokretati ponovno |
| `02_nadogradnja_kalendar.sql` | zauzeti termini, kalendar, end_at | ✔ |
| `03_nadogradnja_zivotni_ciklus.sql` | arhiva, popunjeno, ponovna objava | ✔ |
| `04_nadogradnja_privatnost.sql` | GDPR: uvjeti, privole, prijave, izvoz, brisanje računa | ✔ |
| `05_nadogradnja_6_mjeseci.sql` | oglasi do 6 mjeseci unaprijed | ✔ |
| `06_nadogradnja_statistika.sql` | statistika, zadnje korištenje, pravo na statistiku | ✔ |
| `07_nadogradnja_sudski_registar.sql` | podaci iz Sudskog registra uz tvrtku, jedinstveni OIB | (v2.9) |

Pravo na statistiku (bez admin uloge):
`update public.profiles set can_view_stats = true where id in (select id from auth.users where email in ('…', '…'));`

Administrator: poseban račun, uloga postavljena SQL-om
`update public.profiles set role = 'admin' where id = (select id from auth.users where email = '…');`

## Povijest verzija

| Verzija | Sadržaj |
| --- | --- |
| 1 | registracija, live feed s odbrojavanjem, instant prijava, prihvaćanje kandidata u stvarnom vremenu |
| 2 | push obavijesti, lokacija (krug 30 km), CV, licence + plava značka (odobrava admin), kontakt nakon prihvaćanja (poziv, WhatsApp, e-mail), godine iskustva, admin dio |
| 2.1 | automatsko ažuriranje „preko zraka" (EAS Update), oznaka verzije na dnu profila |
| 2.2 | zauzeti termini (nema prijave ni obavijesti za posao koji se preklapa s prihvaćenim), auto-otkazivanje preklapajućih prijava, kalendar posade, blokiranje dana, trajanje oglasa u danima |
| 2.3 | životni ciklus oglasa: Aktualni / Arhiva, „Završi oglas" (Popunjeno / Otkaži), „Objavi ponovno", popunjeni oglasi 3 h prigušeni u ponudama, kandidati na čekanju dobivaju obavijest, prihvaćanje moguće do polaska |
| 2.4 | privatnost i pravni dio: prihvaćanje uvjeta (18+), Uvjeti i Politika u aplikaciji, privola za sanitarnu iskaznicu, isključivanje lokacije, „Preuzmi moje podatke", „Obriši račun", „⚑ Prijavi" oglas/korisnika + admin kartica Prijave, pravne napomene |
| 2.5 | odabir datuma polaska: Danas / Sutra / kalendar do 6 mjeseci; rokovi 7, 14, 30 dana i „Do polaska" |
| 2.9 | provjera tvrtke u Sudskom registru (dvije razine): poslodavac upiše OIB → serverska funkcija `provjera-oib` dohvati službene podatke → automatski oznaka 🏛 Sudski registar; ✔ VERIFICIRAN i dalje daje admin (vidi podatke iz registra); jedan OIB = jedna tvrtka; najviše 5 provjera/sat |
| 2.8 | „Zaboravili ste lozinku?" (kod na e-mail, nova lozinka u aplikaciji) i „🔑 Promijeni lozinku" u Privatnost i račun; e-mailove šalje Supabase preko Gmail SMTP-a (zvonimir.soldo@gmail.com, Google app password) |
| 2.7 | 📊 statistika (korisnici, aktivni, oglasi, prijave, popunjenost, vrijeme do prve prijave, grafovi 14 dana, verzije) – vide je samo admin i korisnici s pravom `can_view_stats` (Zvonimir i Lea) |
| 2.6 | izbačeno zanimanje Wellness; mjesto polaska bira se iz padajućeg popisa 53 mjesta s marinama, po regijama, s tražilicom |

## Napomene

- Besplatni Supabase projekt pauzira se nakon 7 dana bez korištenja: aplikacija tada ne radi dok se na dashboardu ne klikne Restore. Otvoriti aplikaciju bar jednom tjedno; za lansiranje Pro plan (25 USD/mj).
- Na Supabase računu postoji i drugi, prazni projekt `igfoeqyvxnnxpaxzvgmx` (pauziran) – NIJE NautiStaff.

## Serverska funkcija (Supabase Edge Function)

- `provjera-oib` (kod u `supabase/functions/provjera-oib/index.ts`), postavljena kroz Supabase → Edge Functions → editor; „Enforce JWT verification" isključeno (funkcija sama provjerava korisnika).
- Tajne: `SUDREG_CLIENT_ID`, `SUDREG_CLIENT_SECRET` (portal sudreg-data.gov.hr; podaci završavaju s dvije točke `..`). Registar dopušta 6 upita u minuti.
- Obrti nisu u Sudskom registru – admin ih provjerava ručno.

## E-mail (SMTP)

- Supabase → Authentication → Emails → SMTP Settings: smtp.gmail.com, port 587, korisnik i pošiljatelj zvonimir.soldo@gmail.com, lozinka = Google app password (myaccount.google.com/apppasswords). Za lansiranje: vlastita domena i servis za e-mail.
- Predložak „Reset Password" sadrži `{{ .Token }}` (kod koji korisnik upisuje u aplikaciju).

## Otvorene stavke


- [ ] U `src\legal.ts` upisati naziv i OIB voditelja obrade, adresu i e-mail za privatnost
- [ ] Dokument za odvjetnika (nacrt Uvjeta i Politike, 9 pitanja) poslati odvjetniku: https://claude.ai/artifact/WvjpWdeuUobw9Cf3nzVFYn
- [ ] Odlučiti rok brisanja neaktivnih računa (12 ili 24 mjeseca) – komentar u tom dokumentu
- [ ] Prijatelj (senior developer) da pregleda kod na GitHubu (Settings → Collaborators)
- [ ] Ostatak liste nedostataka koju sastavljate

## Ideje za kasnije (dogovoreno ili predloženo)

- Chat unutar aplikacije
- Ocjene nakon završenog posla (obostrano)
- Naplata: Live Alert 15 € / VIP flota 250 € mj. / paketi S 50 € i M 120 € (Stripe; provjeriti pravila Google/Apple)
- iPhone verzija (Apple Developer račun 99 USD godišnje)
- Objava u Google Playu (tvrtka j.d.o.o. preporučena; za račun organizacije ne treba 14-dnevno testiranje s 12 testera)
- Mogući prelazak na sistemski kalendar uz neku buduću APK izradu (zasad je vlastiti kalendar bolji)
- v2.9: service_role treba GRANT na tablice (edge function inače ne vidi tvrtku)
- 30.11.2026: v2.9 pushana na git. Za v2.10 ostaje: postaviti doradu index.ts (prava poruka greške baze) + grant linije u 00/01/07.
- 01.12.2026: dani koraci za domenu (Cloudflare, .com) + Zoho Mail Forever Free (info@, lea@, zvonimir@). Sljedeće: servis za automatske mailove (Brevo/Resend) umjesto Gmail SMTP, pa web za poslodavce.

## v2.10 – WEB ZA POSLODAVCE I ADMINA (01.12.2026, poslano korisniku, čeka test)
- Isti Expo kod -> web (react-native-web). Posada na webu vidi WorkerWebNotice + link na APK (APK_URL u src/config.ts).
- src/alert.tsx: Alert zamjena (na webu vlastiti Modal, WebDialogHost u App.tsx). Svi ekrani importaju Alert iz src/alert.
- Web: maxWidth 980 centrirano, gumb "↻ Osvježi" u Screen, izvoz podataka kao .json download, push/OTA isključeni na webu.
- AuthScreen: na webu zadana uloga poslodavac.
- provjera-oib: CORS + OPTIONS, prava poruka greške baze. Treba ponovni Deploy u Supabase editoru.
- Hosting: Cloudflare Pages direct upload mape dist (npx expo export --platform web) -> nautistaff.pages.dev; domena .com kasnije.
- Korisnik mora: npx expo install react-dom react-native-web @expo/metro-runtime.
