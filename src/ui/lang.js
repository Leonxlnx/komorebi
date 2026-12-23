// Language of the interface. The sources are English, h() and the few direct texts pass through t().
import { DE } from './de.js';

let lang = 'en';
export const LANGUAGES = [['en', 'English'], ['de', 'Deutsch']];
export const setLanguage = l => { lang = l === 'de' ? 'de' : 'en'; document.documentElement.lang = lang; };
/** t('{0} of {1}', 3, 12). A value is not translated itself. */
export function t(text, ...values) {
  const s = (lang === 'de' && DE[text]) || text;
  return values.length ? s.replace(/\{(\d)\}/g, (_, i) => values[i]) : s;
}
/** Decimal mark and the mark between thousands. */
export const point = () => (lang === 'de' ? ',' : '.');
export const thousands = () => (lang === 'de' ? '.' : ',');
