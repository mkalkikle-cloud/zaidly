import type { AccountType, StatusCategory, Subledger } from '@prisma/client';
import { DEFAULT_PRICING } from './shipping-rates';

/** System account keys used by the posting engine. */
export const ACC = {
  CASH_GROUP: 'CASH_GROUP',
  BANK_GROUP: 'BANK_GROUP',
  BOX_LYD: 'BOX_LYD',
  BOX_USD: 'BOX_USD',
  RECEIVABLE: 'RECEIVABLE',
  INVENTORY: 'INVENTORY',
  SUPPLIER_ADVANCES: 'SUPPLIER_ADVANCES',
  EMPLOYEE_ADVANCES: 'EMPLOYEE_ADVANCES',
  UNALLOCATED_SHIPPING: 'UNALLOCATED_SHIPPING',
  AP_AUCTION: 'AP_AUCTION',
  AP_SHIPPING: 'AP_SHIPPING',
  AP_CLEARANCE: 'AP_CLEARANCE',
  AP_TRANSPORT: 'AP_TRANSPORT',
  AP_OTHER: 'AP_OTHER',
  CUSTOMER_DEPOSITS: 'CUSTOMER_DEPOSITS',
  SALARIES_PAYABLE: 'SALARIES_PAYABLE',
  ACCRUED_CUSTOMS: 'ACCRUED_CUSTOMS',
  CAPITAL: 'CAPITAL',
  DRAWINGS: 'DRAWINGS',
  RETAINED_EARNINGS: 'RETAINED_EARNINGS',
  CURRENT_YEAR_PROFIT: 'CURRENT_YEAR_PROFIT',
  OPENING_EQUITY: 'OPENING_EQUITY',
  SALES: 'SALES',
  SALES_DISCOUNTS: 'SALES_DISCOUNTS',
  FINE_INCOME: 'FINE_INCOME',
  FX_GAIN: 'FX_GAIN',
  OTHER_INCOME: 'OTHER_INCOME',
  COGS: 'COGS',
  EXP_RENT: 'EXP_RENT',
  EXP_SALARIES: 'EXP_SALARIES',
  EXP_MARKETING: 'EXP_MARKETING',
  EXP_TRANSPORT: 'EXP_TRANSPORT',
  EXP_TELECOM: 'EXP_TELECOM',
  EXP_GOV_FEES: 'EXP_GOV_FEES',
  EXP_OTHER: 'EXP_OTHER',
  EXP_COMPANY_FINES: 'EXP_COMPANY_FINES',
  FX_LOSS: 'FX_LOSS',
  BANK_FEES: 'BANK_FEES',
  COMMISSIONS: 'COMMISSIONS',
  BONUSES: 'BONUSES',
} as const;
export type AccKey = (typeof ACC)[keyof typeof ACC];

export interface SeedAccount {
  code: string;
  nameAr: string;
  type: AccountType;
  parent?: string;
  postable?: boolean;
  subledger?: Subledger;
  key?: AccKey;
  contra?: boolean;
  currency?: 'USD' | 'LYD';
}

