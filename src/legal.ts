// =====================================================================
// PRAVNI TEKSTOVI (verzija 2026-12-07, potvrdili Lea i Zvonimir; 2026-12-25 dodano blokiranje, 2026-12-26 brisanje oglasa u zapisniku; odobrila Lea) - preporuka: pregled odvjetnika.
// Kad promijenite tekst Uvjeta ili Politike, povećajte TERMS_VERSION:
// svi korisnici će pri sljedećem otvaranju aplikacije morati ponovno prihvatiti.
// =====================================================================

export const TERMS_VERSION = '2026-12-28';

// Pružatelj usluge / voditelj obrade
export const OPERATOR_NAME = 'Lea Gelić, OIB 38351174926';
export const OPERATOR_ADDRESS = 'Opata Gebizona 10, Klis';
export const PRIVACY_EMAIL = 'lea@nautistaff.com';
// Nositelji prava (autorsko pravo na aplikaciju, web, dizajn i bazu podataka)
export const RIGHTS_HOLDERS = 'Lea Gelić i Zvonimir Soldo';
export const COPYRIGHT = '© 2026 NautiStaff Live. Sva prava pridržana.';

export type LegalSection = { title: string; body: string[] };

export const TERMS: LegalSection[] = [
  {
    title: '1. Što je NautiStaff Live i podaci o pružatelju usluge',
    body: [
      `NautiStaff Live (u daljnjem tekstu: Platforma) je tehnološka platforma i oglasnik kojom upravlja ${OPERATOR_NAME}, ${OPERATOR_ADDRESS} (u daljnjem tekstu: Pružatelj usluge; kontakt: ${PRIVACY_EMAIL}). Platforma omogućuje poslodavcima u nautičkom turizmu (čarter agencijama, vlasnicima i zapovjednicima plovila, servisima i bazama) objavu oglasa za poslove na moru i u bazi, a pomorcima i drugom osoblju prijavu na te oglase.`,
      'Platforma NIJE agencija za zapošljavanje, posrednik pri zapošljavanju ni agencija za ukrcaj pomoraca. Platforma ne zapošljava, ne ukrcava i ne upućuje osobe na rad te nije strana u bilo kakvom ugovoru između poslodavca i radnika.',
    ],
  },
  {
    title: '2. Korisnički račun',
    body: [
      'Platformu smiju koristiti samo punoljetne osobe (18 godina i više) i pravne osobe koje zastupa ovlaštena osoba.',
      'Korisnik je dužan unositi istinite i točne podatke te čuvati tajnost lozinke. Korisnik odgovara za sve radnje učinjene putem svog računa.',
    ],
  },
  {
    title: '3. Oglasi, prijave i prihvaćanje',
    body: [
      'Poslodavac je odgovoran za točnost i zakonitost svojih oglasa (opis posla, plovilo, termin ili vrsta ugovora, naknada i uvjeti za posadu).',
      'Prihvaćanje prijave u aplikaciji znači samo da su poslodavac i radnik iskazali interes za suradnju i razmijenili kontakt podatke. Prihvaćanje NE predstavlja sklapanje ugovora o radu, ugovora o djelu ni bilo kojeg drugog ugovora. Ugovor o angažmanu poslodavac i radnik sklapaju izravno, izvan Platforme.',
    ],
  },
  {
    title: '4. Zakonski okvir rada u Republici Hrvatskoj',
    body: [
      'Poslodavac i radnik dužni su angažman urediti u skladu s propisima Republike Hrvatske, na primjer ugovorom o radu (uključujući sezonski rad te ugovor na određeno ili neodređeno vrijeme), ugovorom o djelu, putem obrta ili paušalnog obrta, odnosno ugovorom o ukrcaju i pomorskom knjižicom kada je to propisano.',
      'Prijava na obvezna osiguranja, obračun i plaćanje poreza i doprinosa te isplata dogovorene naknade isključiva su obveza ugovornih strana. Iznos plaće naveden u oglasu informativan je i ne obvezuje Platformu. Platforma ne sudjeluje u isplatama i ne ulazi u porezno-pravni odnos između poslodavca i radnika.',
    ],
  },
  {
    title: '5. Verifikacija, fotografije i ocjene',
    body: [
      'Oznaka „Verificiran" (zlatno kormilo) kod posade znači da je administrator Platforme vizualno pregledao kopiju (fotografiju ili PDF) dokumenta koju je korisnik priložio.',
      'Oznaka „Verificiran poslodavac" znači da je tvrtka pronađena kao aktivna u javnom Sudskom registru prema upisanom OIB-u te da ju je administrator Platforme pregledao.',
      'Oznake NE jamče autentičnost, valjanost ni potpunost dokumenata, niti stručnost, solventnost ili pouzdanost korisnika. Poslodavac je prije početka rada odnosno isplovljavanja dužan osobno provjeriti izvornike svih potrebnih isprava (ovlaštenja za upravljanje brodicom ili jahtom, STCW svjedodžbe, pomorske knjižice, police osiguranja i sl.), a radnik je dužan sam provjeriti poslodavca prije sklapanja ugovora.',
      'Fotografija profila i logo tvrtke nisu obvezni. Korisnik smije objaviti samo vlastitu fotografiju, odnosno logo ili fotografiju tvrtke koju zastupa, bez drugih osoba i bez neprimjerenog sadržaja. Fotografija i logo vidljivi su drugim prijavljenim korisnicima aplikacije.',
      'Nakon prihvaćene prijave i završetka posla (kod angažmana duljih od 30 dana – nakon 30 dana od početka) poslodavac i radnik mogu, u roku od 60 dana, jedan drugome dati ocjenu od 1 do 5 zvjezdica, odabrati oznake i napisati kratak komentar (do 300 znakova). Ocjena se prikazuje kada ocijene obje strane ili nakon 14 dana te se nakon slanja ne može mijenjati. Prosječna ocjena prikazuje se tek od tri ocjene.',
      'Ocjena mora biti istinita i odnositi se isključivo na stvarnu suradnju. U komentarima su zabranjeni uvrede, neistiniti navodi, tuđi osobni podaci i poslovne tajne. Ocjene izražavaju osobno mišljenje korisnika koji ih daje; Platforma ih ne provjerava i za njihov sadržaj ne odgovara. Svaka se ocjena može prijaviti, a Platforma može sakriti ocjenu ili ukloniti fotografiju koja krši ove Uvjete.',
      'Korisnik može blokirati drugog korisnika ili tvrtku. Blokada vrijedi u oba smjera: posada ne vidi oglase blokirane tvrtke i ne može se na njih prijaviti, a poslodavac ne vidi prijave blokirane posade. Blokadu korisnik može ukloniti u bilo kojem trenutku u izborniku Privatnost i račun.',
    ],
  },
  {
    title: '6. Zaštita osobnih podataka (GDPR)',
    body: [
      'Obrada osobnih podataka provodi se u skladu s Općom uredbom o zaštiti podataka (GDPR) i važećim zakonodavstvom Republike Hrvatske. Detaljne informacije nalaze se u Politici privatnosti.',
      'Platforma djeluje kao voditelj obrade za podatke korisničkog računa. Kada radnik podijeli životopis s poslodavcem prijavom na oglas, odnosno kada se nakon prihvaćanja prijave razmijene kontakt podaci, poslodavac te podatke obrađuje kao samostalni voditelj obrade, isključivo u svrhu provjere kvalifikacija i ugovaranja angažmana.',
    ],
  },
  {
    title: '7. Ograničenje odgovornosti',
    body: [
      'U najvećoj mjeri dopuštenoj zakonom, Platforma ne odgovara za:',
      '• štetu na plovilu, opremi ili imovini, kao ni za štetu nanesenu osobama, koju prouzroči korisnik;',
      '• neisplatu, kašnjenje ili spor oko dogovorene naknade;',
      '• nedolazak, otkazivanje ili kašnjenje radnika ili poslodavca, uključujući otkazivanje neposredno prije početka angažmana;',
      '• prekide u radu Platforme, gubitak podataka ili nedostavljene obavijesti.',
      'Ovo ograničenje ne odnosi se na štetu prouzročenu namjerno ili krajnjom nepažnjom Pružatelja usluge.',
    ],
  },
  {
    title: '8. Zabranjeno ponašanje i prijava sadržaja (DSA)',
    body: [
      'Zabranjeno je objavljivati lažne ili obmanjujuće oglase, diskriminirajuće ili uvredljive sadržaje, oglase za neprijavljeni rad, tuđe osobne podatke bez privole te koristiti Platformu za prijevaru ili uznemiravanje.',
      'Svaki korisnik može prijaviti sumnjiv oglas ili korisnika putem opcije „Prijavi" (oznaka zastavice) u aplikaciji. Platforma će zaprimljenu prijavu pregledati u razumnom roku, u pravilu unutar 48 sati, te po potrebi ukloniti sadržaj, privremeno blokirati ili trajno obrisati račun te obavijestiti uključene strane o poduzetim mjerama.',
    ],
  },
  {
    title: '9. Intelektualno vlasništvo i autorska prava',
    body: [
      `9.1. Aplikacija i web stranica www.nautistaff.com, uključujući izvorni i izvršni kod, grafičko sučelje, dizajn, ikone, logotip, tekstove te strukturu i sadržaj baze podataka, zaštićeni su Zakonom o autorskom pravu i srodnim pravima. Nositelji prava su ${RIGHTS_HOLDERS}. Sva prava pridržana.`,
      '9.2. Naziv „NautiStaff" / „NautiStaff Live" i pripadajući znak (sidro sa signalom) koriste se kao oznaka usluge. Zabranjena je uporaba istog ili sličnog naziva ili znaka na način koji bi mogao izazvati zabunu o podrijetlu usluge.',
      '9.3. Bez prethodne pisane suglasnosti nositelja prava zabranjeno je:',
      '• kopirati, mijenjati, distribuirati ili javno objavljivati bilo koji dio Platforme;',
      '• automatski prikupljati podatke s Platforme (npr. botovima, „scrapingom") te prenositi oglase, profile ili druge podatke u druge baze ili servise;',
      '• dekompilirati ili obrnutim inženjeringom analizirati aplikaciju, osim u mjeri u kojoj to izričito dopušta zakon;',
      '• uklanjati ili mijenjati oznake autorskog prava i druge oznake prava.',
      '9.4. Sadržaj koji korisnik objavi (npr. opis oglasa, podaci o plovilu, životopis) ostaje vlasništvo korisnika. Korisnik objavom daje Platformi neisključivu, besplatnu licenciju za prikazivanje tog sadržaja unutar aplikacije i na web stranici, isključivo radi pružanja usluge i za vrijeme dok je sadržaj objavljen. Licencija prestaje brisanjem sadržaja ili računa, osim u mjeri u kojoj je čuvanje propisano zakonom.',
      '9.5. Korisnik jamči da ima pravo objaviti sadržaj koji unosi te da time ne krši prava trećih osoba.',
    ],
  },
  {
    title: '10. Naknade',
    body: [
      'Tijekom testne faze korištenje Platforme je besplatno. O uvođenju plaćenih usluga (npr. Live Alert, VIP paket) korisnici će biti obaviješteni unaprijed, uz jasno istaknute cijene. Platforma radnicima ne naplaćuje nikakvu naknadu ni proviziju za prijavu na oglas ili pronalaženje posla.',
    ],
  },
  {
    title: '11. Prestanak korištenja',
    body: [
      'Korisnik u svakom trenutku može obrisati svoj račun u aplikaciji (Profil ili Tvrtka → Privatnost i račun → Obriši račun).',
      'Platforma može privremeno blokirati ili trajno obrisati račun korisnika koji krši ove Uvjete, o čemu korisnika obavještava, osim ako bi obavijest ugrozila istragu zlouporabe. Računi neaktivni dulje od 24 mjeseca brišu se prema Politici privatnosti, uz prethodnu obavijest e-mailom.',
    ],
  },
  {
    title: '12. Prigovori',
    body: [
      `Pisani prigovor na uslugu možete poslati e-mailom na ${PRIVACY_EMAIL} ili poštom na adresu ${OPERATOR_ADDRESS}. Na prigovor ćemo odgovoriti pisanim putem u roku od 15 dana od primitka.`,
    ],
  },
  {
    title: '13. Izmjene, mjerodavno pravo i nadležni sud',
    body: [
      'Platforma može izmijeniti ove Uvjete. O bitnim izmjenama korisnici će biti obaviješteni u aplikaciji te ih moraju ponovno prihvatiti.',
      'Na ove Uvjete primjenjuje se pravo Republike Hrvatske. U slučaju spora koji se ne može riješiti mirnim putem, nadležan je stvarno nadležni sud u Splitu, osim ako je za potrošače zakonom propisano drukčije.',
      `Kontakt: ${PRIVACY_EMAIL}. ${COPYRIGHT}`,
    ],
  },
];

