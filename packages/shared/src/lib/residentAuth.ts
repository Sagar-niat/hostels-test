/**
 * Normalizes an Indian mobile number (with or without +91 / 91 / leading 0)
 * to a canonical 10-digit string starting with 6-9, or returns null if invalid.
 */
export function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    ten = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    ten = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

/**
 * Deterministic Supabase Auth email backing 10-digit mobile-number login
 * for hostel residents when no SMS OTP gateway is attached.
 */
export function residentMobileToAuthEmail(mobile10: string): string {
  const normalized = normalizeIndianMobile(mobile10) ?? mobile10.replace(/\D/g, '');
  return `resident.${normalized}@resident.hostelos.local`;
}

/**
 * Generates the initial default resident password from their 10-digit mobile number.
 */
export function getDefaultResidentPassword(mobile10: string): string {
  const normalized = normalizeIndianMobile(mobile10);
  const suffix = normalized ? normalized.slice(-4) : '1234';
  return `Hostel@${suffix}`;
}
