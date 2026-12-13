import type { Profile } from '@/types';

export interface ManualTemplate {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  gradient: string;
  buildHtml: (profile: Profile | null, today: string) => string;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function senderSignature(profile: Profile | null, signOff = 'با تجدید احترام'): string {
  if (!profile) {
    return `<p style="text-align: left"><strong>${signOff}</strong><br>نام و نام خانوادگی<br>سمت / سازمان</p>`;
  }
  const lines = [
    `<strong>${signOff}</strong>`,
    escapeHtml(profile.fullName || 'نام و نام خانوادگی'),
    [profile.jobTitle, profile.organization].filter(Boolean).map(escapeHtml).join(' - '),
  ].filter(Boolean);
  return `<p style="text-align: left">${lines.join('<br>')}</p>`;
}

export const MANUAL_TEMPLATES: ManualTemplate[] = [
  {
    id: 'official-letter',
    title: 'نامه رسمی اداری',
    subtitle: 'ساختار استاندارد مکاتبات سازمانی و اداری',
    badge: 'پرکاربرد',
    gradient: 'from-sky-500 to-blue-600',
    buildHtml: (profile, today) => [
      '<p style="text-align: center"><strong>بسمه تعالی</strong></p>',
      `<p style="text-align: left"><strong>تاریخ:</strong> ${today}<br><strong>شماره:</strong> .............<br><strong>پیوست:</strong> ندارد</p>`,
      '<p style="text-align: right"><strong>جناب آقای / سرکار خانم ...........................</strong><br><strong>سمت / واحد محترم ...........................</strong></p>',
      '<p style="text-align: right"><strong><span style="color: #2563eb">موضوع:</span></strong> <strong>...........................</strong></p>',
      '<hr>',
      '<p style="text-align: right">با سلام و احترام،</p>',
      `<p style="text-align: justify">این‌جانب <strong>${escapeHtml(profile?.fullName || '...........................')}</strong>${profile?.jobTitle ? `، ${escapeHtml(profile.jobTitle)}` : ''}${profile?.organization ? ` در ${escapeHtml(profile.organization)}` : ''}، به استحضار می‌رساند .......................................................................................................</p>`,
      '<p style="text-align: justify">لذا خواهشمند است دستور فرمایید اقدامات لازم در این خصوص مبذول گردد. پیشاپیش از حسن توجه و مساعدت جناب‌عالی سپاسگزارم.</p>',
      senderSignature(profile),
    ].join(''),
  },
  {
    id: 'leave-request',
    title: 'درخواست مرخصی',
    subtitle: 'نامه مرخصی استحقاقی، استعلاجی یا بدون حقوق با جدول',
    badge: 'اداری',
    gradient: 'from-emerald-500 to-teal-600',
    buildHtml: (profile, today) => [
      '<p style="text-align: center"><strong>بسمه تعالی</strong></p>',
      `<p style="text-align: left"><strong>تاریخ:</strong> ${today}</p>`,
      '<p style="text-align: right"><strong>مدیریت محترم ...........................</strong></p>',
      '<p style="text-align: right"><strong><span style="color: #2563eb">موضوع:</span></strong> <strong>درخواست مرخصی</strong></p>',
      '<hr>',
      '<p style="text-align: right">با سلام و احترام،</p>',
      `<p style="text-align: justify">این‌جانب <strong>${escapeHtml(profile?.fullName || '...........................')}</strong>${profile?.employeeCode ? ` (کد پرسنلی: ${escapeHtml(profile.employeeCode)})` : ''}${profile?.jobTitle ? ` شاغل در سمت ${escapeHtml(profile.jobTitle)}` : ''}، تقاضای استفاده از مرخصی به شرح جدول زیر را دارم:</p>`,
      '<table><thead><tr><th>نوع مرخصی</th><th>تاریخ شروع</th><th>تاریخ پایان</th><th>مدت (روز)</th><th>جانشین در زمان غیبت</th></tr></thead><tbody><tr><td>استحقاقی</td><td>۱۴۰۵/../../..</td><td>۱۴۰۵/../../..</td><td>... روز</td><td>...............</td></tr></tbody></table>',
      '<p style="text-align: right"><strong>علت درخواست:</strong> .....................................................................</p>',
      '<p style="text-align: justify">خواهشمند است با درخواست مرخصی این‌جانب موافقت فرمایید.</p>',
      senderSignature(profile),
    ].join(''),
  },
  {
    id: 'meeting-minutes',
    title: 'صورت‌جلسه',
    subtitle: 'ثبت حاضران، دستور جلسه و جدول مصوبات و پیگیری',
    badge: 'سازمانی',
    gradient: 'from-indigo-500 to-violet-600',
    buildHtml: (_profile, today) => [
      '<h2 style="text-align: center"><span style="color: #0f172a">صورت‌جلسه ...........................</span></h2>',
      `<p style="text-align: right"><strong>تاریخ برگزاری:</strong> ${today} &nbsp;|&nbsp; <strong>ساعت:</strong> ..... تا ..... &nbsp;|&nbsp; <strong>مکان:</strong> ...................</p>`,
      '<p style="text-align: right"><strong>حاضران جلسه:</strong> ...........................، ...........................، ...........................</p>',
      '<hr>',
      '<h3><span style="color: #2563eb">دستور جلسه</span></h3>',
      '<ul><li>بررسی ...........................</li><li>تصمیم‌گیری در خصوص ...........................</li></ul>',
      '<h3><span style="color: #2563eb">مصوبات جلسه</span></h3>',
      '<table><thead><tr><th>ردیف</th><th>شرح مصوبه</th><th>مسئول پیگیری</th><th>مهلت اجرا</th></tr></thead><tbody><tr><td>۱</td><td>...........................</td><td>...............</td><td>۱۴۰۵/../../..</td></tr><tr><td>۲</td><td>...........................</td><td>...............</td><td>۱۴۰۵/../../..</td></tr></tbody></table>',
      '<p style="text-align: right"><strong>امضای حاضران:</strong></p>',
      '<table><thead><tr><th>نام و نام خانوادگی</th><th>سمت</th><th>امضا</th></tr></thead><tbody><tr><td>...............</td><td>...............</td><td></td></tr><tr><td>...............</td><td>...............</td><td></td></tr></tbody></table>',
    ].join(''),
  },
  {
    id: 'invoice',
    title: 'فاکتور / پیش‌فاکتور',
    subtitle: 'جدول کامل اقلام، تعداد، مبلغ واحد و جمع کل',
    badge: 'مالی',
    gradient: 'from-amber-500 to-orange-600',
    buildHtml: (profile, today) => [
      '<h2 style="text-align: center"><span style="color: #0f172a">پیش‌فاکتور فروش کالا / خدمات</span></h2>',
      `<p style="text-align: left"><strong>تاریخ:</strong> ${today} &nbsp;|&nbsp; <strong>شماره فاکتور:</strong> .........</p>`,
      `<p style="text-align: right"><strong>فروشنده:</strong> ${escapeHtml(profile?.organization || profile?.fullName || '...........................')} &nbsp;|&nbsp; <strong>خریدار:</strong> ...........................</p>`,
      '<hr>',
      '<table><thead><tr><th>ردیف</th><th>شرح کالا / خدمات</th><th>تعداد</th><th>مبلغ واحد (تومان)</th><th>مبلغ کل (تومان)</th></tr></thead><tbody><tr><td>۱</td><td>...........................</td><td>۱</td><td>۰</td><td>۰</td></tr><tr><td>۲</td><td>...........................</td><td>۱</td><td>۰</td><td>۰</td></tr><tr><td colspan="4"><strong><span style="color: #16a34a">جمع کل قابل پرداخت</span></strong></td><td><strong><span style="color: #16a34a">۰ تومان</span></strong></td></tr></tbody></table>',
      '<p style="text-align: right"><strong>شرایط پرداخت و توضیحات:</strong> .....................................................................</p>',
      senderSignature(profile, 'مهر و امضای فروشنده'),
    ].join(''),
  },
  {
    id: 'pledge',
    title: 'تعهدنامه رسمی',
    subtitle: 'فرم استاندارد تعهدنامه فردی یا سازمانی',
    badge: 'حقوقی',
    gradient: 'from-rose-500 to-red-600',
    buildHtml: (profile, today) => [
      '<p style="text-align: center"><strong>بسمه تعالی</strong></p>',
      '<h2 style="text-align: center"><span style="color: #0f172a">تعهدنامه</span></h2>',
      `<p style="text-align: left"><strong>تاریخ:</strong> ${today}</p>`,
      '<hr>',
      `<p style="text-align: justify">این‌جانب <strong>${escapeHtml(profile?.fullName || '...........................')}</strong> به شماره ملی <strong>${escapeHtml(profile?.nationalId || '...................')}</strong> با آگاهی و رضایت کامل متعهد می‌گردم که:</p>`,
      '<ol><li>.......................................................................................................</li><li>.......................................................................................................</li><li>در صورت عدم انجام هر یک از تعهدات فوق، مسئولیت قانونی و مالی آن بر عهده این‌جانب خواهد بود.</li></ol>',
      '<p style="text-align: justify">این تعهدنامه در تاریخ فوق تنظیم و به امضای این‌جانب رسید.</p>',
      senderSignature(profile, 'نام و امضای متعهد'),
    ].join(''),
  },
  {
    id: 'simple-contract',
    title: 'قرارداد و توافق‌نامه',
    subtitle: 'مشخصات طرفین، موضوع، مبلغ، مدت و تعهدات',
    badge: 'قرارداد',
    gradient: 'from-cyan-500 to-sky-700',
    buildHtml: (profile, today) => [
      '<p style="text-align: center"><strong>بسمه تعالی</strong></p>',
      '<h2 style="text-align: center"><span style="color: #0f172a">قرارداد ...........................</span></h2>',
      `<p style="text-align: left"><strong>تاریخ تنظیم:</strong> ${today}</p>`,
      '<hr>',
      `<p style="text-align: justify"><strong>ماده ۱ - طرفین قرارداد:</strong> این قرارداد بین <strong>${escapeHtml(profile?.fullName || '...........................')}</strong> (طرف اول) و <strong>...........................</strong> (طرف دوم) منعقد می‌گردد.</p>`,
      '<p style="text-align: justify"><strong>ماده ۲ - موضوع قرارداد:</strong> ...................................................................................</p>',
      '<p style="text-align: justify"><strong>ماده ۳ - مدت و مبلغ قرارداد:</strong> مدت اجرای قرارداد از تاریخ ۱۴۰۵/../../.. تا ۱۴۰۵/../../.. و مبلغ کل آن <strong>................... تومان</strong> تعیین می‌گردد.</p>',
      '<p style="text-align: justify"><strong>ماده ۴ - تعهدات طرفین:</strong></p>',
      '<ul><li>تعهدات طرف اول: .....................................................................</li><li>تعهدات طرف دوم: .....................................................................</li></ul>',
      '<table><thead><tr><th>امضای طرف اول</th><th>امضای طرف دوم</th></tr></thead><tbody><tr><td><br><br></td><td><br><br></td></tr></tbody></table>',
    ].join(''),
  },
  {
    id: 'resignation',
    title: 'استعفانامه رسمی',
    subtitle: 'متن محترمانه برای پایان همکاری و تحویل امور',
    badge: 'منابع انسانی',
    gradient: 'from-slate-600 to-slate-800',
    buildHtml: (profile, today) => [
      '<p style="text-align: center"><strong>بسمه تعالی</strong></p>',
      `<p style="text-align: left"><strong>تاریخ:</strong> ${today}</p>`,
      '<p style="text-align: right"><strong>مدیریت محترم ...........................</strong></p>',
      '<p style="text-align: right"><strong><span style="color: #2563eb">موضوع:</span></strong> <strong>اعلام استعفا و پایان همکاری</strong></p>',
      '<hr>',
      '<p style="text-align: right">با سلام و احترام،</p>',
      `<p style="text-align: justify">بدین‌وسیله این‌جانب <strong>${escapeHtml(profile?.fullName || '...........................')}</strong>${profile?.jobTitle ? ` شاغل در سمت ${escapeHtml(profile.jobTitle)}` : ''}، ضمن تشکر صمیمانه از فرصت همکاری و همراهی ارزشمند شما و همکاران گرامی، به اطلاع می‌رساند که به دلیل ...........................، از تاریخ <strong>۱۴۰۵/../../..</strong> قادر به ادامه همکاری نخواهم بود.</p>`,
      '<p style="text-align: justify">آمادگی کامل دارم تا پایان مهلت مقرر، نسبت به تحویل کامل امور و اسناد محوله اقدام نمایم. برای مجموعه شما آرزوی موفقیت روزافزون دارم.</p>',
      senderSignature(profile),
    ].join(''),
  },
  {
    id: 'work-report',
    title: 'گزارش کار و عملکرد',
    subtitle: 'گزارش دوره‌ای اقدامات، دستاوردها و پیشنهادها',
    badge: 'گزارش',
    gradient: 'from-purple-500 to-fuchsia-600',
    buildHtml: (profile, today) => [
      '<h2 style="text-align: center"><span style="color: #0f172a">گزارش عملکرد دوره ...........................</span></h2>',
      `<p style="text-align: right"><strong>تهیه‌کننده:</strong> ${escapeHtml(profile?.fullName || '...........................')} &nbsp;|&nbsp; <strong>تاریخ:</strong> ${today}</p>`,
      '<hr>',
      '<h3><span style="color: #2563eb">۱. خلاصه اقدامات انجام‌شده</span></h3>',
      '<ul><li>.....................................................................</li><li>.....................................................................</li></ul>',
      '<h3><span style="color: #2563eb">۲. وضعیت پروژه‌ها و وظایف</span></h3>',
      '<table><thead><tr><th>عنوان فعالیت</th><th>وضعیت</th><th>توضیحات</th></tr></thead><tbody><tr><td>...........................</td><td><span style="color: #16a34a">تکمیل‌شده</span></td><td>...............</td></tr><tr><td>...........................</td><td><span style="color: #d97706">در حال انجام</span></td><td>...............</td></tr></tbody></table>',
      '<h3><span style="color: #2563eb">۳. پیشنهادها و برنامه‌های آتی</span></h3>',
      '<p style="text-align: justify">.......................................................................................................</p>',
      senderSignature(profile),
    ].join(''),
  },
  {
    id: 'blank',
    title: 'برگه سفید (آزاد)',
    subtitle: 'شروع از صفر با تمام ابزارهای ویرایشگر',
    badge: 'آزاد',
    gradient: 'from-teal-500 to-emerald-600',
    buildHtml: (_profile, _today) => '<p style="text-align: right"></p>',
  },
];
