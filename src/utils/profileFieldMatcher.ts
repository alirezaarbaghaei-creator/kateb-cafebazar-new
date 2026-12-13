import type { LetterField, Profile } from '@/types';

export interface ProfileFieldMatchResult {
  matchedValues: Record<string, string>;
  matchedLabels: string[];
  matchedCount: number;
  totalCount: number;
  percentage: number;
}

const RECIPIENT_OR_OTHER_PARTY =
  /(گیرنده|مخاطب|مقصد|جانشین|شاهد|طرف\s*دوم|خریدار|فروشنده|موجر|مستأجر|مستاجر|recipient|deputy|witness|buyer|seller)/i;

function normalizeKey(s: string): string {
  return s
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\s_\-:()]/g, '')
    .toLowerCase();
}

/**
 * Resolves a single LetterField's value from a Profile if available.
 * Matches by explicit `profileKey`, `extraFields` keys, or Persian/English
 * semantic patterns (never matching recipient/other-party fields).
 */
export function getProfileValueForField(field: LetterField, profile: Profile | null | undefined): string {
  if (!profile) return '';

  // 1. Explicit profileKey
  if (field.profileKey) {
    const direct =
      profile.extraFields?.[field.profileKey] ??
      (field.profileKey === 'fullName'
        ? profile.fullName
        : field.profileKey === 'nationalId'
          ? profile.nationalId
          : field.profileKey === 'employeeCode'
            ? profile.employeeCode
            : field.profileKey === 'organization'
              ? profile.organization
              : field.profileKey === 'jobTitle'
                ? profile.jobTitle
                : '');
    if (direct && direct.trim()) return direct.trim();
  }

  const hay = `${field.id} ${field.label}`;
  // Never auto-fill recipient, deputy, witness, or counterparty fields with the sender's profile
  if (RECIPIENT_OR_OTHER_PARTY.test(hay)) return '';

  const normLabel = normalizeKey(field.label);
  const normId = normalizeKey(field.id);

  // 2. Direct match against profile.extraFields
  for (const [k, v] of Object.entries(profile.extraFields ?? {})) {
    if (!v || !v.trim()) continue;
    const nk = normalizeKey(k);
    if (nk && (nk === normLabel || nk === normId || normLabel.includes(nk) || nk.includes(normLabel))) {
      return v.trim();
    }
  }

  // 3. Semantic match for standard profile fields
  if (/(کد\s*ملی|شماره\s*ملی|national)/i.test(hay) && profile.nationalId?.trim()) {
    return profile.nationalId.trim();
  }
  if (/(کد\s*پرسنلی|شماره\s*پرسنلی|کد\s*کارمندی|employee|personnel)/i.test(hay) && profile.employeeCode?.trim()) {
    return profile.employeeCode.trim();
  }
  if (/(سمت|عنوان\s*شغلی|شغل|پست\s*سازمانی|job|position|role)/i.test(hay) && profile.jobTitle?.trim()) {
    return profile.jobTitle.trim();
  }
  if (/(سازمان|اداره|شرکت|واحد|محل\s*خدمت|ارگان|دانشگاه|organization|company|department)/i.test(hay) && profile.organization?.trim()) {
    return profile.organization.trim();
  }
  if (
    /(نام\s*و\s*نام\s*خانوادگی|نام\s*متقاضی|نام\s*درخواست|نام\s*فرستنده|نام\s*کامل|full\s*name|applicant\s*name|sender\s*name)/i.test(
      hay,
    ) &&
    profile.fullName?.trim()
  ) {
    return profile.fullName.trim();
  }

  // 4. Semantic match against extraFields (phone, email, address, father name, postal code, bank, student ID)
  for (const [k, v] of Object.entries(profile.extraFields ?? {})) {
    if (!v || !v.trim()) continue;
    if (
      /(شماره\s*تماس|شماره\s*موبایل|موبایل|تلفن|همراه|phone|mobile|tel)/i.test(hay) &&
      /(تماس|موبایل|تلفن|همراه|phone|mobile|tel)/i.test(k)
    ) {
      return v.trim();
    }
    if (/(ایمیل|پست\s*الکترونیک|email)/i.test(hay) && /(ایمیل|پست\s*الکترونیک|email)/i.test(k)) {
      return v.trim();
    }
    if (/(نشانی|آدرس|address)/i.test(hay) && /(نشانی|آدرس|address)/i.test(k)) {
      return v.trim();
    }
    if (/(نام\s*پدر|فرزند|father)/i.test(hay) && /(نام\s*پدر|پدر|father)/i.test(k)) {
      return v.trim();
    }
    if (/(کد\s*پستی|postal|zip)/i.test(hay) && /(کد\s*پستی|پستی|postal|zip)/i.test(k)) {
      return v.trim();
    }
    if (/(شماره\s*شبا|شبا|شماره\s*حساب|حساب\s*بانکی|iban|bank)/i.test(hay) && /(شبا|حساب|iban|bank)/i.test(k)) {
      return v.trim();
    }
    if (/(شماره\s*دانشجویی|کد\s*دانشجویی|student)/i.test(hay) && /(دانشجویی|student)/i.test(k)) {
      return v.trim();
    }
    if (/(شماره\s*شناسنامه|شناسنامه)/i.test(hay) && /(شناسنامه)/i.test(k)) {
      return v.trim();
    }
  }

  return '';
}

/**
 * Computes how many of a letter's fields can be auto-filled from a given Profile.
 */
export function matchProfileToFields(
  fields: LetterField[],
  profile: Profile | null | undefined,
): ProfileFieldMatchResult {
  const totalCount = fields.length;
  if (!profile || totalCount === 0) {
    return { matchedValues: {}, matchedLabels: [], matchedCount: 0, totalCount, percentage: 0 };
  }

  const matchedValues: Record<string, string> = {};
  const matchedLabels: string[] = [];

  for (const field of fields) {
    const val = getProfileValueForField(field, profile);
    if (val) {
      matchedValues[field.id] = val;
      matchedLabels.push(field.label);
    }
  }

  const matchedCount = matchedLabels.length;
  const percentage = Math.round((matchedCount / totalCount) * 100);

  return {
    matchedValues,
    matchedLabels,
    matchedCount,
    totalCount,
    percentage,
  };
}
