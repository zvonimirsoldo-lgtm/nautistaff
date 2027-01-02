// Podaci za spajanje na vaš Supabase projekt.
// Ovo su JAVNI podaci (smiju biti u aplikaciji). Tajni ključ NIKAD ne ide ovdje.
export const SUPABASE_URL = 'https://suefcxhphcryztwwxiyq.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_Fhsn-ipaWl4qbj8ojaF-xA_0nWq5kvO';

// Link za preuzimanje Android aplikacije (prikazuje se posadi koja otvori web stranicu).
// Od v2.45: stranica aplikacije na Google Playu (do javne objave radi samo testerima).
export const APK_URL = 'https://play.google.com/store/apps/details?id=hr.nautistaff.app';

// Kratki stalni link za dijeljenje (gumb "Pozovi prijatelja").
// Preusmjerava se u Cloudflareu (Rules -> Redirect Rules) na trenutni APK,
// pa se kod novog APK-a mijenja samo odredište u Cloudflareu, ne aplikacija.
export const INVITE_ANDROID_URL = 'https://nautistaff.com/android';
export const INVITE_WEB_URL = 'https://nautistaff.com';
// App Store (iPhone) – objavljeno 1.1.2027.
export const IOS_URL = 'https://apps.apple.com/app/id6853802044';
// kratki link za pozivnice (Cloudflare preusmjerava na App Store)
export const INVITE_IOS_URL = 'https://nautistaff.com/ios';

// SENTRY (hvatanje rušenja, od verzije 1.1.0): DSN iz Sentry projekta (Settings -> Client Keys).
// DSN je javni podatak (smije biti u aplikaciji). Prazno = isključeno.
export const SENTRY_DSN = '';

// Kontakt e-mail za upite korisnika (izbornik profila -> "Kontaktirajte nas")
export const CONTACT_EMAIL = 'lea@nautistaff.com';
