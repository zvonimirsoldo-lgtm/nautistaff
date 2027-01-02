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
- 01.12.2026: v2.10 ISPITANA, radi. Web: https://nautistaff.pages.dev (Cloudflare Pages, "legacy Pages workflow", drag&drop mape dist; stari worker black-shadow-a777 za brisanje).
  Ažuriranje weba: npx expo export --platform web -> Cloudflare -> nautistaff -> Create deployment -> povući dist.
- Admin računi (posebni, Gmail +alias): zvonimir.soldo+admin@gmail.com, lea.gelic+admin@gmail.com. Postoji SQL update role='admin'.
  Ostali: zvonimir.soldo@gmail.com (employer, tvrtka "Zvonimir sale" s TUĐIM OIB-om SAIL CROATIA 05308276628 – nakon testa obrisati OIB), lea.gelic@gmail.com (worker), andrijagelic3@gmail.com (worker).
- Sljedeće: kupnja domene nautistaff.com (Cloudflare) + Zoho mail, spajanje domene na Pages, automatski mailovi (Brevo/Resend) umjesto Gmail SMTP.
- 01.12.2026: domena nautistaff.com KUPLJENA (Cloudflare), spojena na Pages (nautistaff.com + www, Active, SSL). Kod korisnika kućni DNS kasni (radi preko mobilnih podataka). Sljedeće: Zoho Mail.
- 01.12.2026: Zoho Mail (zoho.eu) POSTAVLJEN: Lea vlasnica, lea@ i zvonimir@ korisnici, info@ grupa. MX/SPF/DKIM 1/1. Sljedeće: test slanja; zatim noreply@ za Supabase (Zoho ima 'Transactional Emails' = ZeptoMail) umjesto Gmail SMTP; kontakt u legal.ts -> info@nautistaff.com.
- 01.12.2026 23h: lea@ prima mail. info@ grupa NE MOŽE se napraviti ('data already exists') – adresa zapela nakon brisanja korisnika info@. Plan: sutra ponovno Groups -> Create info@ (Everyone, članovi Lea+Zvonimir); ako i dalje greška -> Zoho podrška (🎧).
- 02.12.2026: Brevo (račun na Lei) postavljen: domena authenticated (automatski preko Cloudflare), sender NautiStaff Live <noreply@nautistaff.com> verified (DKIM+DMARC). Supabase SMTP = smtp-relay.brevo.com:587, Brevo login + SMTP key. TEST PROŠAO. Gmail app password za brisanje. Otvoreno: Zoho grupa info@ (ne da napraviti), kontakt u legal.ts -> info@ ili lea@.

## SLJEDEĆE (kad Lea bude spremna – korisnik NE želi ništa raditi prije toga)
- Preglednost aplikacije: dodatno razvrstavanje oglasa (npr. popunjeni / otvoreni), izmjene nekih oznaka.
- Općenite dorade dizajna aplikacije i web stranice (nautistaff.com).
- Otvoreno od prije: Zoho grupa info@, kontakt u legal.ts (info@ ili lea@), odvjetnik (12 ili 24 mj. brisanje neaktivnih), code review prijatelja.
- Pri nastavku: prvo pitati Leu/korisnika za konkretan popis želja, tek onda programirati.

## 04.12.2026 – LEIN POPIS (korisnik rekao "pričekaj", NIŠTA još nije programirano)
Odluke: odustajanje posade od PRIHVAĆENOG posla do 48 h prije polaska + poslodavac vidi broj odustajanja;
karta (Lista/Karta) kasnije u posebnoj verziji; QR dijeljenje dokumenata za sada preskočiti.
Plan v2.11: Moji oglasi -> Aktivni/Popunjeni/Arhiva (popunjeni se vraća u Aktivni ako posada odustane, do polaska);
Tvrtka -> gumb "Uredi profil" (inače samo prikaz); novčanik dokumenata (STCW, liječnički, sanitarna, pomorska knjižica;
oznake Valjano/Istječe za X d/Isteklo; podsjetnici push 60 i 30 dana prije, pg_cron); nova ikona sidro + "NautiStaff" (treba novi APK).
Plan v2.12: redizajn kartica (cijena gore, sažeti meta redovi, narančasto upozorenje preklapanja, gumb "Zauzeto 🔒",
diskretno "⏳ Istječe za…"), jednolična sans tipografija (npr. Inter – na nekim mobitelima sada serif).
Napomena: certificates već ima expires_on; withdraw_application radi samo za pending.
- 04.12. dopuna: IZBACITI sanitarnu knjižicu (posebni zakoni) – s njom ide i privola za zdravstvene podatke (health_consent) ako je vezana samo uz nju; postojeće zapise obrisati. Dizajn: odluke prepuštene meni (Lein prijedlog = smjernice).
- 04.12. dopuna: IZOSTAVITI i liječnički pregled (zdravstveni podatak). Tipovi dokumenata: STCW, Voditelj brodice, Pomorska knjižica, VHF / radio, Prva pomoć, Ostalo. Čekam 'kreni'.

## v2.11 – POSLANO KORISNIKU 04.12.2026 (čeka test)
- SQL 08_nadogradnja_odustajanje_dokumenti.sql: status prijave 'quit', worker_profiles.quit_count (zaštićen),
  quit_job(uuid) (samo accepted, >48 h do polaska; oglas filled->active, rok za prijave produljen do polaska ako je istekao,
  push poslodavcu + 'closed' kandidatima "mjesto se ponovno otvorilo"), apply_to_job dopušta ponovnu prijavu iz 'closed',
  live_feed conflict i za 'closed'. certificates: doc_number, reminded_60_at/30_at/expired_at; send_document_reminders()
  + pg_cron 'nautistaff-podsjetnici-dokumenti' 0 8 * * * (UTC); require_health_consent sada BLOKIRA sanitar/liječ/medic;
  postojeće sanitarne obrisane. Testirano lokalno (Postgres 16 + stubovi) – quit, 48h, ponovna prijava, podsjetnici.
- App: MyJobsScreen tri skupine (Aktivni/Popunjeni/Arhiva), quit_count uz kandidata; ApplicationsScreen gumb
  "Odustani od posla"; JobCard status quit; EmployerApp CompanyScreen prikaz + "Uredi profil" (RegistryCheck editable prop);
  LicencesScreen -> novčanik dokumenata (tab "Dokumenti"); datePicker skok po godinu («»); privacy: zdravstvena privola
  vidljiva samo ako je ranije dana; Admin prikazuje doc_number.
- Ikona: assets/nautistaff-icon.png, -adaptive-fg.png, -adaptive-bg.png, -favicon.png (generirano PIL-om, skripta u
  /home/claude/iconwork/make_icon.py); app.config.js icon/adaptiveIcon/favicon. Treba NOVI APK (version ostaje 1.0.0).
- Korisnik treba: urediti legal.ts (maknuti sanitarna/zdravstvena), nakon APK-a javiti novi link za APK_URL.
- SLJEDEĆE v2.12: vizualni redizajn kartica + font (Inter), karta kasnije, QR kasnije.
- 04.12. 22:30: APK v2.11 (versionCode 3, nova ikona) gotov: https://expo.dev/accounts/zvonimir11/projects/nautistaff/builds/18019313-85f8-4af5-b1e7-98711a9d5982 ; APK_URL u config.ts postavljen na tu stranicu.
- 04.12.: legal.ts (korisnikov) uređen: TERMS_VERSION 2026-12-04, voditelj Lea Gelic (OIB, Klis), kontakt lea@nautistaff.com, sanitarna izbačena, dodani Brevo/Cloudflare/Zoho, kopije 7 dana. Ostaje [ROK] neaktivnih računa (odvjetnik).
- 04.12. 23:00: v2.11 + legal.ts + novi APK – korisnik potvrdio SVE RADI. Sljedeće: v2.12 redizajn kartica + font (kad korisnik/Lea kažu); git commit v2.11 ako već nije.

## v2.12 – POSLANO 04.12.2026 23h (bez novog APK-a)
- src/ui.tsx: vlastiti Text/TextInput (font Inter po debljini, nasljeđivanje debljine preko konteksta; ako font ne uspije -> sistemski).
  Svi ekrani importaju Text/TextInput iz src/ui. App.tsx čeka loadFonts() najviše 2,5 s.
- Korisnik instalira: npx expo install expo-font @expo-google-fonts/inter
- JobCard redizajn: cijena gore desno, Meta redovi, narančasto upozorenje preklapanja, "Zauzeto 🔒"/"Prijavi se →",
  "⏳ Istječe za X d Y h" dolje. theme: card #0c1629, border #1c2b44, novi C.orange.
- Ako update napravi problem: vratiti prethodni update (eas update:republish ili ponovno objaviti v2.11 commit).
- 04.12.: v2.12 pushano na git, radi. Karta: korisnik sumnja (zagušenje). Prijedlog: ako ikad, jedna oznaka po marini s brojem ponuda -> klik = lista filtrirana; za sada odgođeno.

## v2.13 – POSLANO 05.12.2026 (čeka test)
- SQL 09: vessels (owner RLS, max 100), company_contacts (max 5, jedan is_main, migracija iz private_contacts),
  jobs: vessel_id, vessel_type, vessel_length, vessel_guests, crew_cabin, food, food_allowance, contact_id (+ trigger
  check_job_refs), get_contact_phones(app) (samo prihvaćeni worker; kontakt oglasa + glavni), live_feed s uvjetima,
  export_my_data + flota/kontakti. Testirano lokalno.
- App: src/vessel.ts (oznake), FleetScreen (tab ⛵ Flota; Tvrtka sada 🏢), CompanyScreen kontakti editor,
  CompanySetup bez flote (glavni kontakt -> company_contacts), PostJob: plovilo/uvjeti/kontakt, JobCard: plovilo + CondRow + HelmVerified,
  contact.tsx lista brojeva, components: HelmVerified (assets/helm.png), CondRow; zaglavlje assets/header-logo.png.
