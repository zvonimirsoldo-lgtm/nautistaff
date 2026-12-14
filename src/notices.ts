// Pravne napomene na odabranom jeziku (izvornik je hrvatski u legal.ts; legal.ts ne smije uvoziti i18n jer se iz njega generiraju web stranice)
import { tr } from './i18n';
import { EMPLOYER_NOTICE, WORKER_NOTICE } from './legal';
export const employerNotice = () => tr(EMPLOYER_NOTICE,
  'NautiStaff Live is a job board and is not a party to the contract. You engage crew directly and in line with Croatian regulations (employment or seasonal contract, service contract, sole trader, sign-on agreement). Insurance registration, taxes and payment are your responsibility.');
export const workerNotice = () => tr(WORKER_NOTICE,
  'Before starting work, agree a legal form of engagement with the employer (employment or seasonal contract, service contract, sole trader…). NautiStaff Live is not a party to that relationship and does not take part in payment.');