export const CHART_OF_ACCOUNTS: SeedAccount[] = [
  { code: '1', nameAr: 'الأصول', type: 'ASSET', postable: false },
  { code: '11', nameAr: 'الأصول المتداولة', type: 'ASSET', parent: '1', postable: false },
  { code: '1101', nameAr: 'الخزائن النقدية', type: 'ASSET', parent: '11', postable: false, key: ACC.CASH_GROUP },
  { code: '110101', nameAr: 'خزينة دينار', type: 'ASSET', parent: '1101', subledger: 'CASH_ACCOUNT', key: ACC.BOX_LYD, currency: 'LYD' },
  { code: '110102', nameAr: 'خزينة دولار', type: 'ASSET', parent: '1101', subledger: 'CASH_ACCOUNT', key: ACC.BOX_USD, currency: 'USD' },
  { code: '1102', nameAr: 'الحسابات المصرفية', type: 'ASSET', parent: '11', postable: false, key: ACC.BANK_GROUP },
  { code: '1103', nameAr: 'ذمم العملاء', type: 'ASSET', parent: '11', subledger: 'CUSTOMER', key: ACC.RECEIVABLE },
  { code: '1104', nameAr: 'مخزون السيارات', type: 'ASSET', parent: '11', subledger: 'ORDER', key: ACC.INVENTORY },
  { code: '1105', nameAr: 'دفعات مقدمة للموردين والمزادات', type: 'ASSET', parent: '11', subledger: 'SUPPLIER', key: ACC.SUPPLIER_ADVANCES },
  { code: '1106', nameAr: 'سلف الموظفين', type: 'ASSET', parent: '11', subledger: 'EMPLOYEE', key: ACC.EMPLOYEE_ADVANCES },
  { code: '1107', nameAr: 'تكاليف شحن وغرامات حاويات غير موزعة', type: 'ASSET', parent: '11', key: ACC.UNALLOCATED_SHIPPING },
  { code: '2', nameAr: 'الخصوم', type: 'LIABILITY', postable: false },
  { code: '21', nameAr: 'الموردون', type: 'LIABILITY', parent: '2', postable: false },
  { code: '2101', nameAr: 'دائنو المزادات', type: 'LIABILITY', parent: '21', subledger: 'SUPPLIER', key: ACC.AP_AUCTION },
  { code: '2102', nameAr: 'دائنو خطوط الملاحة', type: 'LIABILITY', parent: '21', subledger: 'SUPPLIER', key: ACC.AP_SHIPPING },
  { code: '2103', nameAr: 'دائنو المخلّصين الجمركيين', type: 'LIABILITY', parent: '21', subledger: 'SUPPLIER', key: ACC.AP_CLEARANCE },
  { code: '2104', nameAr: 'دائنو النقل والسحب', type: 'LIABILITY', parent: '21', subledger: 'SUPPLIER', key: ACC.AP_TRANSPORT },
  { code: '2105', nameAr: 'دائنون آخرون', type: 'LIABILITY', parent: '21', subledger: 'SUPPLIER', key: ACC.AP_OTHER },
  { code: '2201', nameAr: 'دفعات مقدمة من العملاء (عربون)', type: 'LIABILITY', parent: '2', subledger: 'CUSTOMER', key: ACC.CUSTOMER_DEPOSITS },
  { code: '2301', nameAr: 'رواتب ومستحقات موظفين', type: 'LIABILITY', parent: '2', subledger: 'EMPLOYEE', key: ACC.SALARIES_PAYABLE },
  { code: '2401', nameAr: 'جمارك مستحقة (تقديرية)', type: 'LIABILITY', parent: '2', subledger: 'ORDER', key: ACC.ACCRUED_CUSTOMS },
  { code: '3', nameAr: 'حقوق الملكية', type: 'EQUITY', postable: false },
  { code: '3101', nameAr: 'رأس مال المالك', type: 'EQUITY', parent: '3', key: ACC.CAPITAL },
  { code: '3102', nameAr: 'مسحوبات المالك', type: 'EQUITY', parent: '3', key: ACC.DRAWINGS, contra: true },
  { code: '3103', nameAr: 'أرباح مبقاة', type: 'EQUITY', parent: '3', key: ACC.RETAINED_EARNINGS },
  { code: '3104', nameAr: 'أرباح العام الحالي', type: 'EQUITY', parent: '3', key: ACC.CURRENT_YEAR_PROFIT },
  { code: '3105', nameAr: 'أرصدة افتتاحية', type: 'EQUITY', parent: '3', key: ACC.OPENING_EQUITY },
  { code: '4', nameAr: 'الإيرادات', type: 'REVENUE', postable: false },
  { code: '4101', nameAr: 'مبيعات السيارات', type: 'REVENUE', parent: '4', subledger: 'ORDER', key: ACC.SALES },
  { code: '4102', nameAr: 'خصومات المبيعات', type: 'REVENUE', parent: '4', subledger: 'ORDER', key: ACC.SALES_DISCOUNTS, contra: true },
  { code: '4103', nameAr: 'إيرادات غرامات العملاء', type: 'REVENUE', parent: '4', subledger: 'ORDER', key: ACC.FINE_INCOME },
  { code: '4104', nameAr: 'أرباح فروق العملة', type: 'REVENUE', parent: '4', key: ACC.FX_GAIN },
  { code: '4105', nameAr: 'إيرادات أخرى', type: 'REVENUE', parent: '4', key: ACC.OTHER_INCOME },
  { code: '5', nameAr: 'تكلفة المبيعات', type: 'COGS', postable: false },
  { code: '5101', nameAr: 'تكلفة السيارات المباعة', type: 'COGS', parent: '5', subledger: 'ORDER', key: ACC.COGS },
  { code: '6', nameAr: 'المصاريف', type: 'EXPENSE', postable: false },
  { code: '61', nameAr: 'المصاريف العامة', type: 'EXPENSE', parent: '6', postable: false },
  { code: '6101', nameAr: 'إيجار', type: 'EXPENSE', parent: '61', key: ACC.EXP_RENT },
  { code: '6102', nameAr: 'رواتب', type: 'EXPENSE', parent: '61', subledger: 'EMPLOYEE', key: ACC.EXP_SALARIES },
  { code: '6103', nameAr: 'تسويق وإعلان', type: 'EXPENSE', parent: '61', key: ACC.EXP_MARKETING },
  { code: '6104', nameAr: 'مواصلات', type: 'EXPENSE', parent: '61', key: ACC.EXP_TRANSPORT },
  { code: '6105', nameAr: 'اتصالات وإنترنت', type: 'EXPENSE', parent: '61', key: ACC.EXP_TELECOM },
  { code: '6106', nameAr: 'رسوم حكومية وتراخيص', type: 'EXPENSE', parent: '61', key: ACC.EXP_GOV_FEES },
  { code: '6107', nameAr: 'مصاريف أخرى', type: 'EXPENSE', parent: '61', key: ACC.EXP_OTHER },
  { code: '62', nameAr: 'مصاريف أخرى وفروق', type: 'EXPENSE', parent: '6', postable: false },
  { code: '6201', nameAr: 'غرامات على الشركة', type: 'EXPENSE', parent: '62', key: ACC.EXP_COMPANY_FINES },
  { code: '6202', nameAr: 'خسائر فروق العملة', type: 'EXPENSE', parent: '62', key: ACC.FX_LOSS },
  { code: '6203', nameAr: 'رسوم بنكية وتحويل', type: 'EXPENSE', parent: '62', key: ACC.BANK_FEES },
  { code: '6204', nameAr: 'عمولات المبيعات', type: 'EXPENSE', parent: '62', subledger: 'EMPLOYEE', key: ACC.COMMISSIONS },
  { code: '6205', nameAr: 'مكافآت الموظفين', type: 'EXPENSE', parent: '62', subledger: 'EMPLOYEE', key: ACC.BONUSES },
];

