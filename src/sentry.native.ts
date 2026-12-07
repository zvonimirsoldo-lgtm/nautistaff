// HVATANJE RUŠENJA (Sentry) - samo u aplikaciji na mobitelu (od verzije 1.1.0).
// Šalje tehnički opis greške (ekran, verzija, vrsta mobitela) BEZ imena i e-maila korisnika.
// DSN se upisuje u src/config.ts (SENTRY_DSN). Prazan DSN = Sentry isključen.
import * as Sentry from '@sentry/react-native';
import { SENTRY_DSN } from './config';

let started = false;

export function initSentry(): void {
  if (started || !SENTRY_DSN) return;
  started = true;
  Sentry.init({
    dsn: SENTRY_DSN,
    sendDefaultPii: false,          // bez IP adrese, imena i e-maila
    tracesSampleRate: 0,            // bez praćenja performansi (štedi besplatnu kvotu)
    environment: __DEV__ ? 'development' : 'production',
  });
}

// uloga (posada / poslodavac / admin) pomaže pri traženju greške; nije osobni podatak
export function sentryRole(role?: string): void {
  if (!started) return;
  Sentry.setTag('role', role ?? 'nepoznato');
}
