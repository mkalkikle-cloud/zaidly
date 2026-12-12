export interface NavItem {
  href: string;
  label: string;
  icon: string;
  perm?: string; // MODULE:action
  cap?: string;
  admin?: boolean;
  group: string;
}

export const NAV: NavItem[] = [
  { href: '/dashboard', label: 'لوحة التحكم', icon: 'LayoutDashboard', group: 'main' },
  { href: '/orders', label: 'الطلبيات / السيارات', icon: 'Car', perm: 'ORDERS:view', group: 'ops' },
  { href: '/containers', label: 'الحاويات', icon: 'Container', perm: 'CONTAINERS:view', group: 'ops' },
  { href: '/customers', label: 'العملاء', icon: 'Users', perm: 'CUSTOMERS:view', group: 'ops' },
  { href: '/suppliers', label: 'الموردون', icon: 'Truck', perm: 'SUPPLIERS:view', group: 'ops' },
  { href: '/payments', label: 'المدفوعات', icon: 'Wallet', perm: 'PAYMENTS:view', group: 'money' },
  { href: '/discounts', label: 'الخصومات', icon: 'Percent', perm: 'DISCOUNTS:view', group: 'money' },
  { href: '/fines', label: 'الغرامات', icon: 'AlertTriangle', perm: 'FINES:view', group: 'money' },
  { href: '/expenses', label: 'المصاريف', icon: 'Receipt', perm: 'EXPENSES:view', group: 'money' },
  { href: '/treasury', label: 'الخزائن والمصارف', icon: 'Landmark', perm: 'TREASURY:view', group: 'money' },
  { href: '/employees', label: 'الموظفون والرواتب', icon: 'BadgeCheck', perm: 'EMPLOYEES:view', group: 'money' },
  { href: '/accounting', label: 'المحاسبة', icon: 'BookOpen', perm: 'ACCOUNTING:view', group: 'finance' },
  { href: '/reports', label: 'التقارير', icon: 'BarChart3', perm: 'REPORTS:view', group: 'finance' },
  { href: '/balance-sheet', label: 'الميزانية اللحظية', icon: 'Scale', cap: 'balance_sheet.view', group: 'finance' },
  { href: '/website/requests', label: 'طلبات الموقع', icon: 'Inbox', perm: 'WEBSITE:view', group: 'website' },
  { href: '/website/listings', label: 'سوق السيارات', icon: 'Store', perm: 'WEBSITE:view', group: 'website' },
  { href: '/website/pricing', label: 'أسعار الحاسبة', icon: 'Calculator', perm: 'WEBSITE:view', group: 'website' },
  { href: '/settings', label: 'الإعدادات', icon: 'Settings', perm: 'SETTINGS:view', group: 'admin' },
  { href: '/users', label: 'المستخدمون والأدوار', icon: 'UserCog', perm: 'USERS:view', group: 'admin' },
  { href: '/audit', label: 'سجل العمليات', icon: 'History', cap: 'audit.view_full', group: 'admin' },
  { href: '/recycle-bin', label: 'سلة المحذوفات', icon: 'Trash2', perm: 'RECYCLE_BIN:view', group: 'admin' },
  { href: '/backups', label: 'النسخ الاحتياطي', icon: 'DatabaseBackup', cap: 'backup.restore', group: 'admin' },
];

export const NAV_GROUPS: Record<string, string> = { main: '', ops: 'العمليات', money: 'المالية', finance: 'الحسابات', website: 'الموقع', admin: 'الإدارة' };
