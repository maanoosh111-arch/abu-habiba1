// Country -> governorate/city/province -> IANA timezone mapping.
const z = (name, tz) => ({ name, tz });
export const COUNTRIES = [
  { code: 'EG', name: 'مصر', label: 'المحافظة', zones: [z('القاهرة', 'Africa/Cairo'), z('الجيزة', 'Africa/Cairo'), z('الإسكندرية', 'Africa/Cairo'), z('القليوبية', 'Africa/Cairo'), z('الدقهلية', 'Africa/Cairo'), z('الشرقية', 'Africa/Cairo'), z('الغربية', 'Africa/Cairo'), z('المنوفية', 'Africa/Cairo'), z('البحيرة', 'Africa/Cairo'), z('بورسعيد', 'Africa/Cairo'), z('السويس', 'Africa/Cairo'), z('الإسماعيلية', 'Africa/Cairo'), z('أسيوط', 'Africa/Cairo'), z('سوهاج', 'Africa/Cairo'), z('المنيا', 'Africa/Cairo'), z('الأقصر', 'Africa/Cairo'), z('أسوان', 'Africa/Cairo'), z('جنوب سيناء', 'Africa/Cairo'), z('البحر الأحمر', 'Africa/Cairo')] },
  { code: 'SA', name: 'السعودية', label: 'المنطقة', zones: [z('الرياض', 'Asia/Riyadh'), z('جدة', 'Asia/Riyadh'), z('مكة المكرمة', 'Asia/Riyadh'), z('المدينة المنورة', 'Asia/Riyadh'), z('الدمام', 'Asia/Riyadh'), z('أبها', 'Asia/Riyadh')] },
  { code: 'AE', name: 'الإمارات', label: 'الإمارة', zones: [z('دبي', 'Asia/Dubai'), z('أبوظبي', 'Asia/Dubai'), z('الشارقة', 'Asia/Dubai'), z('عجمان', 'Asia/Dubai')] },
  { code: 'KW', name: 'الكويت', label: 'المحافظة', zones: [z('مدينة الكويت', 'Asia/Kuwait'), z('حولي', 'Asia/Kuwait'), z('الأحمدي', 'Asia/Kuwait')] },
  { code: 'QA', name: 'قطر', label: 'المدينة', zones: [z('الدوحة', 'Asia/Qatar'), z('الريان', 'Asia/Qatar')] },
  { code: 'BH', name: 'البحرين', label: 'المحافظة', zones: [z('المنامة', 'Asia/Bahrain'), z('المحرق', 'Asia/Bahrain')] },
  { code: 'OM', name: 'عُمان', label: 'المحافظة', zones: [z('مسقط', 'Asia/Muscat'), z('صلالة', 'Asia/Muscat')] },
  { code: 'JO', name: 'الأردن', label: 'المحافظة', zones: [z('عمّان', 'Asia/Amman'), z('إربد', 'Asia/Amman'), z('العقبة', 'Asia/Amman')] },
  { code: 'LB', name: 'لبنان', label: 'المحافظة', zones: [z('بيروت', 'Asia/Beirut'), z('طرابلس', 'Asia/Beirut')] },
  { code: 'SY', name: 'سوريا', label: 'المحافظة', zones: [z('دمشق', 'Asia/Damascus'), z('حلب', 'Asia/Damascus')] },
  { code: 'IQ', name: 'العراق', label: 'المحافظة', zones: [z('بغداد', 'Asia/Baghdad'), z('البصرة', 'Asia/Baghdad'), z('أربيل', 'Asia/Baghdad')] },
  { code: 'YE', name: 'اليمن', label: 'المحافظة', zones: [z('صنعاء', 'Asia/Aden'), z('عدن', 'Asia/Aden')] },
  { code: 'PS', name: 'فلسطين', label: 'المحافظة', zones: [z('القدس', 'Asia/Hebron'), z('غزة', 'Asia/Gaza'), z('رام الله', 'Asia/Hebron')] },
  { code: 'LY', name: 'ليبيا', label: 'المدينة', zones: [z('طرابلس', 'Africa/Tripoli'), z('بنغازي', 'Africa/Tripoli')] },
  { code: 'TN', name: 'تونس', label: 'الولاية', zones: [z('تونس', 'Africa/Tunis'), z('صفاقس', 'Africa/Tunis')] },
  { code: 'DZ', name: 'الجزائر', label: 'الولاية', zones: [z('الجزائر', 'Africa/Algiers'), z('وهران', 'Africa/Algiers')] },
  { code: 'MA', name: 'المغرب', label: 'المدينة', zones: [z('الدار البيضاء', 'Africa/Casablanca'), z('الرباط', 'Africa/Casablanca'), z('مراكش', 'Africa/Casablanca')] },
  { code: 'SD', name: 'السودان', label: 'الولاية', zones: [z('الخرطوم', 'Africa/Khartoum')] },
  { code: 'TR', name: 'تركيا', label: 'المدينة', zones: [z('إسطنبول', 'Europe/Istanbul'), z('أنقرة', 'Europe/Istanbul')] },
  { code: 'US', name: 'الولايات المتحدة', label: 'الولاية / المنطقة', zones: [z('نيويورك (الشرقي)', 'America/New_York'), z('شيكاغو (الأوسط)', 'America/Chicago'), z('دنفر (الجبلي)', 'America/Denver'), z('لوس أنجلوس (الهادئ)', 'America/Los_Angeles'), z('ألاسكا', 'America/Anchorage'), z('هاواي', 'Pacific/Honolulu')] },
  { code: 'CA', name: 'كندا', label: 'المقاطعة', zones: [z('أونتاريو (تورنتو)', 'America/Toronto'), z('كولومبيا البريطانية (فانكوفر)', 'America/Vancouver'), z('ألبرتا (إدمنتون)', 'America/Edmonton'), z('مانيتوبا (وينيبيغ)', 'America/Winnipeg'), z('نوفا سكوشا (هاليفاكس)', 'America/Halifax'), z('نيوفاوندلاند', 'America/St_Johns')] },
  { code: 'GB', name: 'المملكة المتحدة', label: 'المدينة', zones: [z('لندن', 'Europe/London')] },
  { code: 'FR', name: 'فرنسا', label: 'المدينة', zones: [z('باريس', 'Europe/Paris')] },
  { code: 'DE', name: 'ألمانيا', label: 'المدينة', zones: [z('برلين', 'Europe/Berlin')] },
  { code: 'ES', name: 'إسبانيا', label: 'المنطقة', zones: [z('مدريد', 'Europe/Madrid'), z('جزر الكناري', 'Atlantic/Canary')] },
  { code: 'IT', name: 'إيطاليا', label: 'المدينة', zones: [z('روما', 'Europe/Rome')] },
  { code: 'NL', name: 'هولندا', label: 'المدينة', zones: [z('أمستردام', 'Europe/Amsterdam')] },
  { code: 'RU', name: 'روسيا', label: 'المنطقة', zones: [z('كالينينغراد', 'Europe/Kaliningrad'), z('موسكو', 'Europe/Moscow'), z('يكاترينبورغ', 'Asia/Yekaterinburg'), z('نوفوسيبيرسك', 'Asia/Novosibirsk'), z('فلاديفوستوك', 'Asia/Vladivostok')] },
  { code: 'AU', name: 'أستراليا', label: 'الولاية', zones: [z('نيو ساوث ويلز (سيدني)', 'Australia/Sydney'), z('فيكتوريا (ملبورن)', 'Australia/Melbourne'), z('كوينزلاند (بريزبن)', 'Australia/Brisbane'), z('جنوب أستراليا (أديليد)', 'Australia/Adelaide'), z('غرب أستراليا (بيرث)', 'Australia/Perth'), z('الإقليم الشمالي (داروين)', 'Australia/Darwin')] },
  { code: 'ID', name: 'إندونيسيا', label: 'المنطقة', zones: [z('جاكرتا (غرب)', 'Asia/Jakarta'), z('ماكاسار (وسط)', 'Asia/Makassar'), z('جايابورا (شرق)', 'Asia/Jayapura')] },
  { code: 'BR', name: 'البرازيل', label: 'الولاية / المنطقة', zones: [z('ساو باولو', 'America/Sao_Paulo'), z('فورتاليزا', 'America/Fortaleza'), z('ماناوس', 'America/Manaus'), z('ريو برانكو', 'America/Rio_Branco')] },
  { code: 'IN', name: 'الهند', label: 'المدينة', zones: [z('نيودلهي', 'Asia/Kolkata'), z('مومباي', 'Asia/Kolkata')] },
  { code: 'PK', name: 'باكستان', label: 'المدينة', zones: [z('كراتشي', 'Asia/Karachi'), z('إسلام آباد', 'Asia/Karachi')] },
  { code: 'MY', name: 'ماليزيا', label: 'المدينة', zones: [z('كوالالمبور', 'Asia/Kuala_Lumpur')] },
  { code: 'CN', name: 'الصين', label: 'المدينة', zones: [z('بكين', 'Asia/Shanghai'), z('شنغهاي', 'Asia/Shanghai')] },
  { code: 'JP', name: 'اليابان', label: 'المدينة', zones: [z('طوكيو', 'Asia/Tokyo')] },
  { code: 'ZA', name: 'جنوب أفريقيا', label: 'المدينة', zones: [z('جوهانسبرغ', 'Africa/Johannesburg'), z('كيب تاون', 'Africa/Johannesburg')] },
  { code: 'NG', name: 'نيجيريا', label: 'المدينة', zones: [z('لاغوس', 'Africa/Lagos')] },
];

export function findByTz(tz) {
  for (const c of COUNTRIES) { const zone = c.zones.find((x) => x.tz === tz); if (zone) return { country: c, zone }; }
  return null;
}
export function clockIn(tz) {
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date()); } catch { return '--:--:--'; }
}