- Uvjeti: samo smještaj + prehrana (korisnik preskočio dodatne: prijevoz, smještaj prije/poslije, uniforma).
- Ikona D2 (sidro + koncentrični signal koji nestaje prema sidru), skripta /home/claude/iconwork/v3.py. Treba novi APK.
- 05.12. 10:12: APK v2.13 (ikona D2) gotov: https://expo.dev/accounts/zvonimir11/projects/nautistaff/builds/d2fbde63-c045-4853-9356-c4147bff5ce7 ; APK_URL ažuriran kod mene, korisnik ručno u config.ts.
- 05.12.: v2.14 (OTA): VerifiedBadge posade = zlatno kormilo; KeyboardAvoidingView u VesselForm, report, lozinka; APK_URL v2.13.
- 05.12. 10:51: v2.14 radi, pushano. Sljedeće: sitne dorade dizajna (korisnik javlja), vjerojatno bez APK-a.
- 05.12. 12:01: ŽELJA: font kao na Leinom predlošku (serifni, sličan Georgia/Source Serif/Lora) umjesto Inter. Korisnik šalje još screenshotova – NE raditi dok ne kaže.
- 05.12. 12:08 popis dorada (čekam još): (1) ukloniti VERIFIED_NOTICE s svakog oglasa u Moji oglasi -> samo u uvjetima korištenja (već u TERMS t.5) ili jednom kao legenda/ⓘ. NE RADITI dok korisnik ne kaže.
- (2) Tvrtka -> Flota redak i vrh taba Flota: svaka vrsta plovila u zasebnom redu (ne sve u jednom nizu). (1b) za Verificiran: mala oznaka ⓘ uz oznaku umjesto teksta na svakom oglasu.
- 05.12.: v2.15 poslano: font Lora (ui.tsx), ⓘ na VerifiedBadge/HelmVerified (Alert s objašnjenjem, VERIFIED_NOTICE maknut iz MyJobs), fleetLines() po redovima. Korisnik: npx expo install @expo-google-fonts/lora.
- 05.12. 12:31: v2.15 na mobitelu super; WEB na laptopu izgleda slabije – 'peglanje' weba odgođeno (širi raspored za PC, npr. 2 stupca kartica, bočni izbornik, veće margine).
- 05.12. 12:45: v2.15 pushano, radi. Prijedlozi tabova (slika /home/claude/tabwork/tabs.png, make.py): A obrisi, B pomorski (svjetionik/kompas/certificate/sidro; radar/plus/sail-boat/ship-wheel), C pomorski + istaknuti središnji gumb. Ikone = MaterialCommunityIcons (@expo/vector-icons, bez APK-a). Čekam odabir (večeras).
- Odabrano: tabovi stil C (pomorski + središnji gumb: posada Prijave|Ponude(FAB svjetionik)|Dokumenti|Profil; poslodavac Oglasi(radar)|Objava(FAB zlatni +)|Flota(sail-boat)|Tvrtka(ship-wheel)). Rezerva: B.
- Prijedlozi skupina Moji oglasi (/home/claude/tabwork/seg.png, seg.py): ikone access-point (Aktivni), anchor (Popunjeni), treasure-chest-outline (Arhiva); 1 segmentirani prekidač, 2 ikone+crta+zlatna značka, 3 statusne pločice s brojem. Čekam odabir.
- ODABRANO Moji oglasi: stil 2 (ikone access-point/anchor/treasure-chest-outline, crta ispod aktivne, broj kao zlatna značka). Rezerva: 1 (segmentirani prekidač). Implementirati večeras zajedno s tabovima C (OTA).
- 05.12. 15h: v2.16 poslano: TabBar (icon/center fab, MaterialCommunityIcons), SegmentTabs (stil 2) u MyJobs; admin ikone. Korisnik: npx expo install @expo/vector-icons.
- 05.12. 15:19: v2.16 radi, korisnik oduševljen dizajnom.
- 05.12. 15:30: prijedlog ikona u stilu C (/home/claude/iconset/mock.png, mock.py; vlastite ikone plovila boats.py -> PNG + tintColor). MDI: map-marker-outline, calendar-month-outline, account-group-outline, bed-outline, silverware-fork-knife, alert-outline, timer-sand, lock-outline, flag-outline, pencil-outline, chevron-down, phone-outline, star-outline, ruler, account-multiple-outline, door. Čekam potvrdu.
- 05.12.: v2.17 poslano: src/icons.tsx (Icon, IconText, boat:* PNG + tintColor iz assets/boats), Btn/Badge/Chips/Toggle/Title/Section s icon propom, svi emojiji zamijenjeni MDI ikonama, toastovi bez emojija.
- 05.12. 15:46: v2.17 radi, pushano. Korisnik vrlo zadovoljan.
- 05.12. STRATEGIJA: pilot s poznanicima (charter firme + radnici), skupljanje iskustava; graditi community, BESPLATNO koliko god može; prioritet = baza korisnika. Web ideje čekaju dogovor s Leom.

## 05.–06.12.2026
- v2.16/v2.17 (tabovi C, skupine stil 2, ikone u cijeloj aplikaciji) pushane, rade. Web 'peglanje' čeka dogovor s Leom.
- 05.12. navečer: prvi vanjski korisnik crawlerrobo@gmail.com (poslodavac, vjerojatno bot) -> povod za admin upravljanje korisnicima.
- Strategija: pilot s poznanicima (charter firme), besplatno, rast baze. Oglašavanje kasnije: razina 1 (direktni sponzori) + 4 (anonimni izvještaji), bez APK-a; korisnik želi što manje novih APK-ova.

## v2.18 – ADMIN: KORISNICI (06.12.2026, poslano, čeka test)
- SQL 10_nadogradnja_admin_korisnici.sql: admin_audit (zapisnik), admin_list_users() (email, potvrda, blokada=banned_until,
  tvrtka, aktivnost), admin_log() za verify/unverify. Testirano lokalno; dodano u 00 (+ drop vessels/company_contacts/admin_audit).
- Edge Function admin-korisnici (block/unblock/delete; samo admin; delete briše datoteke iz bucketa cv i certificates pa auth user;
  block = ban 876000h + zatvara aktivne oglase + povlači pending prijave + briše push tokene). JWT verification isključiti.
- App: screens/admin/UsersScreen.tsx (web: tablica + bočna ploča; mobitel: kartice + detalji preko ekrana; filtri, pretraga,
  brojke, prozor za blokiranje/brisanje s upisom emaila i razloga). AdminApp: tab Korisnici (na webu zadani). App.tsx MainFrame:
  admin na webu maxWidth 1400. OTA + web, bez APK-a.
- Lokalni pregled UI-ja: /tmp/rnprev (esbuild + vlastiti react-native shim), screenshotovi wide/drawer/del/mob.
- v2.18b: TabBar značka broja uz ikonu (na webu je 'lebdjela' daleko desno od ikone).
- 06.12.: iPhone posada preko weba – korisnik NE želi rješavati sada (riješit će App Store). Prijedlog: profil gore desno na webu (široki ekran) s izbornikom Privatnost i račun + Odjava, maknuti s dna tabova na PC-u (admin + poslodavac). Čeka odluku: mock ili odmah izrada.
- 06.12. 13:44: profil gore desno ide ZAJEDNO s peglanjem weba – korisnik prvo sastavlja prijedloge. Ne raditi do tada.
- 06.12. 13:52 PEGLANJE WEBA – popis (korisnik još skuplja, NE raditi dok ne kaže):
  (a) profil gore desno (Privatnost i račun + Odjava) za ADMINA i POSLODAVCA na webu; maknuti s dna tabova na PC-u.
  (b) POSLODAVAC na webu: filtriranje i pregled OGLASA i PLOVILA (scenarij 40+ plovila) – tablice, pretraga, filtri.
  (c) Mobilna aplikacija se NE mijenja (sve samo za široki web ekran).
- 06.12. 14:00: vizualni prijedlog web poslodavca poslan (/home/claude/adminwork/mock2.py -> web_poslodavac_prijedlog.png): profil izbornik, Flota tablica (brojke, pretraga, vrste s brojem, marina, gosti, duljina, sortiranje, +Oglas po plovilu), Oglasi tablica (Aktivni/Popunjeni/Arhiva, filtri plovilo/zanimanje/mjesto/razdoblje, kandidati u bočnoj ploči). Korisnik: filtre možemo kasnije izbaciti. Čeka ostatak popisa za peglanje.

## v2.19 – WEB ZA POSLODAVCA + PROFIL GORE DESNO (06.12.2026, poslano, čeka test)
- src/webui.tsx (NOVO): useWideWeb() (web && širina >= 820), ProfileMenu (inicijali -> izbornik: Privatnost i račun u prozoru, Odjava, verzija),
  FilterSelect (padajući izbornik, measureInWindow), RangeInput, SearchBox, TableHead (sortiranje), TableRow, Pill, StatTile, sortBy, inRange.
- App.tsx Header: na širokom webu (admin/poslodavac) ProfileMenu umjesto natpisa uloge. AdminApp + CompanyScreen: privatnost/odjava/verzija
  na dnu samo kad NIJE široki web.
- FleetTable.tsx (NOVO): tablica flote (brojke, pretraga, vrsta s brojem, marina, gosti od-do, duljina od-do, sortiranje, aktivni oglasi po plovilu,
  Uredi, "+ Oglas" -> PostJobScreen prop vesselId preselektira plovilo).
- MyJobsScreen: renderApplicant() izdvojen (isti na mobitelu i webu); na širokom webu tablica (filtri plovilo/zanimanje/mjesto/mjesec polaska,
  sortiranje, arhiva po defaultu silazno) + bočna ploča s kandidatima (Prihvati/Odbij/CV/kontakt/prijava, Završi oglas / Objavi ponovno).
- Mobilna aplikacija nepromijenjena. Bez APK-a, bez SQL-a. Pregled: /tmp/rnprev (build2.mjs, entry2.jsx, sb2.js mock).
- v2.19b: PostJobScreen 'Vrsta plovila' (Drugo plovilo) pokazivala 'boat:sailboat Jedrilica' (ostatak iz v2.17) -> sada ikona + naziv.
- 06.12. 15:04: v2.18, v2.19, v2.19b POSTAVLJENO i pushano (korisnik potvrdio). Sljedeće: ostatak peglanja weba kad korisnik/Lea pošalju popis.

## v2.20 – PLOVILO: KATEGORIJA + MODEL + IME (06.12.2026, poslano, čeka test)
- Uzrok: oglas pamti naziv plovila kao tekst -> nakon preimenovanja stari nazivi u filtru; ručno upisana plovila spremala su vrstu kao naziv.
- SQL 11_nadogradnja_plovilo_model_ime.sql: vessels.model (obavezno 1-60), name sada neobavezno (<=60); dosadašnji name -> model;
  nova kategorija speedboat (Gliser) u vessels i jobs; vessel_display(model,name) = "Model · Ime";
  trigger vessels_sync_jobs (security definer): promjena model/ime/kategorija -> jobs.vessel + vessel_type za sve oglase tog plovila;
  jednokratna sinkronizacija postojećih oglasa. Testirano lokalno, dodano u 00.
- App: vessel.ts vesselDisplay(), Gliser (assets/boats/speedboat.png, /tmp/sb); VesselForm Kategorija + Model + Ime; kartice flote model + „ime";
  FleetTable stupci KATEGORIJA/MODEL/IME; PostJob chips vesselDisplay, ručni unos "Model i ime"; MyJobs (web) filtar KATEGORIJA + PLOVILO iz flote
  (trenutni naziv) + "Ostala plovila (ručni unos)". Bez APK-a (nova PNG ikona ide preko OTA).
- 06.12. 15:41: v2.20 postavljena i pushana. OTVORENO za sljedeću sesiju:
  (1) greške u opcijama filtara/sortiranja (korisnik će pokazati screenshotovima koje točno),
  (2) OBJAVA OGLASA (ručni unos / "Drugo plovilo"): odvojeno KATEGORIJA (kao sada) + MODEL + IME umjesto jednog polja "Model i ime";
      vjerojatno trebaju i jobs.vessel_model / jobs.vessel_name (ili spremanje u vessel kao "Model · Ime") - odlučiti pri izradi.

## v2.21 – POPRAVCI PLOVILA (06.12.2026 navečer, poslano, čeka test)
- Filtar KATEGORIJA nije nudio Motornu jahtu: stari oglasi (prije flote) imaju vessel_type NULL, a vrstu samo kao tekst u vessel.
  vessel.ts: jobVesselType(type, vessel) (fallback po nazivu vrste), splitVessel("Model · Ime"), jobVesselText() (premješten iz JobCard).
- Poslodavac (mobitel i web ploča) sada na oglasu vidi plovilo (model · ime · kategorija · duljina · gosti) i uvjete (CondRow), kao posada.
- Objava, "Drugo plovilo": Kategorija + MODEL + IME odvojeno (sprema se kao "Model · Ime"); ponovna objava rastavlja naziv.
- Bez SQL-a, bez APK-a. Datoteke: vessel.ts, JobCard.tsx, MyJobsScreen.tsx, PostJobScreen.tsx.
- 06.12. 17:47: v2.21 pushana; korisnik obrisao sve oglase i plovila (SQL delete jobs/vessels) radi čistog testiranja – sada sve izgleda dobro.

## v2.22 – POSLOVI U BAZI (06.12.2026 navečer, poslano, čeka test)
- Zanimanja u bazi (utils CATEGORIES base:true): Čistačica, Serviser, TEHNIČAR (novo, 'technician'), Base manager. isBaseJob().
- SQL 12_nadogradnja_poslovi_u_bazi.sql: category + 'technician', pay_unit + 'hour', jobs.contract ('fixed'|'permanent'|null=more),
  contract_months (1-12, samo fixed), notes (<=1000); live_feed vraća contract, contract_months, notes. Testirano, dodano u 00.
- Objava za posao u bazi: bez plovila i uvjeta za posadu; Vrsta ugovora (određeno/neodređeno), Trajanje 3/6/9 mj. ili ručno 1-12;, Napomena/opis posla;
  "Početak rada", sat 08:00, bez trajanja u danima; plaća po mjesecu/satu; bez napojnica; rok za prijave = DATUM (do 23:59, najkasnije početak rada), zadano +7 dana. Poslovi na moru zadržavaju gumbe roka (30 min…).
  end_at: određeno = start + N mj., neodređeno = start + 365 dana (samo za kalendar/preklapanja). duration "6 mj." / "neodređeno".
- Prikaz (posada JobCard, poslodavac mobitel + web ploča/tablica, moje prijave): "Rad u bazi", "od pon 1.4.2027. · ugovor na određeno · 6 mj.",
  napomena. utils: contractLabel(), jobPeriodText(), formatPay 'hour' -> "/ sat".
