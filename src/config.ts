// Podaci za spajanje na vaš Supabase projekt.
// Ovo su JAVNI podaci (smiju biti u aplikaciji). Tajni ključ NIKAD ne ide ovdje.
export const SUPABASE_URL = 'https://suefcxhphcryztwwxiyq.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_Fhsn-ipaWl4qbj8ojaF-xA_0nWq5kvO';

// Link za preuzimanje Android aplikacije (prikazuje se posadi koja otvori web stranicu).
// Kad napravite novi APK, ovdje upišite novi link.
export const APK_URL = 'https://expo.dev/accounts/zvonimir11/projects/nautistaff/builds/d2fbde63-c045-4853-9356-c4147bff5ce7';

// Kratki stalni link za dijeljenje (gumb "Pozovi kolegu").
// Preusmjerava se u Cloudflareu (Rules -> Redirect Rules) na trenutni APK,
// pa se kod novog APK-a mijenja samo odredište u Cloudflareu, ne aplikacija.
export const INVITE_ANDROID_URL = 'https://nautistaff.com/android';
export const INVITE_WEB_URL = 'https://nautistaff.com';

// SENTRY (hvatanje rušenja, od verzije 1.1.0): DSN iz Sentry projekta (Settings -> Client Keys).
// DSN je javni podatak (smije biti u aplikaciji). Prazno = isključeno.
export const SENTRY_DSN = 'https://2fb4027610d07c014ea106b8cae9f736@o4512561813979136.ingest.de.sentry.io/4512561930698832';
