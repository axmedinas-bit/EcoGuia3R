export interface CountryCodeOption {
  code: string;
  country: string;
  flag: string;
}

export const COUNTRY_CODES: CountryCodeOption[] = [
  { code: '', country: 'Sin indicativo / Libre', flag: '🌐' },
  { code: '+57', country: 'Colombia', flag: '🇨🇴' },
  { code: '+52', country: 'México', flag: '🇲🇽' },
  { code: '+34', country: 'España', flag: '🇪🇸' },
  { code: '+54', country: 'Argentina', flag: '🇦🇷' },
  { code: '+56', country: 'Chile', flag: '🇨🇱' },
  { code: '+51', country: 'Perú', flag: '🇵🇪' },
  { code: '+593', country: 'Ecuador', flag: '🇪🇨' },
  { code: '+58', country: 'Venezuela', flag: '🇻🇪' },
  { code: '+1', country: 'EE. UU. / Canadá', flag: '🇺🇸' },
  { code: '+55', country: 'Brasil', flag: '🇧🇷' },
  { code: '+591', country: 'Bolivia', flag: '🇧🇴' },
  { code: '+595', country: 'Paraguay', flag: '🇵🇾' },
  { code: '+598', country: 'Uruguay', flag: '🇺🇾' },
  { code: '+506', country: 'Costa Rica', flag: '🇨🇷' },
  { code: '+507', country: 'Panamá', flag: '🇵🇦' },
  { code: '+502', country: 'Guatemala', flag: '🇬🇹' },
  { code: '+503', country: 'El Salvador', flag: '🇸🇻' },
  { code: '+504', country: 'Honduras', flag: '🇭🇳' },
  { code: '+505', country: 'Nicaragua', flag: '🇳🇮' },
  { code: '+1-809', country: 'Rep. Dominicana', flag: '🇩🇴' },
];

export const DEFAULT_COUNTRY_CODE = '+57';

/**
 * Combina el indicativo del país y el número/texto ingresado sin restringir caracteres ni espacios.
 */
export function formatPhoneWithCountryCode(countryCode: string, localNumber: string): string {
  const safeCode = typeof countryCode === 'string' ? countryCode : '';
  const safeLocal = typeof localNumber === 'string' ? localNumber : '';

  if (!safeLocal) return '';
  if (!safeCode || safeLocal.trimStart().startsWith('+')) {
    return safeLocal;
  }
  return `${safeCode} ${safeLocal}`;
}

/**
 * Separa un teléfono guardado en { countryCode, localNumber }.
 * Si es texto libre sin indicativo reconocido, conserva el texto intacto con indicativo vacío ('').
 */
export function parsePhoneWithCountryCode(fullPhone?: string): {
  countryCode: string;
  localNumber: string;
} {
  const raw = typeof fullPhone === 'string' ? fullPhone : '';
  if (!raw) {
    return { countryCode: '', localNumber: '' };
  }

  const sorted = [...COUNTRY_CODES]
    .filter(c => c.code !== '')
    .sort((a, b) => b.code.length - a.code.length);

  for (const item of sorted) {
    if (raw === item.code || raw.startsWith(item.code + ' ') || raw.startsWith(item.code + '-')) {
      const rest = raw.slice(item.code.length + (raw.length > item.code.length ? 1 : 0));
      return { countryCode: item.code, localNumber: rest };
    }
    if (raw.startsWith(item.code)) {
      const rest = raw.slice(item.code.length);
      return { countryCode: item.code, localNumber: rest };
    }
  }

  return { countryCode: '', localNumber: raw };
}

/**
 * Modo permisivo para pruebas con datos sucios: acepta cualquier cadena o valor vacío.
 */
export function isValidPhoneNumber(_localOrFullPhone: string): boolean {
  return true;
}