- Korisnik odabrao: plaća mjesečno + po satu; određeno = početak + broj mjeseci; smještaj potpuno izbačen.
- v2.22: polje u objavi 'Bruto plaća (€)' samo za poslove u bazi; na moru 'Plaća (€)'.
- 06.12. 19:00: v2.22 instalirana (vidi se Tehničar). Prijedlog (mock3.py -> profil_tvrtke_prijedlog.png): oznaka tvrtke + OIB gore desno (web padajući prozor, mobitel donji prozor) sa sudskim registrom (seli iz kartice Tvrtka); na PC-u kontakt kandidata bez 'Nazovi' -> veliki broj + Kopiraj broj + WhatsApp Web + E-mail; tablica oglasa uz otvorenu ploču skriva Mjesto/Prijava. ČEKA odobrenje.

## v2.23 – OZNAKA TVRTKE GORE DESNO + KONTAKT NA PC-u (06.12.2026, poslano, čeka test)
- src/companyBadge.tsx (NOVO): poslodavac u zaglavlju vidi ime tvrtke + OIB (kormilo ako verificirana); klik -> web padajući prozor,
  mobitel donji prozor: RegistryCheck (podaci Sudskog registra + "Provjeri ponovno") + status verifikacije. Zamjenjuje natpis POSLODAVAC.
- EmployerApp CompanyScreen: sekcija "Sudski registar" maknuta (u uređivanju OIB ostaje).
- contact.tsx: na širokom webu umjesto "Nazovi" veliki broj (095 388 7979) + "Kopiraj broj" + "WhatsApp Web" (web.whatsapp.com/send); mobitel isto kao prije.
- MyJobs (web): uz otvorenu ploču skriveni stupci Mjesto (i Prijava u Popunjeni/Arhiva). Bez SQL-a, bez APK-a.
- 06.12. 19:16: v2.22 i v2.23 rade, pushano. Korisnik oduševljen.

## IDEJE ZA KASNIJE (eventualne mogućnosti – NE raditi dok korisnik ne kaže; uključiti u budući rezime)
- SVIJETLA TEMA ("white edition"): izbor u profilu Automatski / Tamna / Svijetla; tamna ostaje glavni identitet.
  Argument: čitljivost na suncu (posada na rivi). Trošak ~2-3 sesije (boje su često upisane izravno, treba pročešljati), bez APK-a.
  Kada: nakon pilota, ako testeri spomenu čitljivost.
- RUČNI "WEB MODE": u izborniku profila "Prikaz: Automatski / Uvijek računalo" (tablice s vodoravnim klizanjem na uskom prozoru),
  zbog rada s više ekrana / suženih prozora. Sad je automatski prag 820 px (namjerno). ~pola sesije, bez APK-a. Kada: ako testeri prijave.
- Ranije zapisano: iPhone/App Store, Google Play, karta (pin po marini), QR dijeljenje dokumenata, dodatni uvjeti posade
  (prijevoz, smještaj prije/poslije, uniforma), oglašavanje razina 1 + 4, Supabase Pro.

## v2.24 – POZOVI KOLEGU (06.12.2026 navečer, poslano, čeka test)
- src/invite.tsx (NOVO): gumb "Pozovi kolegu" u profilu posade (iznad Privatnosti) i u kartici Tvrtka. Mobitel: Share (sustavni izbornik);
  web: navigator.share ili kopiranje poruke. Tekst po ulozi + Android: https://nautistaff.com/android + Web: https://nautistaff.com.
- config.ts: INVITE_ANDROID_URL, INVITE_WEB_URL. Kratki link /android = Cloudflare Redirect Rule (302) na trenutni APK
  (kod novog APK-a mijenja se samo odredište u Cloudflareu). Preporuka: držati vlastitu kopiju APK-a (npr. Google Drive) – Expo možda ne čuva buildove zauvijek.
- 06.12. 20:11: v2.24 (Pozovi kolegu + Cloudflare /android redirect) radi, pushano.

## 07.12.2026 – SKUPLJANJE PRIJEDLOGA (NE programirati dok korisnik ne kaže)
- (1) ADMIN NA MOBITELU: "Privatnost i račun" + "Odjava" + verzija ponavljaju se na dnu sva 3 taba (Dokumenti, Tvrtke, Prijave)
      -> premjestiti gore desno (kao ProfileMenu na webu; na mobitelu umjesto natpisa ADMIN). Korisnik još skuplja prijedloge.
- Opaženo na screenshotu: novi korisnici (Goran Gelic / Tech unit verificiran, Lea lea@nautistaff.com / Charter Split čeka, OIB nije upisan · Hvar).
- (2) Korisnik želi ići prema GOOGLE PLAY. Pitao: alat za crasheve (Sentry: free 5k događaja/mj, @sentry/react-native = NOVI APK -> spojiti s Play buildom;
      Play Console ima i svoje izvješće o rušenjima) i mogućnost da korisnici prijave greške/prijedloge (NE postoji; prijedlog: "Pošalji dojam / prijavi grešku"
      -> tablica feedback + admin tab, auto verzija/uređaj/uloga, OTA bez APK-a, ~1 sesija).
      VAŽNO za Play: osobni račun (nakon 13.11.2023.) -> zatvoreno testiranje min. 12 testera 14 dana zaredom prije produkcije; organizacijski račun izuzet (treba tvrtka + D-U-N-S).
      Pilot može poslužiti kao to zatvoreno testiranje (preporuka 15-20 testera).
- (3) PRAVNI TEKSTOVI: Lea poslala prijedloge (Uvjeti, Politika, Ostalo). Poslao revidirane PRIJEDLOG txt (/home/claude/legal): čl. 9 autorska prava
      (9.1-9.5, scraping, licencija korisničkog sadržaja), verifikacija poslodavca, prigovori 15 dana (čl. 12), ograničenje odgovornosti (namjera/krajnja nepažnja),
      Politika: maknut sanitarni datum (aplikacija ga NE obrađuje), dodani flota/kontakti/admin zapisnik/podsjetnici; tipfeleri. [ROK] za admin zapisnik.
      OTVORENO: brisanje neaktivnih računa nakon 24 mj. + e-mail 30 dana prije NIJE implementirano (treba pg_cron + e-mail) prije objave tog obećanja.
      Savjet: žig (DZIV/EUIPO) za naziv/logo; ugovor Lea-Zvonimir o pravima na kod; AI-generirani kod -> zaštita samo uz ljudski kreativni doprinos.
      Kad Lea/odvjetnik potvrde: prepisati u app/src/legal.ts + TERMS_VERSION (traži ponovno prihvaćanje).

## v2.25 – DOJMOVI, BRISANJE NEAKTIVNIH, PRAVNI TEKSTOVI, ADMIN PROFIL (07.12.2026, poslano, čeka test)
- Vlasnici (nositelji prava): Lea Gelić i Zvonimir Soldo (potvrdio korisnik). Lea ostaje pružateljica usluge / voditeljica obrade.
- legal.ts: TERMS_VERSION 2026-12-07 (svi ponovno prihvaćaju), novi Uvjeti (čl. 9 autorska prava, 12 prigovori...), Politika (feedback, admin zapisnik 3 god.,
  neaktivni 24 mj., Sentry + Google Play kao primatelji). RIGHTS_HOLDERS, COPYRIGHT '© 2026 NautiStaff Live. Sva prava pridržana.' (u profilu ispod verzije i u ProfileMenu).
- public/: uvjeti.html, privatnost.html, brisanje-racuna.html, impressum.html (generirano iz legal.ts skriptom /tmp/legalgen/gen.mjs) -> nautistaff.com/privatnost itd. (za Google Play).
- SQL 13: feedback (+RLS, max 10/dan), profiles.inactive_warned_at (+protect, touch_last_seen ga briše), inactive_accounts_due(), mark_inactive_warned(),
  purge_old_admin_audit(), admin_audit action + 'auto_delete_inactive', pg_cron 'nautistaff-ciscenje-racuna' 03:15 UTC -> Edge ciscenje-racuna (x-cron-key iz Vaulta 'nautistaff_cron_key').
- Edge ciscenje-racuna: CRON_KEY + BREVO_API_KEY tajne; upozorenje e-mailom (Brevo API) nakon 23 mj., brisanje 30 dana kasnije (datoteke + auth user + audit), dry_run.
- feedback.tsx: FeedbackModal + FeedbackButton (profil posade, Tvrtka, ProfileMenu za ne-admine); admin: sekcija "Dojmovi i greške" u tabu Prijave (+badge).
- Admin: ProfileMenu i na mobitelu (umjesto natpisa ADMIN); privatnost/odjava maknuti s dna tabova.

## v1.1.0 – GOOGLE PLAY BUILD + SENTRY (07.12.2026, paket poslan; raditi NAKON v2.25)
- app.config.js: version '1.1.0' (runtime 1.1.0 -> stari APK 1.0.0 više ne dobiva OTA), plugin '@sentry/react-native/expo'.
- eas.json production: app-bundle (.aab), channel production, env SENTRY_DISABLE_AUTO_UPLOAD=true (bez upload source mapa).
- src/sentry.ts (web no-op) + src/sentry.native.ts (init bez PII, tracesSampleRate 0, tag role); config.ts SENTRY_DSN (prazno = isključeno). Sentry regija EU.
- Korisnik: npx expo install @sentry/react-native; eas build -p android --profile production; OTA za Play: eas update --channel production --environment production.
- Play: osobni račun (Lea), zatvoreno testiranje 12+ testera 14 dana; tekstovi/Data safety u PLAY_TEKSTOVI_I_OBRASCI.txt; ikona 512 + feature graphic (/home/claude/play).
- 07.12. 18:57: v2.25 postavljena i pushana (ciscenje-racuna: korisnik testirao dry_run; ključ riješen). Sljedeće: v1.1.0 Google Play (Sentry, .aab, Play Console, zatvoreno testiranje).
- 07.12. 18:58: ciscenje-racuna dry_run OK (ok True, prazni popisi, brevo_kljuc True).

## GOOGLE PLAY – STATUS (09.–12.12.2026)
- Play developer račun: OSOBNI, na zvonimir.soldo@gmail.com (identitet potvrđen 08.12.). Javni kontakt: lea@nautistaff.com.
- Aplikacija kreirana: NautiStaff Live, hr.nautistaff.app, Free, zadani jezik hrvatski (engleski prijevod maknut).
- Svi obrasci ispunjeni (privacy, sign-in details s 2 demo računa, ads NE, content rating, 18+, data safety, gov/fin/health NE, advertising ID NE, kategorija Business).
  - Demo računi: zvonimir.soldo+playposada@gmail.com (Demo Posada, skiper) i zvonimir.soldo+playposlodavac@gmail.com (NautiStaff Demo Charter, verificiran; plovilo Lagoon 42 „Bella”; oglas „DEMO ne prijavljivati se!”). Lozinka je kod korisnika.
  - Data safety: sve „Collected”, ništa „Shared”; delete account URL nautistaff.com/brisanje-racuna; djelomično brisanje = No.
  - Store listing: tekstovi iz PLAY_TEKSTOVI_I_OBRASCI.txt; screenshotovi 1080x1920 (/home/claude/shots, „SAIL CROATIA” -> „DEMO SAIL”, naslov demo oglasa -> „Skiper za tjedni čarter”); AI oznaka: korisnik odlučuje (preporučeno označiti ikonu, feature grafiku i screenshotove 01/02/06).
- Closed testing (Alpha): lista „Testeri” (15+ adresa), feedback lea@nautistaff.com, release 5 (1.1.0) poslan 09.12., ODOBREN 10.12.
- Testerski link: https://play.google.com/apps/testing/hr.nautistaff.app (prvo „Become a tester”, stari APK deinstalirati).
- Sljedeće: 12+ testera opt-in 14 dana zaredom -> Apply for production. Nakon toga Cloudflare /android -> Play stranica.
- OTA za Play korisnike: eas update --channel production --environment production. Stari APK 1.0.0 više ne prima OTA.

