import {
  todayJalali,
  formatJalaliDate,
  gregorianToJalali,
  jalaliToGregorian,
  daysInJalaliMonth,
  toEnglishDigits,
  toPersianDigits,
} from '@/utils/jalali';
import type { LetterField } from '@/types';

const PERSIAN_MONTHS: { name: string; aliases: string[]; month: number }[] = [
  { name: 'فروردین', aliases: ['فروردین', 'فروردين'], month: 1 },
  { name: 'اردیبهشت', aliases: ['اردیبهشت', 'ارديبهشت'], month: 2 },
  { name: 'خرداد', aliases: ['خرداد'], month: 3 },
  { name: 'تیر', aliases: ['تیر', 'تير'], month: 4 },
  { name: 'مرداد', aliases: ['مرداد', 'امرداد'], month: 5 },
  { name: 'شهریور', aliases: ['شهریور', 'شهريور'], month: 6 },
  { name: 'مهر', aliases: ['مهر'], month: 7 },
  { name: 'آبان', aliases: ['آبان', 'ابان'], month: 8 },
  { name: 'آذر', aliases: ['آذر', 'اذر'], month: 9 },
  { name: 'دی', aliases: ['دی', 'دي'], month: 10 },
  { name: 'بهمن', aliases: ['بهمن'], month: 11 },
  { name: 'اسفند', aliases: ['اسفند', 'سپند'], month: 12 },
];

const WORD_UNITS: Record<string, number> = {
  صفر: 0,
  یک: 1, یکم: 1, اول: 1, اولین: 1,
  دو: 2, دوم: 2,
  سه: 3, سوم: 3,
  چهار: 4, چهارم: 4,
  پنج: 5, پنجم: 5,
  شش: 6, ششم: 6, شیش: 6, شیشم: 6,
  هفت: 7, هفتم: 7,
  هشت: 8, هشتم: 8,
  نه: 9, نهم: 9,
  ده: 10, دهم: 10,
  یازده: 11, یازدهم: 11,
  دوازده: 12, دوازدهم: 12,
  سیزده: 13, سیزدهم: 13,
  چهارده: 14, چهاردهم: 14,
  پانزده: 15, پانزدهم: 15, پونزده: 15, پونزدهم: 15,
  شانزده: 16, شانزدهم: 16, شونزده: 16, شونزدهم: 16,
  هفده: 17, هفدهم: 17,
  هجده: 18, هجدهم: 18, هیجده: 18, هیجدهم: 18,
  نوزده: 19, نوزدهم: 19,
  بیست: 20, بیستم: 20,
  سی: 30, سیم: 30, سیام: 30,
  چهل: 40, چهلم: 40,
  پنجاه: 50, پنجاهم: 50,
  شصت: 60, شصتم: 60,
  هفتاد: 70, هفتادم: 70,
  هشتاد: 80, هشتادم: 80,
  نود: 90, نودم: 90,
  صد: 100, یکصد: 100,
  دویست: 200,
  سیصد: 300,
  چهارصد: 400,
  پانصد: 500, پونصد: 500,
  ششصد: 600,
  هفتصد: 700,
  هشتصد: 800,
  نهصد: 900,
};

const SCALE_WORDS: Record<string, number> = {
  هزار: 1_000,
  میلیون: 1_000_000,
  ملیون: 1_000_000,
  میلیارد: 1_000_000_000,
};

