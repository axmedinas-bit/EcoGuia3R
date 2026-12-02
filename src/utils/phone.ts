export interface CountryCodeOption {
  code: string;
  country: string;
  flag: string;
}

export const COUNTRY_CODES: CountryCodeOption[] = [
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
 * Combina el indicativo del país y el número local limpio en una sola cadena.
 */
export function formatPhoneWithCountryCode(countryCode: string, localNumber: string): string {
  const cleanCode = (countryCode || DEFAULT_COUNTRY_CODE).trim();
  const cleanLocal = localNumber.trim().replace(/\s+/g, ' ');
  if (!cleanLocal) return '';
  if (cleanLocal.startsWith('+')) return cleanLocal;
  return `${cleanCode} ${cleanLocal}`;
}

/**
 * Separa un teléfono guardado (ej. "+57 300 412 8890") en { countryCode, localNumber }.
 * Retrocompatible con registros antiguos sin prefijo o vacíos.
 */
export function parsePhoneWithCountryCode(fullPhone?: string): {
  countryCode: string;
  localNumber: string;
} {
  const raw = (fullPhone || '').trim();
  if (!raw) {
    return { countryCode: DEFAULT_COUNTRY_CODE, localNumber: '' };
  }

  // Ordenar por longitud descendente para evitar que '+1' coincida antes que '+1-809' o '+593'
  const sorted = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);
  for (const item of sorted) {
    if (raw === item.code || raw.startsWith(item.code + ' ') || raw.startsWith(item.code + '-')) {
      const rest = raw.slice(item.code.length).replace(/^[\s-]+/, '').trim();
      return { countryCode: item.code, localNumber: rest };
    }
    if (raw.startsWith(item.code)) {
      const rest = raw.slice(item.code.length).trim();
      return { countryCode: item.code, localNumber: rest };
    }
  }

  return { countryCode: DEFAULT_COUNTRY_CODE, localNumber: raw };
}

/**
 * Valida que el número local tenga formato telefónico básico válido (solo dígitos, espacios, guiones o paréntesis, 7-15 dígitos).
 */
export function isValidPhoneNumber(localOrFullPhone: string): boolean {
  const trimmed = localOrFullPhone.trim();
  if (!trimmed) return false;
  if (!/^[+\d\s()-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}