## v2.26 – TIPKOVNICA NE PREKRIVA POLJA (12.12.2026, poslano, čeka test)
- Problem (Android 15+/edge-to-edge): tipkovnica prekriva lozinku na prijavi, polja plovila itd.
- Novo src/keyboard.tsx: KeyboardScroll (ScrollView + donji razmak = koliko tipkovnica prekriva okvir, mjereno measureInWindow; nakon otvaranja odskrola do polja u fokusu) i KeyboardPad (za dijaloge).
- Screen (components.tsx) koristi KeyboardScroll -> svi ekrani s obrascima. AuthScreen: maknut vanjski KeyboardAvoidingView. FleetScreen modal plovila: KeyboardScroll. feedback/report/privacy/UsersScreen: KeyboardAvoidingView -> KeyboardPad.
- Samo OTA (production kanal), bez novog builda.

## v2.27 – ZADNJE AKTIVAN S VREMENOM U ADMINU (12.12.2026, poslano, čeka test)
- SQL 14_nadogradnja_zadnja_aktivnost.sql: admin_list_users() vraća i last_seen_at + app_version (drop + create; dodano i u 00).
- UsersScreen: stupac "ZADNJE AKTIVAN" (when(): "prije X min" / "danas HH:MM" / "jučer HH:MM" / "dd.mm. HH:MM"); lastActive = last_seen_at ?? last_sign_in_at; detalji: Zadnje aktivan, Verzija aplikacije, Zadnja prijava (lozinkom). Zaglavlje tablice paddingRight 8 (nije se preklapalo).
- last_seen_at se bilježi pri otvaranju/povratku u aplikaciju, najviše svakih 30 min (App.tsx touch_last_seen) – ista mjera kao "Aktivni danas".
- Ideja za kasnije (ne raditi bez dogovora): sortiranje/filtar "aktivni danas" u Korisnicima.

## v2.28 – ADMIN: POGLEDAJ PRIJAVLJENI OGLAS (12.12.2026, poslano, čeka test)
- AdminApp: na prijavi oglasa gumb "Pogledaj oglas" -> modal: razlog/komentar/prijavitelj, JobCard (preview), objavio (profil vlasnika tvrtke + tvrtka), vrijeme objave, popunjenost, rok; Ukloni oglas / Riješeno / Zatvori.
  - podaci: jobs select('*, companies(name, verified, rating, registry_ok, profiles(full_name))') -> mapirano u FeedJob.
- JobCard: novi prop preview (umjesto gumba "Prijavi se" prikazuje status Aktivan/Popunjen/Zatvoren).
- Bez SQL-a, samo OTA (production) + web.
- Primljeni dojam (Mirko Silić, 11.12.): kod uvećanih slova na mobitelu (postavke vida) prikaz je neuredan. Mogući popravak: maxFontSizeMultiplier u src/ui.tsx (Text/TextInput) – NE raditi bez dogovora.
- Napomena: korisnik pita za „SAIL CROATIA” (njegova testna tvrtka s oznakom Verificiran) – savjetovano preimenovati ako nije stvarna tvrtka uz dopuštenje.

## v2.29 – UVEĆANA SLOVA (12.12.2026, poslano, čeka test)
- Dojam Mirko Silić: kod uvećanih slova (postavke vida) oznake i tekst se preklapaju (LIVE·HITNO preko plaće, "Dokume-nti" u izborniku).
- ui.tsx: Text i TextInput imaju zadani maxFontSizeMultiplier = MAX_FONT_SCALE (1.3); može se pregaziti propom.
- JobCard: gornji red flexWrap + rowGap, plaća flexGrow/textAlign right (prelazi u novi red umjesto preklapanja).
- components.tsx: TabBar natpis numberOfLines 1 + adjustsFontSizeToFit (min 0.75); Badge tekst numberOfLines 1.
- Kod normalne veličine slova izgled nepromijenjen (provjereno u pregledu).

## v2.30 – PROFIL GORE DESNO ZA SVE + GUMBI KOD UVEĆANIH SLOVA (12.12.2026, poslano, čeka test)
- Odobren prijedlog (adminwork/profil_gore_desno_prijedlog.png). App.tsx Header: ProfileMenu uvijek (sve uloge, i mobitel); natpis POSADA maknut; lijevi naslov flexShrink + numberOfLines 1.
- companyBadge: na mobitelu bez OIB-a, maxWidth = max(80, min(125, width-270)). webui ProfileMenu: strelica samo na webu.
- EmployerApp (Tvrtka) i WorkerProfileScreen: maknuti Privatnost i račun, Odjava, verzija (sve u izborniku gore desno).
- privacy.tsx: locationListeners (Set) – PrivacySection ih pozove pri promjeni lokacije; WorkerApp se pretplati -> updateLocation.
- components.tsx: useBigFont() (native && fontScale > 1.15) i BtnRow (normalno red desno; kod velikog fonta column-reverse, stretch). Primijenjeno: LicencesScreen, privacy (lozinka), report, EmployerApp (uredi tvrtku), FleetScreen (Spremi/Odustani/Obriši).
- Korisnik traži: kod NORMALNE veličine fonta sve mora ostati kao prije.

## v2.31 – FOTOGRAFIJE PROFILA I MEĐUSOBNE OCJENE (13.12.2026, OBJAVLJENO: SQL 15 provjeren, edge funkcije, eas update)
- Prijedlog odobren (adminwork/fotografija_i_ocjene_prijedlog.png): fotografija bez builda (expo-document-picker), ocjene sa zvjezdicama + oznakama + komentarom (300).
- SQL 15_nadogradnja_fotografije_ocjene.sql (+ u 00, + drop ratings u 00):
  - profiles.avatar_path, companies.logo_path (check: u vlastitoj mapi), worker_profiles.rating_count, companies.rating_count (zaštićeni u protect_* triggerima).
  - bucket "avatars" (public, 3 MB, jpeg/png/webp); politike: insert/update vlastita mapa, select/delete vlastita mapa ili admin.
  - tablica ratings (application_id, job_id, company_id, rater_id, ratee_id, direction worker_to_company|company_to_worker, stars, tags[], comment ≤300, revealed_at, hidden; unique(application_id, direction)); RLS select: autor, admin ili (revealed i ne hidden); upis samo submit_rating.
  - rating_opens_at(start,end) = least(end, start+30 dana); rok 60 dana; samo status 'accepted'.
  - submit_rating (otkriva obje kad ocijene oboje, inače push drugoj strani), refresh_ratings(user), my_pending_ratings(), ratings_for(user), ratings_daily() (cron 'nautistaff-ocjene' 0 9 * * *: otkrij starije od 14 dana + push podsjetnik kad se suradnja otvori).
  - reports.rating_id + nova insert politika; admin_audit akcije hide_rating/show_rating/remove_photo; admin_set_rating_hidden, admin_remove_photo.
  - live_feed + company_logo, company_rating_count; admin_list_users + avatar_path, logo_path, rating, rating_count; export_my_data + ocjene.
  - Testirano lokalno: tok ocjenjivanja, naslijepo, agregati, zaštita od izravnog upisa/izmjene.
- Edge funkcije admin-korisnici i ciscenje-racuna: BUCKETS + 'avatars' (cv_path samo za bucket cv). privacy.tsx removeMyFiles + avatars.
- App: src/avatar.tsx (photoUrl, Avatar, PhotoEditor, pickAndUploadPhoto, photoListeners), src/ratings.tsx (Stars, RatingLine, RateModal, PendingRatings, RatingsList, RatingsModal, TAGS, MIN_RATINGS=3, ocjenaWord).
  - WorkerProfileScreen: fotografija + RatingLine + sekcija "Ocjene poslodavaca". EmployerApp Tvrtka: logo + "Ocjene posade".
  - MyJobsScreen: kandidat s fotografijom i ocjenom (dodir -> RatingsModal), PendingRatings na vrhu. ApplicationsScreen: PendingRatings na vrhu.
  - JobCard: logo tvrtke (44) uz naslov, ocjena poslodavca od 3 ocjene. ProfileMenu (webui): vlastita fotografija u krugu.
  - report.tsx: ratingId + razlozi za ocjenu. AdminApp: prijavljena ocjena (zvjezdice, komentar) + Sakrij/Vrati; UsersScreen: fotografija, ocjena, "Ukloni fotografiju".