/** Normalize Arabic/Persian characters, digits, and whitespace for robust matching. */
export function normalizePersianText(input: string): string {
  return toEnglishDigits(input)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/[ًٌٍَُِّْ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true for fields whose value is a digit sequence (phone, national ID,
 * employee code, card/account number, postal code) where leading zeros must be
 * preserved and spoken digit groups should be concatenated rather than summed.
 */
export function isDigitSequenceField(field?: LetterField | null): boolean {
  if (!field) return false;
  const hay = `${field.id} ${field.label}`.toLowerCase();
  return /(شماره|تلفن|موبایل|همراه|تماس|کد\s*ملی|کد\s*پرسنلی|کد\s*پستی|حساب|کارت|شبا|پلاک|phone|mobile|tel|national|employee|personnel|postal|account|card|iban|code)/i.test(
    hay,
  );
}

/**
 * Returns true for fields that benefit from a numeric keypad + Persian digit voice mode.
 */
export function isNumericOrCodeField(field?: LetterField | null): boolean {
  if (!field) return false;
  return field.type === 'number' || isDigitSequenceField(field);
}

/**
 * Parse spoken Persian digits/groups into a concatenated digit string while
 * preserving leading zeros.
 * Examples:
 *  - "۰۹۱۲ ۳۴۵ ۶۷۸۹" → "۰۹۱۲۳۴۵۶۷۸۹"
 *  - "صفر نهصد و دوازده سیصد و چهل و پنج شصت و هفت هشتاد و نه" → "۰۹۱۲۳۴۵۶۷۸۹"
 *  - "۰۰۱۲۳۴۵۶۷۸" → "۰۰۱۲۳۴۵۶۷۸"
 */
export function parseSpokenDigitSequence(raw: string): string | null {
  const normalized = normalizePersianText(raw);
  if (!normalized) return null;

  const tokens = normalized
    .replace(/[,،\-_]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const chunks: string[] = [];
  let pendingGroup: number | null = null;
  let expectingAdd = false;

  const flushPending = () => {
    if (pendingGroup !== null) {
      chunks.push(String(pendingGroup));
      pendingGroup = null;
    }
    expectingAdd = false;
  };

  for (const tok of tokens) {
    if (tok === 'و') {
      if (pendingGroup !== null) expectingAdd = true;
      continue;
    }

    // Raw digits token (keep leading zeros!)
    if (/^\d+$/.test(tok)) {
      if (expectingAdd && pendingGroup !== null && tok.length <= 2) {
        pendingGroup += parseInt(tok, 10);
        expectingAdd = false;
      } else {
        flushPending();
        chunks.push(tok);
      }
      continue;
    }

    if (WORD_UNITS[tok] !== undefined) {
      const val = WORD_UNITS[tok];
      if (val === 0) {
        flushPending();
        chunks.push('0');
        continue;
      }
      if (expectingAdd && pendingGroup !== null && val < pendingGroup) {
        pendingGroup += val;
        expectingAdd = false;
      } else if (pendingGroup !== null && pendingGroup >= 100 && val < 100 && !expectingAdd) {
        // e.g. "نهصد دوازده" without explicit "و"
        pendingGroup += val;
      } else {
        flushPending();
        pendingGroup = val;
      }
      continue;
    }
  }

  flushPending();
  const joined = chunks.join('');
  if (!joined) return null;
  return toPersianDigits(joined);
}

/**
 * Parse Persian spoken number phrases into a numeric value.
 * Supports digits ("۵۰،۰۰۰", "12 روز") and Persian words ("پنج میلیون و دویست هزار", "بیست و سوم", "پانزده").
 */
export function parseSpokenPersianNumber(raw: string): number | null {
  const normalized = normalizePersianText(raw);
  if (!normalized) return null;

  const tokens = normalized
    .replace(/[,،]/g, '')
    .split(/\s+/)
    .filter(Boolean);

  // If the user spoke/typed only digit groups without scale words or "و"
  // (e.g. "۰۹۱۲ ۳۴۵ ۶۷۸۹" or "۱۲ ۳۴"), concatenate instead of adding them!
  const hasScaleOrConnector = tokens.some((t) => t === 'و' || SCALE_WORDS[t] !== undefined || WORD_UNITS[t] !== undefined);
  const digitTokens = tokens.filter((t) => /^\d+$/.test(t));
  if (!hasScaleOrConnector && digitTokens.length > 0) {
    return parseInt(digitTokens.join(''), 10);
  }

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'و') continue;
    // Handle trailing ordinal suffix "ام" / "م" attached or separate (e.g. "سی ام")
    if (tok === 'ام' || tok === 'م') continue;

    // Numeric token (e.g. "12" or "25000")
    if (/^\d+$/.test(tok)) {
      const n = parseInt(tok, 10);
      current += n;
      matchedAny = true;
      continue;
    }

    // Scale word ("هزار", "میلیون", "میلیارد")
    if (SCALE_WORDS[tok]) {
      const scale = SCALE_WORDS[tok];
      if (current === 0) current = 1;
      total += current * scale;
      current = 0;
      matchedAny = true;
      continue;
    }

    // Unit/ten/hundred word
    if (WORD_UNITS[tok] !== undefined) {
      current += WORD_UNITS[tok];
      matchedAny = true;
      continue;
    }

    // Strip trailing "م" for ordinals not explicitly listed
    if (tok.endsWith('م') && WORD_UNITS[tok.slice(0, -1)] !== undefined) {
      current += WORD_UNITS[tok.slice(0, -1)];
      matchedAny = true;
      continue;
    }
  }

  if (!matchedAny) return null;
  return total + current;
}

function addDaysToToday(offsetDays: number): string {
  const today = todayJalali();
  const g = jalaliToGregorian(today.jy, today.jm, today.jd);
  g.setDate(g.getDate() + offsetDays);
  return formatJalaliDate(gregorianToJalali(g));
}

function resolveYear(rawYear?: number): number {
  const currentYear = todayJalali().jy;
  if (!rawYear || Number.isNaN(rawYear)) return currentYear;
  if (rawYear < 100) return 1400 + rawYear;
  if (rawYear >= 1300 && rawYear <= 1500) return rawYear;
  return currentYear;
}

/**
 * Parse natural spoken or typed Persian date into standard Jalali `YYYY/MM/DD` (Persian digits).
 * Examples:
 *  - "2 خرداد" / "دوم خرداد" → "۱۴۰۵/۰۳/۰۲"
 *  - "۱۵ مرداد ۱۴۰۵" → "۱۴۰۵/۰۵/۱۵"
 *  - "فردا" / "پس فردا" / "امروز" / "هفته آینده" → exact Jalali date
 *  - "1405/3/2" / "02/03/1405" → "۱۴۰۵/۰۳/۰۲"
 */
export function parseSpokenPersianDate(raw: string): string | null {
  const norm = normalizePersianText(raw);
  if (!norm) return null;

  // 1. Relative Persian date expressions
  if (/^امروز$/.test(norm) || /\bامروز\b/.test(norm)) {
    return addDaysToToday(0);
  }
  if (/پس\s*فردا/.test(norm)) {
    return addDaysToToday(2);
  }
  if (/\bفردا\b/.test(norm)) {
    return addDaysToToday(1);
  }
  if (/پریروز/.test(norm)) {
    return addDaysToToday(-2);
  }
  if (/\bدیروز\b/.test(norm)) {
    return addDaysToToday(-1);
  }
  if (/هفته\s*(آینده|بعد|دیگه)/.test(norm)) {
    return addDaysToToday(7);
  }
  if (/ماه\s*(آینده|بعد|دیگه)/.test(norm)) {
    const t = todayJalali();
    let jm = t.jm + 1;
    let jy = t.jy;
    if (jm > 12) {
      jm = 1;
      jy += 1;
    }
    const maxDay = daysInJalaliMonth(jy, jm);
    return formatJalaliDate({ jy, jm, jd: Math.min(t.jd, maxDay) });
  }

  // 2. Standard slash/dash/dot date: YYYY/MM/DD or DD/MM/YYYY
  const numericMatch = norm.match(/(\d{1,4})\s*[\/\-\.]\s*(\d{1,2})\s*[\/\-\.]\s*(\d{1,4})/);
  if (numericMatch) {
    let a = parseInt(numericMatch[1], 10);
    const b = parseInt(numericMatch[2], 10);
    let c = parseInt(numericMatch[3], 10);

    let jy: number;
    let jm: number;
    let jd: number;
    if (a >= 1300) {
      jy = a;
      jm = b;
      jd = c;
    } else if (c >= 1300) {
      jy = c;
      jm = b;
      jd = a;
    } else {
      jy = resolveYear(a);
      jm = b;
      jd = c;
    }
    if (jm >= 1 && jm <= 12 && jd >= 1 && jd <= daysInJalaliMonth(jy, jm)) {
      return formatJalaliDate({ jy, jm, jd });
    }
  }

  // 3. Spoken month-name date: "[day] [month] [optional year]"
  //    e.g. "2 خرداد", "دوم خرداد", "بیست و پنجم مرداد ۱۴۰۵", "اول فروردین سال ۱۴۰۶"
  for (const m of PERSIAN_MONTHS) {
    for (const alias of m.aliases) {
      // Match month name as a standalone word (or followed by "ماه")
      const monthRegex = new RegExp(`(^|\\s)${alias}(?:\\s*ماه)?(?=\\s|$)`);
      const match = norm.match(monthRegex);
      if (!match || match.index === undefined) continue;

      const beforeMonth = norm.slice(0, match.index).trim();
      const afterMonth = norm.slice(match.index + match[0].length).trim();

      // Extract day from text before month (fallback: after month if user said "خرداد ۲")
      let day: number | null = null;
      if (beforeMonth) {
        day = parseSpokenPersianNumber(beforeMonth);
      }

      // Extract optional year from text after month (e.g. "1405", "سال 1405", "05")
      let yearNum: number | undefined;
      if (afterMonth) {
        const yearDigits = afterMonth.match(/\b(1[34]\d{2})\b/);
        if (yearDigits) {
          yearNum = parseInt(yearDigits[1], 10);
        } else if (day === null) {
          // Maybe the user said "خرداد 2" or "خرداد دوم"
          const afterNum = parseSpokenPersianNumber(afterMonth);
          if (afterNum !== null && afterNum >= 1 && afterNum <= 31) {
            day = afterNum;
          }
        } else {
          const shortYear = afterMonth.match(/(?:سال\s*)?(\d{2,4})/);
          if (shortYear) {
            yearNum = parseInt(shortYear[1], 10);
          }
        }
      }

      if (day !== null && day >= 1 && day <= 31) {
        const jy = resolveYear(yearNum);
        const maxDay = daysInJalaliMonth(jy, m.month);
        const clampedDay = Math.min(day, maxDay);
        return formatJalaliDate({ jy, jm: m.month, jd: clampedDay });
      }
    }
  }

  return null;
}

/**
 * Match spoken Persian text to one of the available options for a select field.
 */
export function matchSpokenOption(raw: string, options: string[]): string | null {
  const norm = normalizePersianText(raw);
  if (!norm || options.length === 0) return null;

  // 1. Exact normalized match
  for (const opt of options) {
    if (normalizePersianText(opt) === norm) return opt;
  }

  // 2. Substring match (either direction)
  for (const opt of options) {
    const normOpt = normalizePersianText(opt);
    if (normOpt.includes(norm) || norm.includes(normOpt)) return opt;
  }

  // 3. Best word-overlap match
  const spokenWords = norm.split(' ').filter((w) => w.length >= 2);
  let bestOpt: string | null = null;
  let bestScore = 0;
  for (const opt of options) {
    const optWords = normalizePersianText(opt).split(' ');
    const score = spokenWords.filter((w) => optWords.some((ow) => ow.includes(w) || w.includes(ow))).length;
    if (score > bestScore) {
      bestScore = score;
      bestOpt = opt;
    }
  }
  return bestScore > 0 ? bestOpt : null;
}

export interface ConvertedVoiceField {
  value: string;
  converted: boolean;
  note?: string;
}

/**
 * Convert spoken Persian input to the appropriate structured value for a given field type.
 */
export function convertVoiceInputForField(
  field: LetterField,
  spoken: string,
  options: string[] = [],
): ConvertedVoiceField {
  const trimmed = spoken.trim();
  if (!trimmed) return { value: '', converted: false };

  if (field.type === 'date') {
    const parsedDate = parseSpokenPersianDate(trimmed);
    if (parsedDate) {
      return {
        value: parsedDate,
        converted: parsedDate !== trimmed,
        note: `تبدیل خودکار از «${trimmed}» به تاریخ ${parsedDate}`,
      };
    }
    return { value: trimmed, converted: false };
  }

  if (isDigitSequenceField(field)) {
    const seq = parseSpokenDigitSequence(trimmed);
    if (seq) {
      return {
        value: seq,
        converted: seq !== trimmed,
        note: `تبدیل خودکار از «${trimmed}» به ${seq}`,
      };
    }
    return { value: trimmed, converted: false };
  }

  if (field.type === 'number') {
    // Check if spoken input starts with 0 (e.g. code/phone typed in a number field)
    const cleanEn = toEnglishDigits(trimmed).replace(/\s+/g, '');
    if (/^0\d+$/.test(cleanEn)) {
      const fa = toPersianDigits(cleanEn);
      return {
        value: fa,
        converted: fa !== trimmed,
        note: `تبدیل خودکار از «${trimmed}» به ${fa}`,
      };
    }
    const parsedNum = parseSpokenPersianNumber(trimmed);
    if (parsedNum !== null) {
      const faNum = toPersianDigits(parsedNum);
      return {
        value: faNum,
        converted: faNum !== trimmed,
        note: `تبدیل خودکار از «${trimmed}» به عدد ${faNum}`,
      };
    }
    return { value: trimmed, converted: false };
  }

  if (field.type === 'select' && options.length > 0) {
    const matched = matchSpokenOption(trimmed, options);
    if (matched) {
      return {
        value: matched,
        converted: true,
        note: `گزینه «${matched}» از گفتار انتخاب شد`,
      };
    }
    return { value: trimmed, converted: false };
  }

  return { value: trimmed, converted: false };
}
