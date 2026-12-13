export type PersianFontId =
  | 'vazirmatn'
  | 'sahel'
  | 'tahoma'
  | 'estedad'
  | 'gandom'
  | 'shabnam'
  | 'samim'
  | 'parastoo'
  | 'tanha'
  | 'markazi'
  | 'lalezar'
  | 'rubik'
  | 'nastaliq';

export interface PersianFont {
  id: PersianFontId;
  name: string;
  cssFamily: string;
  proOnly?: boolean;
}

export const persianFonts: PersianFont[] = [
  { id: 'vazirmatn', name: 'وزیرمتن', cssFamily: 'Vazirmatn' },
  { id: 'sahel', name: 'ساحل', cssFamily: 'Sahel' },
  { id: 'tahoma', name: 'تهوما', cssFamily: 'Tahoma, sans-serif' },
  { id: 'estedad', name: 'استعداد', cssFamily: 'Estedad', proOnly: true },
  { id: 'gandom', name: 'گندم', cssFamily: 'Gandom', proOnly: true },
  { id: 'shabnam', name: 'شبنم', cssFamily: 'Shabnam', proOnly: true },
  { id: 'samim', name: 'صمیم', cssFamily: 'Samim', proOnly: true },
  { id: 'parastoo', name: 'پرستو', cssFamily: 'Parastoo', proOnly: true },
  { id: 'tanha', name: 'تنها', cssFamily: 'Tanha', proOnly: true },
  { id: 'markazi', name: 'مرکزی (رسمی)', cssFamily: 'Markazi Text', proOnly: true },
  { id: 'lalezar', name: 'لاله‌زار (تیتر)', cssFamily: 'Lalezar', proOnly: true },
  { id: 'rubik', name: 'روبیک', cssFamily: 'Rubik', proOnly: true },
  { id: 'nastaliq', name: 'نستعلیق', cssFamily: 'Noto Nastaliq Urdu', proOnly: true },
];
