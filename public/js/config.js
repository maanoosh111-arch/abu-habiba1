// Static brand configuration for the storefront.
export const CONFIG = {
  storeName: 'ابو حبيبة - للمشويات',
  shortName: 'ابو حبيبة',
  tagline: 'مشويات طازجة • طعم الأصالة على الفحم',
  currency: 'ج.م',
  logo: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1797431281/929644035_1097474529922587_536819366780547560_n-Photoroom_begrbh.png',
  hero: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1797431311/932867973_1156977190532221_3234135151464272192_n_klxs7s.jpg',
  whatsappIcon: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1793917546/whatsapp-logo_kv0gdr.png',
  payments: {
    vodafone: { label: 'فودافون كاش', logo: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1793911571/Vodafone-Cash_xuedki.png', electronic: true },
    instapay: { label: 'انستا باي', logo: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1793911571/Instapay_jnzamu.png', electronic: true },
    orange: { label: 'أورنج كاش', logo: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1793911571/Orange-Cash_fn9kac.png', electronic: true },
    etisalat: { label: 'اتصالات كاش', logo: 'https://res.cloudinary.com/h74mxqsb/image/upload/v1793911571/Etisalat-Cash_vjact8.png', electronic: true },
    cod: { label: 'الدفع عند الاستلام', logo: '', electronic: false },
  },
  countryCode: '20',
};

export const STATUS_LABELS = {
  pending: 'قيد الانتظار',
  in_progress: 'جاري التحضير',
  finished: 'تم التنفيذ',
  rejected: 'مرفوض',
};
