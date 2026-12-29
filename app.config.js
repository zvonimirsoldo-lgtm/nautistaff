// Dodatne postavke aplikacije. Nadograđuje app.json koji je napravio Expo
// (ikone, broj verzije "version" i EAS projectId ostaju u app.json).
const fs = require('fs');

module.exports = ({ config }) => {
  const hasFirebase = fs.existsSync('./google-services.json');
  const projectId = config.extra && config.extra.eas && config.extra.eas.projectId;
  return {
    ...config,
    name: 'NautiStaff Live',
    // VERZIJA 1.1.0 = prva verzija za Google Play (dodan Sentry -> novi build).
    // OTA nadogradnje stižu samo aplikacijama iste verzije.
    version: '1.1.0',
    // IKONA (v2.11): sidro + natpis NautiStaff. Promjena ikone traži novi APK.
    icon: './assets/nautistaff-icon.png',
    // TEMA "PREMA MOBITELU" (v2.50): aplikacija prati svijetli/tamni način mobitela.
    // iOS: radi od prvog iOS builda. Android: tek uz sljedeći Android build (treba i paket expo-system-ui).
    userInterfaceStyle: 'automatic',
    // iOS (v2.50, App Store): samo iPhone; isti broj verzije 1.1.0 kao Android,
    // pa OTA nadogradnje (eas update) stižu na oba sustava. Broj builda vodi EAS (autoIncrement).
    ios: {
      ...(config.ios || {}),
      bundleIdentifier: 'hr.nautistaff.app',
      supportsTablet: false,
      config: { usesNonExemptEncryption: false },   // samo standardni HTTPS -> bez izvozne dokumentacije
      infoPlist: {
        CFBundleDevelopmentRegion: 'hr',
        CFBundleAllowMixedLocalizations: true,
      },
    },
    // tekstovi sustava (npr. pitanje za lokaciju) na hrvatskom i engleskom, prema jeziku iPhonea
    locales: {
      hr: './locales/hr.json',
      en: './locales/en.json',
    },
    android: {
      ...(config.android || {}),
      adaptiveIcon: {
        foregroundImage: './assets/nautistaff-adaptive-fg.png',
        backgroundImage: './assets/nautistaff-adaptive-bg.png',
        backgroundColor: '#020617',
      },
      package: 'hr.nautistaff.app',
      ...(hasFirebase ? { googleServicesFile: './google-services.json' } : {}),
      permissions: ['ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'],
    },
    // AŽURIRANJE "PREKO ZRAKA": mobiteli preuzimaju nove verzije koda s Expo servera.
    // runtimeVersion = "version" iz app.json. Kad dodajemo nove dodatke ili dozvole,
    // povećamo "version" u app.json (npr. 1.0.0 -> 1.0.1) i napravimo novi APK.
    ...(projectId ? { updates: { url: `https://u.expo.dev/${projectId}` } } : {}),
    runtimeVersion: { policy: 'appVersion' },
    // WEB verzija (za poslodavce i admina na PC-u): "npx expo export --platform web" napravi mapu dist
    web: {
      ...(config.web || {}),
      bundler: 'metro',
      output: 'single',
      name: 'NautiStaff Live',
      shortName: 'NautiStaff',
      lang: 'hr',
      backgroundColor: '#020617',
      themeColor: '#020617',
      favicon: './assets/nautistaff-favicon.png',
    },
    plugins: [
      ...(config.plugins || []),
      'expo-notifications',
      '@sentry/react-native/expo',
      ['expo-location', { locationWhenInUsePermission: 'NautiStaff koristi lokaciju da vam pokaže ponude u blizini.' }],
    ],
  };
};
