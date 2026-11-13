/** Application error carrying an Arabic, user-facing message. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly messageAr: string,
    public readonly status: number = 400,
    public readonly details?: unknown,
  ) {
    super(`${code}: ${messageAr}`);
  }
}

export const Errors = {
  unauthenticated: () => new AppError('UNAUTHENTICATED', 'يجب تسجيل الدخول أولاً.', 401),
  forbidden: (what = 'هذا الإجراء') => new AppError('FORBIDDEN', `ليست لديك صلاحية لـ ${what}.`, 403),
  notFound: (what = 'السجل') => new AppError('NOT_FOUND', `${what} غير موجود.`, 404),
  conflict: () =>
    new AppError(
      'VERSION_CONFLICT',
      'تم تعديل هذا السجل من مستخدم آخر بعد أن فتحته. أعد تحميل الصفحة لرؤية التعديلات الأخيرة ثم أعد إدخال تغييراتك.',
      409,
    ),
  validation: (msg: string, details?: unknown) => new AppError('VALIDATION', msg, 422, details),
  periodClosed: (d: string) =>
    new AppError('PERIOD_CLOSED', `الفترة المحاسبية التي تشمل التاريخ ${d} مغلقة. يجب على المدير إعادة فتحها أولاً.`, 409),
  rateLimited: () => new AppError('RATE_LIMITED', 'محاولات كثيرة. يرجى الانتظار قليلاً ثم المحاولة مجدداً.', 429),
};

export function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'P2002';
}
