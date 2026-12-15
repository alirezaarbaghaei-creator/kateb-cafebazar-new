export type PlanId = 'free' | 'basic' | 'pro';

export interface PlanFeature {
  label: string;
  included: boolean;
}

export interface PricingPlan {
  id: PlanId;
  name: string;
  nameEn: string;
  price: number;
  priceLabel: string;
  period: string;
  aiAssistantLimit: number;
  templateLimit: number;
  profileLimit: number;
  popular?: boolean;
  accent: string;
  gradient: string;
  features: PlanFeature[];
}

export const PLANS: PricingPlan[] = [
  {
    id: 'free',
    name: 'آزمایشی',
    nameEn: 'Free',
    price: 0,
    priceLabel: 'رایگان',
    period: '',
    aiAssistantLimit: 3,
    templateLimit: 10,
    profileLimit: 1,
    accent: 'slate',
    gradient: 'from-slate-400 to-slate-600',
    features: [
      { label: '۳ استفاده از دستیار هوشمند در ماه', included: true },
      { label: '۱۰ استفاده از قالب‌های آماده در ماه', included: true },
      { label: '۱ پروفایل کاربری (تکمیل خودکار)', included: true },
      { label: 'نگارش دستی آفلاین + ۹ قالب آماده آفلاین', included: true },
      { label: 'نمایش صفحه‌بندی A4 با زوم و کنترل شماره صفحه', included: true },
      { label: 'خروجی PDF (با واترمارک)', included: true },
      { label: 'خروجی PDF بدون واترمارک', included: false },
      { label: 'ویرایش هوشمند مکتوب با هوش مصنوعی و صوت', included: false },
      { label: 'سربرگ سفارشی با ۶ طرح، رنگ، فونت و لوگو', included: false },
      { label: 'درج چندین امضای دیجیتال روی صفحه A4', included: false },
      { label: '۱۰ فونت فارسی اختصاصی و رسمی', included: false },
      { label: 'خروجی فایل Word قابل ویرایش (.docx)', included: false },
    ],
  },
  {
    id: 'basic',
    name: 'پایه',
    nameEn: 'Basic',
    price: 59000,
    priceLabel: '۵۹٬۰۰۰',
    period: 'ماهانه',
    aiAssistantLimit: 20,
    templateLimit: 30,
    profileLimit: 5,
    accent: 'cyan',
    gradient: 'from-cyan-500 to-blue-600',
    features: [
      { label: '۲۰ استفاده از دستیار هوشمند در ماه', included: true },
      { label: '۳۰ استفاده از قالب‌های آماده در ماه', included: true },
      { label: '۵ پروفایل کاربری (تکمیل خودکار)', included: true },
      { label: 'نگارش دستی آفلاین + ۹ قالب آماده آفلاین', included: true },
      { label: 'نمایش صفحه‌بندی A4 با زوم و کنترل شماره صفحه', included: true },
      { label: 'خروجی PDF دقیق A4 بدون واترمارک', included: true },
      { label: 'ورودی صوتی هوشمند فارسی', included: true },
      { label: 'ویرایش هوشمند مکتوب با هوش مصنوعی و صوت', included: false },
      { label: 'سربرگ سفارشی با ۶ طرح، رنگ، فونت و لوگو', included: false },
      { label: 'درج چندین امضای دیجیتال روی صفحه A4', included: false },
      { label: '۱۰ فونت فارسی اختصاصی و رسمی', included: false },
      { label: 'خروجی فایل Word قابل ویرایش (.docx)', included: false },
    ],
  },
  {
    id: 'pro',
    name: 'حرفه‌ای',
    nameEn: 'Pro',
    price: 119000,
    priceLabel: '۱۱۹٬۰۰۰',
    period: 'ماهانه',
    aiAssistantLimit: 80,
    templateLimit: 120,
    profileLimit: Infinity,
    popular: true,
    accent: 'indigo',
    gradient: 'from-indigo-500 to-indigo-700',
    features: [
      { label: '۸۰ استفاده از دستیار هوشمند در ماه', included: true },
      { label: '۱۲۰ استفاده از قالب‌های آماده در ماه', included: true },
      { label: 'پروفایل کاربری نامحدود', included: true },
      { label: 'ویرایش هوشمند مکتوب با هوش مصنوعی و صوت', included: true },
      { label: 'سربرگ سفارشی با ۶ طرح، رنگ، فونت و لوگو', included: true },
      { label: 'درج چندین امضای دیجیتال روی صفحه A4', included: true },
      { label: '۱۰ فونت فارسی اختصاصی و رسمی', included: true },
      { label: 'خروجی فایل Word قابل ویرایش (.docx)', included: true },
      { label: 'خروجی PDF دقیق A4 بدون واترمارک + کنترل شماره صفحه', included: true },
      { label: 'نگارش دستی آفلاین + ۹ قالب آماده آفلاین', included: true },
      { label: 'پردازش با اولویت بالا', included: true },
    ],
  },
];

export const PLAN_MAP: Record<PlanId, PricingPlan> = PLANS.reduce(
  (acc, p) => { acc[p.id] = p; return acc; },
  {} as Record<PlanId, PricingPlan>,
);

export function getPlanById(id: string): PricingPlan | undefined {
  return PLAN_MAP[id as PlanId];
}

export function formatToman(n: number): string {
  return n.toLocaleString('fa-IR');
}

export const WATERMARK_TEXT = '\n\n— ساخته‌شده با کاتب';