- Pravno: TERMS_VERSION 2026-12-13 (ponovna potvrda), Uvjeti t.5 i Politika (2,3,4,5,6,8) dopunjeni; public/*.html regenerirani (/tmp/legalgen/gen.mjs, brisanje-racuna: put preko kruga gore desno + fotografija/ocjene). Lea treba pročitati.
- REDOSLIJED: SQL prije OTA-a (inače MyJobs/Admin upiti padaju zbog novih stupaca).

## v2.32 – KRATKI PROFILI, ZATVORENE PRIJAVE, LOGO GORE DESNO (13.12.2026, objavljeno)
- Bez SQL-a, bez edge funkcija, bez builda – samo `eas update` (+ web).
- Novo: src/profileView.tsx – WorkerProfileModal (poslodavac: fotografija, zanimanje, iskustvo, kategorije, jezici, brodovi, "O meni", odustajanja, ocjene poslodavaca), CompanyProfileModal (posada: logo, verifikacija/sudski registar, baza, "Na NautiStaffu od", ocjene posade; čita companies select * – RLS companies_select je true), CompanyLogoButton (logo koji otvara profil).
- MyJobsScreen: dodir na fotografiju/ime/ocjenu kandidata -> WorkerProfileModal (umjesto RatingsModal); select worker_profiles + vessels, bio, categories. U "Aktivni" zatvorene prijave (rejected/cancelled/closed/quit) skrivene iza "Zatvorene prijave (n)" po oglasu; KANDIDATI (n) broji samo aktualne. Isto u web bočnoj ploči.
- JobCard: logo -> CompanyLogoButton (FeedJob.company_id, live_feed ga već vraća). Admin pregled oglasa nema company_id -> logo nije klikabilan.
- ApplicationsScreen: logo poslodavca (44) uz naslov -> profil poslodavca; select companies(id, name, logo_path). Pravna napomena (WORKER_NOTICE) skrivena iza ikone vage (dodir pokaže/sakrije), u redu s "Odustani od posla".
- ProfileMenu (webui): poslodavac bez osobne fotografije -> logo tvrtke u krugu gore desno (companies.logo_path po owner_id).
- Prijedlog iz Dojmova (Nada Soldo, 13.12.) pokriven ovom verzijom -> može se označiti Riješeno.

## v2.33 – ZATVORENE PRIJAVE I U POPUNJENIMA/ARHIVI + VAGA ZA POSLODAVCA (13.12.2026, objavljeno)
- Samo MyJobsScreen.tsx, samo `eas update` (+ web).
- renderApps: u svim skupinama (Aktivni, Popunjeni, Arhiva) zatvorene prijave (rejected/cancelled/closed/quit) skrivene iza "Zatvorene prijave (n)"; u Popunjeni/Arhiva naslov "ANGAŽIRANA POSADA" i odmah vidljivi samo prihvaćeni.
- Uz prihvaćenog kandidata ikona vage (lijevo, u redu s "Prijavi korisnika") -> pokaže EMPLOYER_NOTICE.

## v2.34 – "POPUNJENO 1/1" NA POPUNJENIM OGLASIMA (13.12.2026, objavljeno)
- JobCard: kad je oglas popunjen (job_status 'filled' ili nema slobodnih mjesta) umjesto "0 mjesta" piše "Popunjeno filled/spots".
- Odluka korisnika: popunjeni oglasi OSTAJU u Ponudama 3 sata nakon popune (live_feed: closed_at > now()-3h, na dnu popisa) – ne mijenjati.
- Paket sadrži i MyJobsScreen.tsx iz v2.33 (ako v2.33 još nije poslan, ide zajedno).

## v2.35 – MOJE PRIJAVE S PUNIM PODACIMA OGLASA (13.12.2026, objavljeno, radi)
- JobCard.tsx: izdvojena komponenta JobInfo (logo+naslov+tvrtka+verifikacija/sudski registar+ocjena, plovilo, mjesto, rad u bazi, termin+trajanje, mjesta/dozvola, CondRow, napomena). JobCard je koristi (izgled Ponuda nepromijenjen).
- ApplicationsScreen: kartica prijave = vrh kao na oglasu (status prijave lijevo, plaća + napojnice desno) + JobInfo (hideSpots: bez "Popunjeno 1/1", samo dozvola/jezik) + dosadašnji dio prijave (poruke, kontakt, vaga, Povuci/Odustani).
  - select jobs proširen: company_id, vessel*, duration, licence, spots, filled, tips, is_vip, status, crew_cabin, food, food_allowance, notes; companies + verified, registry_ok, rating, rating_count.
  - Riješeno i: oznaka statusa više ne pada ispod dugog naslova.

## SLJEDEĆE (dogovoreno 13.12.)
- Web za poslodavca: provjeriti brzi pristup profilima (kandidati u bočnoj ploči, zatvorene prijave, vaga) na velikom ekranu i doraditi što nedostaje.

## v2.36 – SLIKA: PREGLED "KAKO ME VIDE DRUGI", PRAVILA U PROZORU, GLOBUS ZA JEZIKE (14.12.2026, poslano, čeka test)
- Bez SQL-a i builda, samo `eas update` (+ web).
- avatar.tsx PhotoEditor: dodir na sliku -> onPreview (ako je zadan), kružić s fotoaparatom -> izmjena. Prozor izmjene ima pravila (photoRules) kao tekst; bez slike: "Odaberi sliku / Odustani" s pravilima. PhotoRules komponenta uklonjena (pravila više nisu na kartici profila).
- WorkerProfileScreen: dodir na fotografiju -> WorkerProfileModal (podaci iz obrasca, kategorije, ocjene); gumb "Spremi profil" -> "Spremi podatke".
- EmployerApp (Tvrtka): dodir na logo -> CompanyProfileModal (kako ga vidi posada).
- Ikona za strane jezike: 'translate' -> 'web' (globus) u profileView i MyJobsScreen.

## SKALIRANJE – PLAN (dogovor 14.12.2026, NE raditi dok korisnik ne kaže)
Supabase je na FREE planu: 500 MB baza, 1 GB datoteke, 5 GB promet/mj., pauza nakon 7 dana neaktivnosti.
Brzina nije problem (svaki korisnik učitava samo svoje + aktivne oglase). Prvo se puni prostor za DATOTEKE
(procjena 3–6 MB po korisniku s CV-om/certifikatima -> 1 GB oko 200–300 korisnika s dokumentima), zatim promet.
Koraci kad dođe vrijeme (postupno, kako raste broj korisnika):
1. Pratiti Supabase -> Organization -> Usage (jednom tjedno).
2. SQL: bucketi cv i certificates limit 50 MB -> 5 MB (+ dozvoljeni tipovi PDF/JPG/PNG).
3. Sljedeći BUILD: smanjivanje fotografija prije uploada (~200 KB), kamera + izrezivanje (expo-image-manipulator / image-picker).
4. Prijelaz na Pro ($25/mj.: 8 GB baza, 100 GB datoteke, 250 GB promet, bez pauziranja) prije nego se dosegne 1 GB datoteka.
5. Admin "Korisnici": učitavanje po stranicama kad korisnika bude puno (sada učitava sve odjednom).

## v2.37 – FAZA A: POČETNI EKRAN + HR/EN (14.12.2026, objavljeno, radi)
Plan jezika (dogovor 14.12.): A) početni ekran + temelj prijevoda + prijava/registracija/lozinka; B) posada; C) poslodavac (+admin po želji);
D) obavijesti i poruke iz baze na jeziku korisnika (SQL, jezik u profiles), engleski Uvjeti/Politika (Lea odobrava);
E) gumb "Prevedi" za korisničke upise (DeepL API Free 500k znakova/mj., edge funkcija + tablica s pamćenjem prijevoda, ključ samo u Supabase secrets, navesti u Politici privatnosti).
Prekidač u izborniku gore desno ("Jezik / Language") dodaje se tek kad je posada prevedena (nakon B).
- NOVO src/i18n.tsx: tr('hr','en'), useLang(), setLang(), loadLang() (AsyncStorage 'nautistaff.lang'), LangToggle. Zadani jezik UVIJEK hr (i kad je mobitel na engleskom).
- App.tsx: loadLang() uz loadFonts() prije prvog prikaza.
- AuthScreen: početni ekran (veliki logo, opis, Prijava / Registracija, HR|EN gore desno) -> obrazac s "Natrag", HR|EN, poveznica Prijava<->Registracija. Svi tekstovi i poruke HR/EN.
- ResetPasswordScreen: HR/EN + prekidač.
- Pravilo za prijevod: tr('Hrvatski', 'English') izravno u kodu; komponenta koja prikazuje tekst poziva useLang().

## v2.38 – FAZA B: POSADA NA ENGLESKOM (14.12.2026, objavljeno)
- Paket = cijela mapa src + App.tsx (puno datoteka). Bez SQL-a i builda.
- App.tsx Root: useLang(); key = `${profile.id}-${lang}` -> promjena jezika iscrta prijavljeni dio ispočetka (tab se vrati na zadani). Header zove useLang().
- Popisi s getterima (tekst na trenutnom jeziku): CATEGORIES.name (+ .hr), VESSEL_TYPES.label/plural (+ .hr za bazu i prepoznavanje starih oglasa), CREW_CABINS, FOODS, STATUS/REVIEW mape.
- U BAZU UVIJEK HRVATSKI: PostJob vessel = VESSEL_TYPES.hr, duration = daysLabel(n,'hr'); vrste dokumenata, oznake ocjena (TAGS), razlozi prijave (REASONS) spremaju se HR, prikaz preko TYPE_EN / TAG_EN (tagLabel) / REASON_EN.
- JobCard: durationText() prevodi spremljeno "7 dana" / "6 mj." / "neodređeno".
- Prevedeno: utils (dani, plaća, ugovor, greške), vessel, components (Verificiran, Osvježi), alert (U redu), contact, invite, datePicker, files, WorkerApp, FeedScreen, JobCard, ApplicationsScreen, LicencesScreen, WorkerProfileScreen, CalendarSection, ratings, profileView, avatar, report, feedback, privacy (+TermsGate, Uvjeti/Politika ostaju HR uz napomenu na EN), webui ProfileMenu.
- NOVO src/notices.ts: employerNotice()/workerNotice() (EN prijevod napomena; legal.ts NE smije uvoziti i18n jer ga koristi generator web stranica).
- Izbornik gore desno: "Jezik / Language" HR|EN za posadu; poslodavcu/adminu samo ako su već na EN (da se mogu vratiti).
- OSTAJE HR (faza D): push obavijesti i poruke iz baze (npr. tekst preklapanja termina "Preklapa se s: poslom …", greške iz RPC), Uvjeti i Politika, kanal obavijesti "Ponude i prijave". Korisnički upisi (naslovi, licence, "O meni") -> faza E (Prevedi).

## v2.39 – FAZA C: POSLODAVAC NA ENGLESKOM (14.12.2026, objavljeno)
- Paket = cijela mapa src (App.tsx nepromijenjen od v2.38). Bez SQL-a i builda.
- Prevedeno: CompanySetupScreen, EmployerApp (+ Tvrtka, kontakti, InfoRow), MyJobsScreen (mobitel + web tablica i bočna ploča, PHASE/APP_STATUS getteri, mjeseci), PostJobScreen (DEADLINES(), dani, ugovor, svi natpisi i upozorenja), FleetScreen + VesselForm, FleetTable, placePicker, companyBadge, registry, webui RangeInput.
- U bazu i dalje HR: oznaka kontakta "Glavni kontakt" (prikaz EN preko contactLabel u contact.tsx), "Moja lokacija", duration, vessel (VESSEL_TYPES.hr). MyJobs: stari oglasi s vessel = hrvatski naziv vrste prikazuju se prevedeno.
- Izbornik gore desno: prekidač jezika za posadu i poslodavca; admin samo ako je već na EN. ADMIN EKRANI OSTAJU NA HRVATSKOM (odluka 14.12.).
- Sljedeće: FAZA D (obavijesti i poruke iz baze na jeziku korisnika – SQL: profiles.lang; engleski Uvjeti/Politika nakon Leine potvrde), FAZA E (gumb Prevedi).

## v2.40 – OZNAKA "GLAVNI KONTAKT" NA ENGLESKOM (14.12.2026, objavljeno)
- contact.tsx: export contactLabel(); koristi se i u PostJob (odabir kontakta za oglas) i Tvrtka (prikaz kontakata). Polje za uređivanje oznake ostaje kako je upisano (korisnikov tekst).
- NAPOMENA ZA PROVJERU: tsc filter u /tmp/tc9 NE SMIJE skrivati TS2304 (Cannot find name) – tako se hvata zaboravljeni import (npr. tr, contactLabel). Jedina očekivana TS2304 je __DEV__ u sentry.native.ts.

## DOGOVOR 14.12. navečer
- Testeri nekoliko dana testiraju HR/EN, zatim šalju popis boljih prijevoda / grešaka. Faza D (obavijesti iz baze + engleski pravni tekstovi uz Leinu potvrdu) i E (Prevedi) tek nakon toga, na poziv.

## PODSJETNIK – NAKON TESTIRANJA JEZIKA (korisnik izričito tražio 14.12.): REDOSLIJED
1. Popis boljih prijevoda / grešaka od testera -> ispraviti.
2. Engleski opis za Google Play (Store listing -> Add translation -> English): pripremiti kratki i dugi opis.
3. NAPOMENUTI FAZU D:
   a) Obavijesti i poruke iz baze na jeziku korisnika (SQL: jezik u profiles, aplikacija ga sprema pri promjeni; send_push / ratings_daily / poruke grešaka HR+EN). Radi Claude.
   b) Engleski Uvjeti korištenja i Politika privatnosti (aplikacija + nautistaff.com stranice). Prijevod priprema Claude, LEA MORA PROČITATI I ODOBRITI prije objave. U istom krugu Lea odobrava i kratke EN napomene (notices.ts, components.tsx – Verificiran).
4. Faza E (gumb "Prevedi", DeepL) – na poziv.

## v2.41 – JEZICI S RAZINOM ZNANJA (19.12.2026, objavljeno, testirano do 24.12.)
- SQL 16_nadogradnja_jezici.sql (dodano i u 00): worker_profiles.lang_levels jsonb [{c,l}], jobs.lang_req jsonb [{c,l,req}], provjera lang_list_valid(), live_feed vraća lang_req. REDOSLIJED: SQL PRIJE eas update (MyJobs select traži lang_req/lang_levels).
- Razine: 1 = A1–A2 (●○○), 2 = B1–B2 (●●○), 3 = C1–C2 (●●●), 4 = izvorni (ikona star). Korisnik odabrao varijantu D (točkice). SVE VEKTORSKI – bez emojija i tekstualnih znakova (korisnik izričito traži).
- NOVO src/languages.tsx: LANGS (31 jezik, hr/en naziv), QUICK_LANGS (hr,en,de,it,fr,cs,pl), LevelDots, LangCode, LangChips, LangLevelsEditor (posada), LangReqEditor (poslodavac, Obavezno/Poželjno), JobLangBox (oglas, usporedba s mojim jezicima), CandidateLangMatch (kandidat), useMyLangs, levelsToText.
- Posada: Profil → Osobni podaci → "Jezici koje govorim"; stari tekst prikazan kao "Ranije upisano" dok ne odabere; pri spremanju languages = levelsToText (hrvatski tekst za stare verzije i admina).
- Poslodavac: Objava → "Traženi jezici" (iznad licenci; placeholder licenci više ne spominje jezik); ponovna objava prenosi lang_req.
- Oglas (Ponude i Moje prijave): okvir JEZICI s kvačicom/uskličnikom; prijava NIJE blokirana.
- Kandidati (na čekanju): "Ispunjava obavezne jezike" / "Nedostaje: …"; oznake EN ●●○ umjesto teksta; kratki profil posade isto.

## VPN (napomena 19.12.2026)
- Službeni VPN blokira `eas update` (api.expo.dev GraphQL). SQL u pregledniku radi uvijek. Kad zatreba: EAS Workflows / GitHub Actions na git push, ili proxy/split tunneling dogovoriti s IT-om. NE savjetovati zaobilaženje sigurnosti tvrtke.

## TESTIRANJE 19.–24.12.2026 – PRIMJEDBE
- "Ocjene se ne vide na nekim profilima": NIJE greška – ocjene su naslijepo (vide se kad ocijene oboje ili nakon 14 dana). Korisnik potvrdio. Dogovoreno: napomena uz spremljenu, još neobjavljenu ocjenu.
- Push kad se otvori ocjenjivanje + svaki push otvara stavku na koju se odnosi.
- Admin ne vidi ocjene korisnika.

## v2.42 – OBAVIJESTI OTVARAJU STAVKU, OCJENE (24.12.2026, objavljeno)
- SQL 17_nadogradnja_obavijesti_ocjene.sql (dodano i u 00; testirano lokalno, 2x pokretanje OK):
  - applications.rating_notified_at; ratings_daily() sad svakih sat vremena (cron 'nautistaff-ocjene' '5 * * * *'): obavijest "Ocijenite suradnju" unutar sata od otvaranja, jednom po suradnji, samo strani koja još nije ocijenila; payload {type:'rating', application_id, job_id}. Suradnje otvorene prije >7 dana označene kao obaviještene (bez hrpe starih obavijesti).
  - Prije: jednom dnevno u 9:00 i samo za suradnje otvorene u zadnja 24 h -> lako se propusti (npr. posao upisan s prošlim datumom).
  - my_given_ratings(): moje dane, još neobjavljene ocjene (reveal_at = created_at + 14 dana).
  - admin_user_ratings(p_user): sve primljene i dane ocjene (i neobjavljene, sakrivene); samo admin.
- push.ts: addNotificationResponseReceivedListener + getLastNotificationResponseAsync (hladno pokretanje, samo dodir mlađi od 10 min), useNotificationTap(handler). Bez novog builda (expo-notifications već u buildu).
- Posada: job/reopened -> Ponude, oglas na vrhu i istaknut (plavi okvir; ako ga nema: "Taj oglas više nije aktivan"); accepted/rejected/closed -> Prijave (Aktualne/Prošle po potrebi), prijava na vrhu i istaknuta; rating -> Prijave + odmah otvara prozor za ocjenu; doc_* -> Dokumenti.
- Poslodavac: application/quit/rating -> Oglasi, prava skupina (Aktivni/Popunjeni/Arhiva), oglas na vrhu i istaknut (na PC-u otvorena bočna ploča), zatvorene prijave otvorene; rating -> odmah prozor za ocjenu.
- PendingRatings: ispod kartica "Ocijeni" napomena za svaku spremljenu neobjavljenu ocjenu ("Vaša ocjena je spremljena. Prikazat će se kad X ocijeni vas, a najkasnije dd.mm.gggg.").
- Admin → Korisnici → detalji: odjeljak OCJENE (Primljene / Dane), zvjezdice, komentar, oznake, status Objavljena / Čeka objavu (datum) / Sakrivena, gumb Sakrij / Vrati. Red "Prosjek (objavljene ocjene)". Admin → Prijave: zvjezdice sad vektorske (Stars) umjesto ★☆.
- Provjera tipova: tsc sa zamjenskim deklaracijama (/tmp/tc), TS2304 NE filtrirati (uhvatio je nowTs).

## v2.43 – ZVONCE, ZAGLAVLJE, OCJENE (24.12.2026, objavljeno, "odlično je")
- Dogovor (mockup odobren): zaglavlje mobitel = logo + puni naziv "NautiStaff Live" + ZVONCE + slika profila. Statistika i oznaka tvrtke s mobilne trake u izbornik profila (na računalu ostaju gore + zvonce). Zlatni okvir + kormilo (helm.png) oko slike = verificiran poslodavac / verificirana posada (varijanta 3).
- SQL 18_nadogradnja_zvonce.sql (dodano i u 00; testirano lokalno): tablica notifications (RLS: vidi samo svoje; realtime), send_push() SPREMA svaku obavijest pa šalje push, mark_notifications_read(p_ids|null), cleanup_notifications() cron 'nautistaff-ciscenje-obavijesti' 02:30 UTC (briše >60 dana), ratings_for() vraća i rater_id, company_id (DROP + CREATE jer se mijenja povratni tip).
- NOVO src/notifications.tsx: NotificationsBell (broj nepročitanih, realtime + povratak u aplikaciju), popis (mobitel cijeli ekran, web padajući prozor): "Vaše ocjene čekaju objavu (n)" sklopivo (my_given_ratings) + obavijesti (ikona po tipu, prigušene pročitane, "Označi sve pročitano"); dodir = openNotificationTarget(data) (push.ts) -> isti put kao dodir na push.
- Napomene o spremljenim ocjenama MAKNUTE s vrha Oglasa/Prijava (sad pod zvoncem). Kartice "Ocijeni" ostaju.
- Ocjene: oznake bez "Preporučujem" (posada→poslodavac: Isplata na vrijeme, Dogovoreno ispoštovano, Korektan odnos, Dobra organizacija, Uredan i ispravan brod, Dobar smještaj posade; poslodavac→posada: Točan, Pouzdan, Stručan, Timski igrač, Ljubazan s gostima, Uredan i samostalan). Stare oznake se i dalje prikazuju (TAG_EN ih zadržava).
- RatingsList: izgled isti, dodir na sliku/ime -> WorkerProfileModal (loadWorkerBrief u profileView) ili CompanyProfileModal.
- RateModal: donji razmak (safe area) – gumb "Kasnije" više nije pod trakom mobitela.
- CompanyBadge: novi "controlled" način (samo donji prozor, otvara se iz izbornika profila).
- App.tsx promijenjen (Header) – u paketu.

## GOOGLE PLAY – PRIJAVA ZA PRODUKCIJU (25.12.2026) – ODOBRENO 26.12.2026. u 16:39 (e-mail "granted Google Play production access")
- 25.12. u 15:02 poslana prijava (Apply for production). Uvjet bio ispunjen: 12 testera, 14 dana. Google odgovara e-mailom vlasniku računa (obično ≤ 7 dana). Testeri OSTAJU u testu do odgovora.
- Obrazac: svaki odgovor MAX 300 ZNAKOVA. Točni poslani odgovori: Claude Doc "Google Play – odgovori za produkciju (NautiStaff Live)" (https://claude.ai/artifact/6bgavPkh8sUpn44HGtKfcr).
- Istog dana u Play Consoleu (App content je na .../app-content/overview; Data safety .../app-content/data-privacy-security):
  - Content ratings ponovno ispunjen i poslan na pregled: All Other App Types; sadržaj korisnika = glavni sadržaj, može se prijaviti; blokiranje korisnika: No (PROMIJENITI u Yes nakon v2.44); online sadržaj Yes; lokacija se ne dijeli; nema kupnji.
  - Data safety: Photos (collected, not shared, optional, app functionality). Location: Approximate + Precise (Precise MAKNUTI tek kad je u Play novi build bez FINE dozvole).
  - Izjava "Location permissions" NIJE poslana – rok 28.1.2027.; rješava se novim buildom bez ACCESS_FINE_LOCATION (aplikacija koristi samo Balanced točnost, najmanji krug 30 km).
- 26.12.2026. ~21:35: APLIKACIJA JAVNO OBJAVLJENA NA GOOGLE PLAYU (pregled prošao za ~10 min). Poslano 21:27: build 6 (1.1.0), full rollout (prvo objavljivanje nema postupnog), 36 zemalja (27 EU + Albanija, BiH, Crna Gora, Srbija, UK, Norveška, Švicarska…). Bilješke en-GB (osnovni jezik trgovine je en-GB). Open testing promjene (23 zemlje, unsync) ostaju "saved for later" – NE slati. Prije: testni podaci obrisani, Cloudflare /android -> Play.
- (staro) Nakon odobrenja: Production -> Create new release -> build iz knjižnice (NOVI build v2.44, ne stari) -> postupno 20 % pa 100 %.
- Kad se uvedu plaćeni paketi za poslodavce: ažurirati Content ratings (kupnje) i provjeriti Googleova pravila naplate.

## v2.44 – BLOKIRANJE KORISNIKA + BEZ PRECIZNE LOKACIJE (25.12.2026, OBJAVLJENO: SQL 19, eas update, web, git; build 6 (1.1.0) u Alpha objavljen 25.12.; Data safety bez Precise + Content ratings blokiranje Yes objavljeni 26.12.)
- SQL 19_nadogradnja_blokiranje.sql (dodano i u 00; testirano lokalno): tablica user_blocks (RLS: vidi samo svoje blokade), is_blocked_between(a,b) (oba smjera), block_user / unblock_user / my_blocks(); trigger applications_block_check ("Prijava na ovaj oglas nije moguća."), notify_new_job bez blokiranih, live_feed (DROP+CREATE) bez oglasa tvrtki u blokadi. Admina nije moguće blokirati.
- NOVO src/blocks.tsx: BlockButton (dno WorkerProfileModal / CompanyProfileModal: "Blokiraj korisnika" / "Blokiraj tvrtku" / "Odblokiraj", potvrda, zatvara profil), BlockedList u Privatnost i račun ("Blokirani korisnici", Odblokiraj), useMyBlockedIds, blockListeners (osvježava Ponude i Oglase).
- MyJobs: prijave posade koju je poslodavac blokirao se ne prikazuju.
- Precizna lokacija: u app.json "android": { "blockedPermissions": ["android.permission.ACCESS_FINE_LOCATION"] } -> NOVI BUILD (verzija ostaje 1.1.0 -> isti runtimeVersion, OTA radi; versionCode se povećava). Kod se ne mijenja (Balanced točnost).
- Nakon builda: AAB u zatvoreni test (Alpha), provjeriti da "Koristi lokaciju" i krug 30 km rade; zatim Data safety -> makni Precise; Content ratings -> blokiranje Yes.
- Pravno (Lea ODOBRILA 25.12.): legal.ts TERMS_VERSION 2026-12-25 (svi ponovno prihvaćaju); Uvjeti t.5 + Politika (2 podaci, 3 svrha čl.6(1)(b), 4 tko vidi, 5 čuvanje) dopunjeni o blokiranju. public/uvjeti.html i public/privatnost.html regenerirani (nova skripta /tmp/lg/gen.js iz legal.ts; stara /tmp/legalgen nestala – izgled je možda malo drukčiji od brisanje-racuna/impressum). export_my_data još ne uključuje blokade.

## (UČINJENO u v2.45, ali Lea promijenila: umjesto "Staffed" svugdje "Position filled") EN izrazi umjesto "Filled"
- MyJobs kartica (Popunjeni): "Filled" -> "Staffed"; oznaka statusa (MyJobs PHASE filled, JobCard red 121): "Staffed"; stupac web tablice "FILLED" -> "STAFFED"
- MyJobs izbor kod završetka oglasa (red ~179 "Popunjeno"): "All spots staffed"; prazan popis: "No staffed jobs…"
- JobCard oznaka u Ponudama (red 82, 128 "Popunjeno"): "Position filled"; spotsText "Filled 1/1" -> "Staffed 1/1"
- ApplicationsScreen status closed "Job filled" -> "Position filled"
- Samo eas update.

## POSADA NA iPHONEU (web) – Plan A UČINJEN u v2.45
- Problem: posada na iPhoneu se može registrirati na webu, ali nakon prijave App.tsx (red ~170) za worker na webu prikazuje WorkerWebNotice ("Za posadu je mobilna aplikacija" + samo Android gumb) -> ne mogu ništa.
- Plan A (iduća verzija): maknuti WorkerWebNotice, pustiti WorkerApp na web; provjeriti u Safariju na mobitelu Ponude (lokacija preglednika), Prijave, Dokumenti (upload), Profil, zvonce; dodati napomenu "Za trenutne push obavijesti uskoro stiže iPhone aplikacija". Bez builda (eas update + web).
- Plan B (DOGOVOR 26.12.: kreće čim Google odobri produkciju): iOS aplikacija u App Storeu. Nema obveznog zatvorenog testa (TestFlight neobavezan); pregled cilj 50 % < 24 h, 90 % < 48 h; trebaju demo računi posada + poslodavac s podacima i lozinkom koja ne istječe, snimke zaslona iPhonea, privacy labels, dobna oznaka. Apple Developer 99 USD/god. Pojedinac (individual) NE treba D-U-N-S, prodavatelj = ime osobe (npr. Lea Gelić); organizacija (d.o.o.) treba D-U-N-S. EAS build u oblaku (Mac ne treba), APNs ključ preko EAS-a. Prijava putem Applea treba samo ako se uvede prijava putem Googlea.

## v2.45 – ADMIN OGLASI + BRISANJE, ČIŠĆENJE, STAFFED, POSADA NA WEBU (26.12.2026, poslano, čeka test)
- SQL 20_nadogradnja_admin_oglasi.sql (dodano u 00; testirano lokalno): admin_list_jobs(p_status, p_search) (svi statusi, broj prijava/ocjena/otvorenih prijava sadržaja), admin_delete_job(p_job, p_reason) – briše oglas (+ prijave i ocjene kaskadno), refresh_ratings pogođenima, admin_audit 'delete_job' (target = vlasnik, reason "Oglas: naslov · razlog"), push vlasniku "Oglas je uklonjen" (type job_removed).
- Odluka korisnika: admin brisanje = obrisati sve (oglas, prijave, ocjene).
- 21_ciscenje_testnih_podataka.sql: ZASEBNO, NIJE u 00, pokreće se ručno jednom (A pregled, B brisanje u transakciji): briše oglase, prijave, ocjene, obavijesti, prijave sadržaja uz oglase/ocjene, quit_count=0, refresh_ratings svima. Korisnik nije odabrao opseg -> pretpostavka: skripta samo pripremljena, on odlučuje hoće li je pokrenuti.
- NOVO screens/admin/AdminJobsScreen.tsx: admin kartica "Oglasi" (traži, filter Svi/Aktivni/Popunjeni/Zatvoreni, kartica oglasa, "Obriši oglas" -> prozor s razlogom).
- EN: Lea odlučila (26.12.): svugdje "Position filled" (kartica Popunjeni, oznaka statusa, broj mjesta "Position filled 1/1", izbor kod završetka, Ponude, status prijave); stupac web tablice "FILLED"; prazan popis "No filled positions…". NE koristiti "Staffed".
- App.tsx: posada na webu više ne dobiva WorkerWebNotice nego cijelu aplikaciju + WorkerWebBanner (nema push obavijesti, zvonce, Android link, iPhone uskoro; zatvara se, pamti u localStorage).
- config.ts APK_URL -> Google Play stranica (https://play.google.com/store/apps/details?id=hr.nautistaff.app). Cloudflare redirect nautistaff.com/android još vodi na stari APK -> preusmjeriti na Play link.
- Pravno (Lea ODOBRILA 26.12.): Politika t.2 Administratorski zapisnik + "kada obriše oglas"; TERMS_VERSION 2026-12-26 (svi jednom ponovno potvrđuju); public/uvjeti.html i privatnost.html regenerirani (/tmp/lg/gen.js).

## v2.45.1 – HOTFIX pomicanje na Macu (26.12.2026)
- RIJEŠENO BEZ ISPRAVKA: na Macu je traka za pomicanje samo bila skrivena (postavka macOS-a), pomicanje radi. Paket 2.45.1 nije potreban; izmjena ostaje u kodu (bezopasna) i ide sa sljedećom verzijom. Izvorna pretpostavka: RefreshControl na webu (react-native-web ga omata oko ScrollViewa, Safari tada ne zna visinu). components.tsx Screen i StatsScreen: na webu bez refreshControl (gumb Osvježi ostaje). Čeka potvrdu da je riješeno (preglednik?).

1. (UČINJENO v2.46) Svijetla tema + Postavke.
2. Faza D (a: obavijesti iz baze na jeziku korisnika – profiles.language već postoji, default 'hr'; b: EN Uvjeti i Politika – Lea odobrava, i EN napomene).
3. Faza E: gumb "Prevedi" (DeepL) – na poziv.
4. (OBAVLJENO 25.12.) Prijava za produkciju poslana – čeka se Google; prije objave novi build v2.44.
5. Kasnije: EAS Workflows; skaliranje kad se pohrana približi ~500 MB; brzi pregled profila na webu za poslodavca.

## v2.46 – SVIJETLA TEMA "WHITE EDITION" (A) + POSTAVKE (28.12.2026, objavljeno)
- Varijanta A (svijetla cijela, bijela traka gore i dolje), zadano "Prema mobitelu".
- theme.ts: palete DARK i LIGHT (novi ključevi bar, toast, avatarBg, logoBg, line, lineStrong, textSoft, skyText); C se mijenja na mjestu; pref 'system'|'dark'|'light' u AsyncStorage 'nautistaff.theme'; Appearance listener; onThemeMode/onThemePref/onThemeStyles.
- App.tsx: loadTheme pri startu; SafeAreaView key={mode} (sve se iscrta ponovno); StatusBar dark/light; zaglavlje C.bar.
- components.tsx: StyleSheet `s` se ponovno gradi pri promjeni teme; module-level boje -> getteri; ručne tamne boje -> tokeni.
- NOVO src/settings.tsx: Postavke (Jezik – admin samo ako je već EN; Tema: Prema mobitelu / Svijetla / Tamna) umjesto prekidača HR|EN u izborniku profila.
- ProfileMenu: verifikacija i slika se osvježe pri otvaranju izbornika i povratku u aplikaciju (riješena sitnica s "verificiran" nakon odverifikacije).

## v2.46.1 (28.12., objavljeno)
- "OIB (neobavezno)" bez "za test"; "Pozovi kolegu" -> "Pozovi prijatelja" (EN "Invite a friend").
- Tvrtka -> Uredi profil: gumb "Ukloni OIB" (uz potvrdu): oib = null; okidač protect_company_fields sam briše podatke Sudskog registra, oznaku i verifikaciju. Bez SQL-a.

## v2.47 – UREĐIVANJE OGLASA, OKVIR SLIKE, BEZ KARTICE DOJMOVA (28.12., objavljeno)
- SQL 22 (u 00): jobs.edited_at; okidač protect_jobs_edit (samo aktivan oglas; spots >= filled; ako je netko prihvaćen, datum i trajanje se ne mijenjaju; novi polazak ne u prošlosti, najviše 200 dana; rok skraćen do polaska); RPC notify_job_edited -> push "Oglas je izmijenjen" prijavljenima (pending + accepted, bez blokiranih), najviše jednom u 10 min.
- Moji oglasi: gumb "Uredi" (aktivni) -> PostJobScreen u načinu uređivanja (EditInfo); "SPREMI IZMJENE" + "Odustani"; posada: tip obavijesti job_edited -> Prijave.
- Ispravak: ponovna objava posla u bazi više ne prepisuje sat na 08:00.
- OKVIR SLIKE (src/photoFrame.tsx): povlačenje + klizač povećanja, logo se može smanjiti da stane cijeli (bijela pozadina); "Namjesti okvir" za postojeću sliku. Okvir je u IMENU datoteke: <uid>/<ms>_c<z>_<x>_<y>_<omjer>.<ext> (parseCrop/cropLayout/FramedImage u avatar.tsx) -> bez promjene baze i builda; samo okvir = storage.copy pod novim imenom (rezerva preuzmi + pošalji), stara se briše.
- Kartica "Dojmovi i greške" uklonjena iz kartice Tvrtka i profila posade (ostaje u izborniku).

## v2.47.1 (28.12., objavljeno)
- Okvir slike: Supabase Storage odbija "~" u imenu ("Invalid key") -> oznaka "_c".
- Uređivanje: mijenja se i rok za prijave (posao u bazi: datum; na moru: odbrojavanje s opcijom "Ostaje isti"). SQL 23 (u 00): RPC set_job_deadline(p_job, p_expires) (vlasnik, aktivan, u budućnosti, najkasnije polazak, najviše 200 dana).

## v2.47.2 (28.12., objavljeno)
- components.tsx LongText: dugi opis skraćen (posada 5 redaka, poslodavac 4) uz "Prikaži više / Prikaži manje" (JobCard, Moji oglasi mobitel i web).

## v2.47.3 – LOKACIJA POSADE (28.12., objavljeno, "brutalno dobro")
- location.ts getMyLocationDetailed(): razlog denied / services_off / unavailable; redoslijed: zadnja poznata (30 min) -> trenutna Balanced (15 s) -> Low (10 s) -> zadnja poznata bilo koje starosti (prije bez vremenskog ograničenja).
- WorkerApp: ako mobitel ne zna lokaciju, koristi se spremljena (worker_profiles.lat/lng) uz napomenu; Feed: poruka prema razlogu, kod "denied" dodir otvara postavke aplikacije.
- Potvrđeno: mobitel u tamnom načinu, aplikacija svijetla -> "Prema mobitelu" na Androidu tek uz novi build.

## PROMO VIDEI (28.12.)
- 4 videa po 20 s, 1080p, 30 fps, sa zvukom: NautiStaff_posada_9x16 / _16x9, NautiStaff_poslodavci_9x16 / _16x9 (9:16 Instagram/Facebook/TikTok; 16:9 YouTube -> link u Play Console).
- Slogani: posada "Posao na moru. Uživo."; poslodavci "Posada. Odmah."; "Prijave stižu brzo"; naglašeno: sva zanimanja, u blizini ili cijeli Jadran.
- Glazba i efekti izvorno sintetizirani (bez tuđih prava). Podaci u mobitelu izmišljeni.
- Logo u videu je približno nacrtan -> čeka pravi logo (PNG/SVG); EN verzije na zahtjev.

## POPIS ZA SLJEDEĆE (dogovor 28.12.2026)
Uz sljedeći build (versionCode 7):
1. "Prema mobitelu" na Androidu: app.json "userInterfaceStyle": "automatic" + npx expo install expo-system-ui.
2. Google Play preporuke: edge-to-edge (zastarjeli API-ji) i R8 optimizacija.
3. iOS build i App Store, kad Lea otvori Apple Developer račun (individual, bez D-U-N-S-a; demo računi za obje uloge).
4. (U v2.48) GUMB PREVEDI (faza E) – vidi v2.48.
Kasnije: faza D (obavijesti iz baze na jeziku korisnika, EN Uvjeti/Politika uz Leinu potvrdu); nove slike za Play Store; export_my_data ne uključuje blokade.

## v2.48 – GUMB "PREVEDI" (DeepL) (28.12.2026, Lea potvrdila tekst; OBJAVLJENO 28.12. – DeepL Free ključ u secrets DEEPL_API_KEY, SQL 24, funkcija prevedi, sve radi)
- Odluka: gumb "Prevedi" (ne automatski prijevod).
- SQL 24 (u 00): tablice translations (hash sha256(cilj+tekst), target, source_lang, text_out) i translate_log (user_id, chars) – RLS bez pristupa aplikaciji; cleanup_translations() cron 03:10 (prijevodi 180 dana, zapisnik 7 dana). Testirano lokalno.
- NOVO supabase/functions/prevedi/index.ts (Edge funkcija): samo prijavljeni; najviše 5 tekstova / 6000 znakova po zahtjevu; 30 000 novih znakova po korisniku dnevno; pamćenje prijevoda; DeepL Free/Pro prema ključu (":fx" = Free); target HR ili EN-GB; CORS za web. Secret: DEEPL_API_KEY.
- NOVO src/translate.tsx: useTranslate(texts) -> { out, button } i TranslatableText. Gumb se prikazuje samo kad tekst vjerojatno nije na jeziku aplikacije (gruba procjena: dijakritici i česte riječi). Nakon prijevoda: "Prikaži izvornik · strojni prijevod (DeepL)".
- Gdje: JobInfo (Ponude, Prijave): naslov, licence, opis; profil posade: "O meni".
- Pravno: Politika t.4 izvršitelji obrade + DeepL SE (Njemačka), TERMS_VERSION 2026-12-28 (svi jednom ponovno potvrđuju); public/privatnost.html i uvjeti.html regenerirani. Lea potvrdila 28.12.

## v2.49 – ADMIN OBAVIJEST KORISNIKU + "KONTAKTIRAJTE NAS" (28.12.2026, OBJAVLJENO zajedno s v2.48: SQL 25, eas update, web, git – sve radi)
- SQL 25 (u 00): admin_send_notice(p_user, p_title, p_body) – samo admin; naslov do 80, poruka do 500 znakova; send_push (push + zvonce), tip 'admin_notice'. Testirano lokalno. Bez zapisa u admin_audit (nije trebala promjena pravnog teksta).
- Admin -> Korisnici -> detalj korisnika: "Pošalji obavijest korisniku" -> NoticeModal (naslov, poruka).
- Zvonce: ikona za admin_notice; dodir samo označi pročitano (popis ostaje otvoren).
- Izbornik profila (posada i poslodavac): "Kontaktirajte nas" -> prozor s adresom i gumbom "Otvori e-mail" (mailto, predmet "NautiStaff Live – upit"). config.ts CONTACT_EMAIL = 'lea@nautistaff.com' (PRETPOSTAVKA – korisnik potvrđuje adresu).
- "Pošalji dojam / prijavi grešku" ostaje kako jest (korisnikova odluka).

## ODLUKA 28.12. (17:25): Android build 7 (edge-to-edge, R8, "Prema mobitelu") NAKON objave na App Storeu
- Pri pripremi iOS builda u app.config odmah postaviti userInterfaceStyle "automatic" + expo-system-ui (vrijedi za oba sustava), pa Android build 7 kad iOS prođe pregled.

## v2.50 – iOS PRIPREMA (29.12.2026) – Lea otvorila Apple Developer račun (individual), obitelj ima iPhone za TestFlight
- app.config.js: userInterfaceStyle 'automatic'; ios { bundleIdentifier hr.nautistaff.app, supportsTablet false, config.usesNonExemptEncryption false, infoPlist CFBundleDevelopmentRegion hr + CFBundleAllowMixedLocalizations }; locales hr/en (locales/hr.json, en.json: NSLocationWhenInUseUsageDescription, CFBundleDisplayName).
- iOS verzija 1.1.0 = ista runtimeVersion kao Android -> eas update stiže na oba sustava.
- Paket expo-system-ui (npx expo install) – treba Androidu za "Prema mobitelu" uz sljedeći Android build; JS ga ne uvozi, OTA na Android 1.1.0 nije pogođen.
- eas.json bez promjene (production: autoIncrement, appVersionSource remote).
- Tijek: eas build -p ios (Lea: Apple ID + 2FA; EAS radi certifikat, profil, APNs ključ) -> eas submit -p ios --latest (stvara zapis u App Store Connect, TestFlight) -> proba na iPhoneu -> podaci za trgovinu (slike 6.9", privatnost, dob, demo računi) -> pregled.
- Za kasnije (OTA nakon odobrenja): App.tsx "iPhone uskoro" i poruka pozivnice (invite.tsx) -> link na App Store.
- Provjeriti: ikona za iOS bez prozirnosti (1024x1024).
- 29.12. 20:04: v2.50 pushano (app.config.js, locales, expo-system-ui instaliran; npx expo config provjeren). Ikona provjerena: 1024x1024 RGB bez prozirnosti -> OK za iOS. Promo videi ažurirani s pravom ikonom kao logom.
- ČEKA: Appleova potvrda Leinog upisa u Developer Program (individual; Leina osobna; preporuka: Leina kartica). Zatim: eas build -p ios (Lea uz Zvonimira zbog Apple ID + 2FA).
- 29.12. 20:12: PRVI iOS BUILD (1.1.0, build 1) uspio; certifikat i profil na timu Lea Gelic (45Y4LVA5JB), vrijede do 29.12.2027.; APNs ključ napravljen.
- 29.12. 20:22: eas submit uspio. App Store Connect: "NautiStaff Live", ASC App ID 6853802044; TestFlight grupa "Team (Expo)" (Lea); ASC API ključ (APP_MANAGER) na EAS-u. eas.json: submit.production.ios.ascAppId = 6853802044.
- Na laptopu: Apple sesija u C:\Users\zsoldo2\.app-store\auth\lea@nautistaff.com i lozinka u Credential Manageru -> obrisati nakon objave.
- 29.12. 21:14–21:23: TestFlight na iPhoneu (Sara Gelić, saragelic6@gmail.com, dodana u App Store Connect kao korisnica i interna testerica). Aplikacija radi uredno: izgled i sigurni rubovi, flota, tvrtka, PUSH (APNs) i TAMNI NAČIN ("Prema mobitelu") potvrđeni.
- SUTRA (30.12.): podaci za App Store – tekstovi HR/EN (naziv, podnaslov, opis, ključne riječi, kategorija), upitnik o privatnosti, dobna oznaka, napomena za recenzente; slike zaslona (snimke s iPhonea + model) -> slike 6.9"/6.5" s natpisima; dva demo računa (posada, poslodavac) – lozinke samo u App Store Connect. Provjeriti primarni jezik aplikacije u App Store Connectu (EAS ga je postavio pri izradi).

## 30.12. – App Store podaci (u tijeku)
- Demo računi (stari s Google Playa): posada zvonimir.soldo+democrewapp@gmail.com, poslodavac zvonimir.soldo+demoemployerapp@gmail.com (lozinke samo u App Store Connect). Upisani u App Review Information + Notes (tekst na engleskom), kontakt Lea.
- Product page tekstovi EN (U.S., primarni) i HR (Croatian) – promotional, description, keywords; Support URL https://nautistaff.com/podrska.html (NOVO public/podrska.html – treba web objava), Marketing https://nautistaff.com, Copyright "2026 Lea Gelić". Version u ASC = 1.1.0, build 1.1.0 (1).
- Slike: AppStore_slike.zip (6 slika 1290x2796, HR i EN natpisi; snimke iz demo računa; e-mail zamućen). Za kasnije: snimke s EN sučeljem, Ponude s više aktivnih oglasa, Kandidati.
- Demo poslodavac: objaviti novi aktivni oglas, demo posada se prijavi (bez prihvaćanja).

## NAKON SLANJA NA PREGLED (dogovor 30.12.)
1. FAZA D: obavijesti iz baze (push + zvonce) na jeziku korisnika (profiles.language) – naslovi i tekstovi HR/EN; ukloniti emojije iz tekstova obavijesti (🎉, ⚡ …) – korisnik ne želi emojije. SQL + eas update, bez builda.
2. Politika privatnosti: uz "Google Play (distribucija aplikacije)" dodati Apple App Store – Leina potvrda.
3. Nakon odobrenja: App Store link u App.tsx ("iPhone uskoro"), invite.tsx, promo video završna kartica ("App Store i Google Play").
- 30.12. 17:48: Lea potvrdila dopunu Politike privatnosti: "Google Play i Apple App Store (distribucija aplikacije)". legal.ts + public/privatnost.html (verzija ostaje 2026-12-28 – sitna dopuna, bez ponovne potvrde korisnika). Web objava odmah; legal.ts u aplikaciji ide s idućim eas update (nakon odobrenja).
- 30.12.: iOS 1.1.0 (build 1) poslan / šalje se na Apple pregled. Izmjene (faza D) se objavljuju TEK nakon odobrenja.
- 30.12. 17:54: iOS 1.1.0 (1) POSLAN NA PREGLED (Waiting for Review), Submission ID d65d3343-3244-4dfd-ba26-c0c4fa3f666c, automatsko objavljivanje nakon odobrenja. Web (politika s App Storeom, podrska.html) objavljen i pushan.

## v2.51 – FAZA D: OBAVIJESTI NA JEZIKU KORISNIKA, BEZ EMOJIJA (30.12. pripremljeno; objava 1.1.2027. zajedno s v2.52)
- SQL 26 (u 00): strip_emoji(); send_push(6 arg: + naslov_en, tekst_en) – po jeziku iz profiles.language (hr/en) šalje push i sprema zvonce; stari send_push(4 arg) je omotač (bez EN). set_my_language(p_lang). Funkcije s EN tekstom: notify_new_job, notify_application (kandidat, prihvaćen, odbijen, popunjeno), quit_job (odustao, ponovno otvoreno), send_document_reminders (3), submit_rating, ratings_daily (2), admin_delete_job, notify_job_edited. admin_send_notice ostaje kako admin napiše. Postojeće obavijesti: uklonjeni emojiji iz naslova. Testirano lokalno.
- App.tsx: nakon prijave i pri promjeni jezika poziva set_my_language (ne za admina).
- src/legal.ts: "Google Play i Apple App Store" (web već objavljen).

## 1.1.2027. – iOS APLIKACIJA ODOBRENA I OBJAVLJENA (iOS 1.1.0 Ready for Distribution)
- App Store link: https://apps.apple.com/app/id6853802044
## v2.52 (uz v2.51, zajedno) – App Store linkovi
- config.ts IOS_URL; App.tsx WorkerWebBanner: "iPhone · Android" (umjesto "iPhone uskoro"); invite.tsx poruka pozivnice: iPhone (kratki link nautistaff.com/ios – Cloudflare redirect napravljen 1.1.) + Android + Web.
- Promo videi: završna kartica posada "Preuzmi: App Store i Google Play" / "nautistaff.com"; poslodavci "iPhone, Android i web".
- Apple obavijest "Review New Questions on Age Ratings" (dijeljenje lokacije, dating): već odgovoreno (Shared Location: No); dating ne postoji.
- 1.1.2027. 22:55: v2.52 objavljen (s dugim App Store linkom u pozivnici). Kratki link nautistaff.com/ios u invite.tsx (INVITE_IOS_URL) je već u radnoj kopiji – ide sa SLJEDEĆOM izmjenom, zajedno s dotjerivanjem admin profila (korisnik će poslati popis).

## POPIS SITNICA ZA SLJEDEĆU IZMJENU (skuplja se tijekom korištenja)
1. (UČINJENO v2.53) Admin -> Korisnici -> detalj korisnika na MOBITELU (Modal u UsersScreen.tsx): sadržaj ide pod traku sa satom/baterijom (ime i X preko statusne trake) i pod Androidove gumbe na dnu (zadnji gumb "Obriši korisnika trajno" djelomično skriven) -> dodati useSafeAreaInsets (gore i dolje). Usput: razmak između "Korisnik još nije ocijenjen." i "Prijave protiv korisnika".
2. (UČINJENO v2.53) Kratki link nautistaff.com/ios.

## ODLUKA 1.1.2027.: sezona 2027 BESPLATNO za sve (posada i poslodavci) – procjena, ovisno o razvoju
- Oglašavanje: FB i IG profili otvoreni; partneri nakon blagdana. Poruka: "besplatno tijekom sezone 2027".
- Sitnica za razmisliti: kod poslodavca piše "Paket: besplatni test" -> možda "Besplatno – sezona 2027".

## v2.53 – ZVONCE NA OBA JEZIKA, PRIJEVOD ADMIN PORUKA, ADMIN DETALJ (2.1.2027., pripremljeno)
- SQL 27 (u 00): notifications.title_en/body_en; send_push(6) sprema oba jezika u zvonce (push i dalje na jeziku korisnika); admin_send_notice(p_user,p_title,p_body,p_title_en,p_body_en) i admin_delete_job(p_job,p_reason,p_reason_en) – stare verzije dropane. Testirano lokalno.
- Aplikacija: zvonce prikazuje title_en/body_en kad je jezik EN (pad na HR; stari upit ako SQL 27 nije pokrenut). translate.tsx translateToEn() (Edge funkcija prevedi, target EN).
- Admin obavijest (NoticeModal): prvi klik "Dalje" -> DeepL prijevod, admin vidi/ispravlja EN (Prevedi ponovno; upozorenje ako je HR promijenjen), drugi klik "Pošalji". Brisanje oglasa: isto za razlog (ako je upisan).
- Admin -> Korisnici -> detalj na mobitelu: paddingTop/Bottom = safe area insets; razmak ispod bloka OCJENE.
- Pozivnica: kratki link nautistaff.com/ios.
- Obavijesti poslane prije v2.53 nemaju EN tekst -> ostaju na jeziku slanja.

## v2.53.1 – CLOUDFLARE WEB ANALYTICS + O APLIKACIJI NA WEBU (2.1.2027., Lea potvrdila tekstove)
- legal.ts: odjeljak 7 (kolačići) + popis izvršitelja (Cloudflare) – dodan Cloudflare Web Analytics (bez kolačića, zbirni podaci, samo web). TERMS_VERSION ostaje 2026-12-28 (pojašnjenje, ne nova obveza korisnika).
- public/privatnost.html regeneriran.
- Web Analytics se uključuje u Cloudflareu tek NAKON objave teksta (Workers & Pages -> projekt -> Metrics -> Web Analytics -> Enable).
- AuthScreen: na WEBU ispod Prijava/Registracija blok AboutBlock (naslov, uvod, kartice Za posadu / Za poslodavce / Kako radi, oznaka "Sezona 2027. besplatna za sve", gumbi App Store / Google Play, linkovi Podrška/Privatnost/Uvjeti), HR/EN. Mobilna aplikacija bez promjene. Oznaku sezone maknuti kad se odluči o naplati.
- public/index.html (Expo predložak, napravio korisnik s npx expo customize) + meta description i noscript opis za tražilice.
