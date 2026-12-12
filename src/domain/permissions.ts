/** Permission vocabulary — single source of truth for server guards, UI and seed. */

export const MODULES = [
  'ORDERS', 'CONTAINERS', 'CUSTOMERS', 'PAYMENTS', 'EXPENSES', 'FINES', 'DISCOUNTS', 'SUPPLIERS',
  'TREASURY', 'EMPLOYEES', 'ACCOUNTING', 'REPORTS', 'SETTINGS', 'USERS', 'TRACKING',
  'BACKUPS', 'AUDIT', 'RECYCLE_BIN', 'WEBSITE',
] as const;
export type Module = (typeof MODULES)[number];

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'export', 'print', 'approve'] as const;
export type Action = (typeof ACTIONS)[number];

export const MODULE_LABEL_AR: Record<Module, string> = {
  ORDERS: 'الطلبيات / السيارات', CONTAINERS: 'الحاويات', CUSTOMERS: 'العملاء', PAYMENTS: 'المدفوعات',
  EXPENSES: 'المصاريف', FINES: 'الغرامات', DISCOUNTS: 'الخصومات', SUPPLIERS: 'الموردون',
  TREASURY: 'الخزائن والمصارف', EMPLOYEES: 'الموظفون', ACCOUNTING: 'المحاسبة', REPORTS: 'التقارير',
  SETTINGS: 'الإعدادات', USERS: 'المستخدمون والأدوار', TRACKING: 'رابط التتبع', BACKUPS: 'النسخ الاحتياطي',
  AUDIT: 'سجل العمليات', RECYCLE_BIN: 'سلة المحذوفات', WEBSITE: 'الموقع الإلكتروني وحسابات العملاء',
};
export const ACTION_LABEL_AR: Record<Action, string> = {
  view: 'عرض', create: 'إضافة', edit: 'تعديل', delete: 'حذف', export: 'تصدير', print: 'طباعة', approve: 'اعتماد',
};

export const FIELD_KEYS = [
  'cost.view', 'profit.view', 'supplier_price.view', 'balance.view', 'rate.edit', 'customs.override',
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
export const FIELD_LABEL_AR: Record<FieldKey, string> = {
  'cost.view': 'رؤية التكاليف', 'profit.view': 'رؤية الربح والهامش', 'supplier_price.view': 'رؤية أسعار الموردين',
  'balance.view': 'رؤية سعر البيع والمدفوع والمتبقي', 'rate.edit': 'تعديل سعر الصرف في المعاملة',
  'customs.override': 'إدخال الجمارك الفعلية / تجاوز التقدير',
};

/** Capabilities reserved to admins; grantable to others only by the Super Admin. */
export const ADMIN_CAPABILITIES = [
  'balance_sheet.view', 'date.change_any', 'delete.permanent', 'backup.restore', 'audit.view_full', 'period.edit_closed',
] as const;
export type AdminCapability = (typeof ADMIN_CAPABILITIES)[number];
export const CAPABILITY_LABEL_AR: Record<AdminCapability, string> = {
  'balance_sheet.view': 'الميزانية اللحظية والمركز المالي', 'date.change_any': 'تغيير تواريخ أي معاملة',
  'delete.permanent': 'الحذف النهائي', 'backup.restore': 'استرجاع نسخة احتياطية',
  'audit.view_full': 'عرض سجل العمليات كاملاً', 'period.edit_closed': 'إغلاق وإعادة فتح الفترات',
};

type Matrix = Partial<Record<Module, string>>; // letters: V C E D X P A
const L: Record<string, Action> = { V: 'view', C: 'create', E: 'edit', D: 'delete', X: 'export', P: 'print', A: 'approve' };
export function expand(m: Matrix): Array<{ module: Module; action: Action }> {
  const out: Array<{ module: Module; action: Action }> = [];
  for (const [mod, letters] of Object.entries(m)) for (const ch of letters ?? '') out.push({ module: mod as Module, action: L[ch]! });
  return out;
}

const ALL = 'VCEDXPA';
export interface DefaultRole {
  code: string; nameAr: string; isAdmin: boolean; discountLimitUsd: string;
  matrix: Matrix; fields: FieldKey[];
}
export const DEFAULT_ROLES: DefaultRole[] = [
  {
    code: 'ADMIN', nameAr: 'مدير', isAdmin: true, discountLimitUsd: '999999999',
    matrix: Object.fromEntries(MODULES.map((m) => [m, ALL])) as Matrix,
    fields: [...FIELD_KEYS],
  },
  {
    code: 'ACCOUNTANT', nameAr: 'محاسب', isAdmin: false, discountLimitUsd: '0',
    matrix: { ORDERS: 'VXP', CONTAINERS: 'VXP', CUSTOMERS: 'VCEXP', PAYMENTS: 'VCEXP', EXPENSES: 'VCEXP', FINES: 'VCEXP',
      DISCOUNTS: 'V', SUPPLIERS: 'VCEXP', TREASURY: 'VCEXP', EMPLOYEES: 'VCEXP', ACCOUNTING: 'VCEXP', REPORTS: 'VXP',
      SETTINGS: 'V', TRACKING: 'V' },
    fields: ['cost.view', 'profit.view', 'supplier_price.view', 'balance.view', 'rate.edit', 'customs.override'],
  },
  {
    code: 'SALES', nameAr: 'مبيعات', isAdmin: false, discountLimitUsd: '200',
    matrix: { ORDERS: 'VCEP', CONTAINERS: 'V', CUSTOMERS: 'VCEP', PAYMENTS: 'VCP', FINES: 'V', DISCOUNTS: 'VC', TRACKING: 'VP', WEBSITE: 'VE' },
    fields: ['balance.view'],
  },
  {
    code: 'DATA_ENTRY', nameAr: 'إدخال بيانات', isAdmin: false, discountLimitUsd: '0',
    matrix: { ORDERS: 'VCE', CONTAINERS: 'VCE', CUSTOMERS: 'VCE', EXPENSES: 'VC', FINES: 'VC', SUPPLIERS: 'V', TRACKING: 'V' },
    fields: ['cost.view', 'supplier_price.view'],
  },
  {
    code: 'LOGISTICS', nameAr: 'لوجستيات وشحن', isAdmin: false, discountLimitUsd: '0',
    matrix: { ORDERS: 'VEP', CONTAINERS: 'VCEXP', CUSTOMERS: 'V', FINES: 'VC', SUPPLIERS: 'V', REPORTS: 'V', TRACKING: 'VP' },
    fields: [],
  },
  {
    code: 'VIEWER', nameAr: 'مشاهد', isAdmin: false, discountLimitUsd: '0',
    matrix: { ORDERS: 'V', CONTAINERS: 'V', CUSTOMERS: 'V', FINES: 'V', REPORTS: 'V', TRACKING: 'V' },
    fields: [],
  },
];