export interface SeedStatus {
  nameAr: string;
  category: StatusCategory;
  systemKey: string;
}
export const CAR_STATUSES: SeedStatus[] = [
  { nameAr: 'تم الشراء - بانتظار الدفع', category: 'PRE_SHIPPING', systemKey: 'AWAITING_AUCTION_PAYMENT' },
  { nameAr: 'تم الدفع للمزاد', category: 'PRE_SHIPPING', systemKey: 'AUCTION_PAID' },
  { nameAr: 'بانتظار الاستلام من الساحة', category: 'PRE_SHIPPING', systemKey: 'AWAITING_PICKUP' },
  { nameAr: 'سحب داخلي في أمريكا', category: 'PRE_SHIPPING', systemKey: 'US_TOWING' },
  { nameAr: 'في ساحة التجميع (في مكانها)', category: 'PRE_SHIPPING', systemKey: 'AT_CONSOLIDATION_YARD' },
  { nameAr: 'تم التحميل في الحاوية', category: 'LOADED', systemKey: 'LOADED' },
  { nameAr: 'في الطريق إلى ليبيا', category: 'IN_TRANSIT', systemKey: 'IN_TRANSIT' },
  { nameAr: 'وصلت الميناء', category: 'ARRIVED', systemKey: 'ARRIVED_PORT' },
  { nameAr: 'تخليص جمركي', category: 'ARRIVED', systemKey: 'CUSTOMS_CLEARANCE' },
  { nameAr: 'شحن داخلي', category: 'DOMESTIC', systemKey: 'DOMESTIC_SHIPPING' },
  { nameAr: 'جاهزة للتسليم', category: 'READY', systemKey: 'READY' },
  { nameAr: 'تم الاستلام', category: 'DELIVERED', systemKey: 'DELIVERED' },
  { nameAr: 'ملغاة / مرتجعة', category: 'CANCELLED', systemKey: 'CANCELLED' },
];