export const PRIVACY: LegalSection[] = [
  {
    title: '1. Voditelj obrade',
    body: [`${OPERATOR_NAME}, ${OPERATOR_ADDRESS}. Kontakt za sva pitanja o zaštiti i obradi osobnih podataka: ${PRIVACY_EMAIL}.`],
  },
  {
    title: '2. Koje podatke obrađujemo',
    body: [
      '• Podaci računa: ime i prezime, e-mail adresa, lozinka (pohranjena isključivo u kriptiranom obliku).',
      '• Profil posade: zanimanje, godine iskustva, jezici, preferirane vrste plovila, opis profila, kalendar dostupnosti, broj odustajanja od prihvaćenog posla.',
      '• Kontakt podaci: broj mobitela.',
      '• Fotografija profila odnosno logo tvrtke (neobavezno, ako je sami učitate).',
      '• Ocjene: ocjene, oznake i komentari koje nakon suradnje dajete i primate te pripadajući prosjek i broj ocjena.',
      '• Popis korisnika koje ste blokirali (samo ako nekoga blokirate).',
      '• Životopis (CV) i dokumenti: ovlaštenja, STCW svjedodžbe, pomorska knjižica te njihovi registracijski brojevi i datumi valjanosti.',
      '• Zdravstveni podaci: Platforma ne prikuplja i ne pohranjuje zdravstvene dokumente ni medicinsku dokumentaciju (poput liječničkih pregleda ili sanitarne knjižice) niti podatke o njima.',
      '• Lokacija: približna zadnja poznata lokacija uređaja (isključivo uz vašu izričitu privolu).',
      '• Podaci o korištenju: objave oglasa, prijave na poslove, kalendar dostupnosti, prijave neprimjerenog sadržaja, vrijeme zadnjeg korištenja i verzija aplikacije (za zbirnu statistiku).',
      '• Dojmovi i prijave grešaka: poruka koju pošaljete, uz verziju aplikacije i vrstu uređaja.',
      '• Tehnički podaci: oznaka uređaja (device token) za isporuku push obavijesti.',
      '• Podaci o poslodavcima: naziv tvrtke/obrta, OIB, javno dostupni podaci iz Sudskog registra, matična baza, flota plovila (kategorija, model, ime, osnovni podaci i uvjeti za posadu), kontakt brojevi tvrtke (do 5) i e-mail.',
      '• Administratorski zapisnik: kada administrator blokira, odblokira ili obriše račun, kada obriše oglas, kada se neaktivan račun automatski obriše te kada se verificira tvrtka, bilježe se datum, radnja, e-mail korisnika i razlog.',
    ],
  },
  {
    title: '3. Svrhe i pravne osnove obrade',
    body: [
      '• Pružanje usluge Platforme: izrada računa, objava oglasa, prijava na poslove, slanje obavijesti i razmjena kontakata nakon prihvaćanja prijave – izvršenje ugovora (čl. 6. st. 1. t. (b) GDPR-a).',
      '• Prikaz ponuda u blizini (lokacija): pronalaženje oglasa u blizini trenutne lokacije – privola (čl. 6. st. 1. t. (a) GDPR-a). Privolu možete povući u bilo kojem trenutku unutar profila ili u postavkama mobitela.',
      '• Podsjetnici o isteku dokumenata (60 i 30 dana prije isteka te na dan isteka) – izvršenje ugovora (čl. 6. st. 1. t. (b) GDPR-a).',
      '• Sigurnost i sprječavanje zlouporabe: obrada prijava sadržaja, provjera tvrtki u Sudskom registru, blokiranje i brisanje računa te administratorski zapisnik – legitimni interes (čl. 6. st. 1. t. (f) GDPR-a).',
      '• Fotografija profila: lakše prepoznavanje i povjerenje između posade i poslodavaca – privola (čl. 6. st. 1. t. (a) GDPR-a); fotografiju možete ukloniti u bilo kojem trenutku. Međusobne ocjene nakon suradnje: pouzdane informacije o suradnji za druge korisnike – legitimni interes (čl. 6. st. 1. t. (f) GDPR-a).',
      '• Blokiranje korisnika: zaštita od neželjenih kontakata i suradnje – izvršenje ugovora o korištenju Platforme (čl. 6. st. 1. t. (b) GDPR-a).',
      '• Poboljšanje aplikacije na temelju dojmova i prijava grešaka – legitimni interes (čl. 6. st. 1. t. (f) GDPR-a).',
      '• Ispunjavanje zakonskih obveza: čuvanje računovodstvenih i pravnih evidencija – zakonska obveza (čl. 6. st. 1. t. (c) GDPR-a).',
    ],
  },
  {
    title: '4. Tko vidi vaše podatke i primatelji podataka',
    body: [
      '• Poslodavci: poslodavac na čiji se oglas prijavite vidi vaš profil, oznaku verifikacije i priloženi CV.',
      '• Posada: vidi naziv tvrtke, oznaku verifikacije, podatke o plovilu i uvjete iz oglasa.',
      '• Razmjena kontakata: broj mobitela i e-mail adresa vidljivi su drugoj strani isključivo NAKON što poslodavac prihvati prijavu.',
      '• Fotografija i ocjene: fotografija profila i logo tvrtke vidljivi su prijavljenim korisnicima aplikacije. Prosjek ocjena te otkrivene ocjene s oznakama i komentarom vidljivi su prijavljenim korisnicima (npr. poslodavcu kojem se prijavite, odnosno posadi uz oglase), zajedno s imenom osobe ili nazivom tvrtke koja je ocjenu dala. Ocijenjena strana ocjenu vidi tek kad ocijene obje strane ili nakon 14 dana.',
      '• Dokumenti: preslike dokumenata vidi samo administrator Platforme radi provjere i dodjele oznake verifikacije.',
      '• Blokade: popis blokiranih vidite samo vi i administrator Platforme. Blokirani korisnik ne dobiva obavijest o blokadi.',
      '• Pouzdani izvršitelji obrade: Supabase (pohrana baze podataka i dokumenata na poslužiteljima u EU, Frankfurt), Expo (isporuka i nadogradnje aplikacije), Google Firebase Cloud Messaging (dostava push obavijesti), Brevo (slanje automatskih e-mailova, npr. potvrde računa, obnove lozinke i obavijesti o neaktivnom računu), Cloudflare (sigurnost i smještaj web stranice nautistaff.com te anonimna statistika posjeta webu – Cloudflare Web Analytics), Zoho Mail (poslovna e-pošta), Sentry (tehnička izvješća o rušenju i greškama aplikacije – vrsta uređaja, verzija i opis greške, bez imena i e-maila; poslužitelji u EU), Google Play i Apple App Store (distribucija aplikacije), DeepL SE, Njemačka (strojni prijevod teksta oglasa ili opisa profila – samo kada korisnik dodirne „Prevedi“; šalje se samo taj tekst, bez imena i kontakt podataka; prijevod se pamti do 180 dana).',
      '• Ako se podaci prenose izvan EU/EGP-a, prijenos se vrši uz primjenu standardnih ugovornih klauzula (SCC) Europske komisije ili drugog zakonitog mehanizma.',
      '• Vaše osobne podatke ne prodajemo i ne koristimo za oglašavanje trećih strana.',
    ],
  },
  {
    title: '5. Razdoblje čuvanja podataka',
    body: [
      '• Aktivni račun: podaci se čuvaju dok imate otvoren korisnički račun. Brisanjem računa (vi ili administrator) trajno se brišu vaš profil, kontakt podaci, CV, pohranjeni dokumenti, povijest prijava i kalendar.',
      '• Fotografija se trajno briše kada je uklonite ili obrišete račun. Ocjene (dane i primljene) brišu se brisanjem računa bilo koje strane u suradnji; sakrivene ocjene ostaju pohranjene radi rješavanja prigovora dok postoje oba računa.',
      '• Blokada se briše kad je uklonite ili kad se obriše račun bilo koje od dviju strana.',
      '• Prijave sadržaja i dojmovi čuvaju se i nakon brisanja računa, ali bez veze na račun podnositelja.',
      '• Administratorski zapisnik čuva se 3 godine, a zatim se automatski briše.',
      '• Sigurnosne kopije sustava mogu zadržati podatke u kriptiranom obliku do 7 dana nakon brisanja, nakon čega se automatski prebrisuju.',
      '• Neaktivni računi: korisnički računi koji nisu aktivni dulje od 24 mjeseca bit će obrisani, uz prethodnu obavijest poslanu na e-mail 30 dana prije brisanja. Dovoljno je da se u tom roku prijavite i račun ostaje.',
    ],
  },
  {
    title: '6. Vaša prava prema GDPR-u',
    body: [
      '• Pristup i prenosivost: krug s inicijalima gore desno → Privatnost i račun → Preuzmi moje podatke.',
      '• Ispravak: podatke možete izmijeniti izravno u svom profilu.',
      '• Brisanje: krug gore desno → Privatnost i račun → Obriši račun (ili zahtjev na ' + PRIVACY_EMAIL + ').',
      '• Povlačenje privole, ograničenje obrade i prigovor: putem e-maila ' + PRIVACY_EMAIL + '.',
      '• Pritužba nadzornom tijelu: Agencija za zaštitu osobnih podataka (AZOP), www.azop.hr.',
    ],
  },
  {
    title: '7. Kolačići i lokalna pohrana (nautistaff.com)',
    body: [
      'Web stranica www.nautistaff.com koristi isključivo tehnički nužne kolačiće i lokalnu pohranu preglednika (Local Storage) radi sigurne prijave korisnika i pravilnog rada sučelja. Ne koristimo analitičke kolačiće, kolačiće za praćenje trećih strana ni profiliranje.',
      'Za praćenje posjećenosti web stranice koristimo Cloudflare Web Analytics, koji ne postavlja kolačiće, ne koristi lokalnu pohranu i ne prati korisnike između stranica ni uređaja. Bilježe se samo zbirni podaci (npr. broj posjeta, posjećene stranice, vrsta preglednika i uređaja, država i stranica s koje je posjetitelj došao), bez imena, e-maila i bez prepoznavanja pojedinog posjetitelja. Mobilna aplikacija ne koristi ovu statistiku.',
    ],
  },
  {
    title: '8. Sigurnost podataka',
    body: [
      'Svi podaci u prijenosu šifrirani su HTTPS/TLS protokolom. Dokumenti i životopisi pohranjeni su u privatnim spremnicima s ograničenim pravima pristupa na razini baze podataka (Row Level Security). Fotografije profila i logotipi pohranjeni su u zasebnom spremniku i prikazuju se unutar aplikacije.',
    ],
  },
  {
    title: '9. Izmjene Politike privatnosti',
    body: ['O svim bitnim izmjenama ove Politike privatnosti korisnici će biti pravovremeno obaviješteni putem obavijesti u aplikaciji.'],
  },
];