export const CATEGORY_TABS: Array<{ category: StatusCategory | 'ALL'; labelAr: string }> = [
  { category: 'PRE_SHIPPING', labelAr: 'قبل الشحن' },
  { category: 'LOADED', labelAr: 'تم التحميل' },
  { category: 'IN_TRANSIT', labelAr: 'في الطريق إلى ليبيا' },
  { category: 'ARRIVED', labelAr: 'وصلت' },
  { category: 'DOMESTIC', labelAr: 'شحن داخلي' },
  { category: 'READY', labelAr: 'جاهزة للتسليم' },
  { category: 'DELIVERED', labelAr: 'تم الاستلام' },
  { category: 'CANCELLED', labelAr: 'ملغاة / مرتجعة' },
  { category: 'ALL', labelAr: 'الكل' },
];

/** Container statuses with their default car-status cascade target (§7.2 of the report). */
export const CONTAINER_STATUSES: Array<{ labelAr: string; code: string; cascadeTo: string | null }> = [
  { labelAr: 'محجوزة', code: 'BOOKED', cascadeTo: null },
  { labelAr: 'تم التحميل', code: 'LOADED', cascadeTo: 'LOADED' },
  { labelAr: 'في البحر', code: 'AT_SEA', cascadeTo: 'IN_TRANSIT' },
  { labelAr: 'وصلت', code: 'ARRIVED', cascadeTo: 'ARRIVED_PORT' },
  { labelAr: 'تم التفريغ', code: 'UNLOADED', cascadeTo: 'ARRIVED_PORT' },
];

export const LIST_TYPES = {
  AUCTION: 'AUCTION',
  MAKE: 'MAKE',
  MODEL: 'MODEL',
  DAMAGE_TYPE: 'DAMAGE_TYPE',
  PORT_LOADING: 'PORT_LOADING',
  PORT_ARRIVAL: 'PORT_ARRIVAL',
  PAYMENT_METHOD: 'PAYMENT_METHOD',
  EXPENSE_CATEGORY: 'EXPENSE_CATEGORY',
  CONTAINER_STATUS: 'CONTAINER_STATUS',
  FINE_TYPE: 'FINE_TYPE',
  CITY: 'CITY',
} as const;
export type ListType = (typeof LIST_TYPES)[keyof typeof LIST_TYPES];

export const LIST_LABEL_AR: Record<ListType, string> = {
  AUCTION: 'المزادات', MAKE: 'الماركات', MODEL: 'الموديلات', DAMAGE_TYPE: 'أنواع الضرر', PORT_LOADING: 'موانئ التحميل (أمريكا)',
  PORT_ARRIVAL: 'موانئ الوصول (ليبيا)', PAYMENT_METHOD: 'طرق الدفع', EXPENSE_CATEGORY: 'بنود المصاريف',
  CONTAINER_STATUS: 'حالات الحاوية', FINE_TYPE: 'أنواع الغرامات', CITY: 'المدن',
};

export const SEED_LISTS: Record<Exclude<ListType, 'MODEL' | 'CONTAINER_STATUS'>, Array<{ labelAr: string; code?: string; gl?: AccKey }>> = {
  AUCTION: [{ labelAr: 'Copart', code: 'COPART' }, { labelAr: 'IAA', code: 'IAA' }],
  MAKE: ['Toyota', 'Honda', 'Nissan', 'Hyundai', 'Kia', 'Ford', 'Chevrolet', 'GMC', 'Dodge', 'Jeep', 'Ram', 'Chrysler',
    'Mercedes-Benz', 'BMW', 'Audi', 'Volkswagen', 'Lexus', 'Infiniti', 'Mazda', 'Mitsubishi', 'Subaru', 'Tesla',
    'Cadillac', 'Lincoln', 'Land Rover', 'Porsche', 'Volvo', 'Acura', 'Genesis', 'Buick'].map((labelAr) => ({ labelAr })),
  DAMAGE_TYPE: ['Front End', 'Rear End', 'Side', 'Hail', 'Flood', 'Mechanical', 'Normal Wear', 'Burn', 'All Over', 'Vandalism'].map(
    (labelAr) => ({ labelAr }),
  ),
  PORT_LOADING: ['Houston TX', 'New Jersey NJ', 'Savannah GA', 'Baltimore MD', 'Miami FL', 'Los Angeles CA'].map((labelAr) => ({ labelAr })),
  PORT_ARRIVAL: ['طرابلس', 'مصراتة', 'الخمس', 'بنغازي'].map((labelAr) => ({ labelAr })),
  PAYMENT_METHOD: ['نقدي', 'تحويل بنكي', 'حوالة / صرافة', 'شيك'].map((labelAr) => ({ labelAr })),
  EXPENSE_CATEGORY: [
    { labelAr: 'إيجار', gl: ACC.EXP_RENT },
    { labelAr: 'رواتب', gl: ACC.EXP_SALARIES },
    { labelAr: 'تسويق وإعلان', gl: ACC.EXP_MARKETING },
    { labelAr: 'مواصلات', gl: ACC.EXP_TRANSPORT },
    { labelAr: 'اتصالات وإنترنت', gl: ACC.EXP_TELECOM },
    { labelAr: 'رسوم حكومية وتراخيص', gl: ACC.EXP_GOV_FEES },
    { labelAr: 'أخرى', gl: ACC.EXP_OTHER },
  ],
  FINE_TYPE: [
    { labelAr: 'غرامة تأخير دفع المزاد', code: 'AUCTION_LATE' },
    { labelAr: 'رسوم تخزين المزاد', code: 'AUCTION_STORAGE' },
    { labelAr: 'تخزين ساحة التجميع', code: 'YARD_STORAGE' },
    { labelAr: 'أرضيات / تخزين الميناء', code: 'PORT_DEMURRAGE' },
    { labelAr: 'غرامة جمركية', code: 'CUSTOMS_FINE' },
    { labelAr: 'غرامة تأخير سداد العميل', code: 'CUSTOMER_LATE' },
    { labelAr: 'أخرى', code: 'OTHER' },
  ],
  CITY: ['طرابلس', 'مصراتة', 'بنغازي', 'الخمس', 'الزاوية', 'زليتن', 'صبراتة', 'غريان', 'سبها', 'سرت', 'البيضاء', 'طبرق',
    'درنة', 'أجدابيا', 'ترهونة', 'الزنتان', 'يفرن', 'نالوت', 'بني وليد', 'زوارة'].map((labelAr) => ({ labelAr })),
};

export const SEED_SUPPLIERS: Array<{ type: 'AUCTION' | 'SHIPPING_LINE'; name: string; auctionCode?: string }> = [
  { type: 'AUCTION', name: 'Copart', auctionCode: 'COPART' },
  { type: 'AUCTION', name: 'IAA', auctionCode: 'IAA' },
  { type: 'SHIPPING_LINE', name: 'Maersk' },
  { type: 'SHIPPING_LINE', name: 'MSC' },
  { type: 'SHIPPING_LINE', name: 'CMA CGM' },
  { type: 'SHIPPING_LINE', name: 'Hapag-Lloyd' },
  { type: 'SHIPPING_LINE', name: 'ONE' },
  { type: 'SHIPPING_LINE', name: 'Grimaldi' },
];

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  'rates.defaultLydPerUsd': '6.5',
  'customs.rate': '0.20',
  'auction.deadlineBusinessDays': 3,
  'sale.recognitionPoint': 'ON_CONFIRM',
  'alerts.etaDays': 14,
  'alerts.overdueBalanceDays': 30,
  'alerts.auctionDeadlineWarnDays': 1,
  'backup.schedule': { cron: '0 2 * * *', keepDaily: 30, keepMonthly: 12, offsite: false },
  'security.passwordMinLength': 10,
  'security.lockoutThreshold': 5,
  'security.lockoutMinutes': 15,
  'company.profile': {
    nameAr: 'زايدلي',
    nameEn: '+LY',
    address: 'طرابلس – بن عاشور – سوق المتلت',
    phones: ['0935644457', '0943077008'],
    whatsapp: '0935644457',
    footerText: 'شكراً لتعاملكم مع زايدلي',
    termsText: 'الأسعار بالعملة المتفق عليها. يُعتبر هذا المستند نافذاً بعد ختمه وتوقيعه.',
    email: 'zayedly218@gmail.com',
    logoFileId: null,
  },
  'website.pricing': DEFAULT_PRICING,
};