export const EMPLOYER_NOTICE =
  'NautiStaff Live je oglasnik i nije strana u ugovoru. Angažman posade ugovarate izravno i u skladu s propisima RH (ugovor o radu ili sezonski rad, ugovor o djelu, obrt, ugovor o ukrcaju). Prijava na osiguranje, porezi i isplata vaša su obveza.';

export const VERIFIED_NOTICE =
  'Oznaka Verificiran (kormilo) znači da je administrator pregledao priloženu kopiju dokumenta. Prije isplovljavanja obavezno provjerite izvornike (ovlaštenja, STCW, pomorska knjižica, osiguranje).';

export const WORKER_NOTICE =
  'Prije početka rada s poslodavcem dogovorite legalan oblik angažmana (ugovor o radu ili sezonski rad, ugovor o djelu, obrt…). NautiStaff Live nije strana u tom odnosu i ne sudjeluje u isplati.';

export const HEALTH_CONSENT_TEXT =
  'Sanitarna iskaznica sadrži podatke o zdravlju, koji su posebna kategorija osobnih podataka. Izričito pristajem da NautiStaff Live obrađuje ovaj dokument isključivo radi provjere i prikaza oznake verifikacije poslodavcima. Privolu mogu povući u svakom trenutku brisanjem dokumenta.';

