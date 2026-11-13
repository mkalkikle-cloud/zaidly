import { z } from 'zod';

/** Arabic validation messages for every Zod schema in the app. */
z.setErrorMap((issue, ctx) => {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (issue.received === 'undefined' || issue.received === 'null') return { message: 'هذا الحقل مطلوب' };
      return { message: 'قيمة غير صالحة' };
    case z.ZodIssueCode.too_small:
      if (issue.type === 'string') return { message: issue.minimum === 1 ? 'هذا الحقل مطلوب' : `يجب ألا يقل عن ${issue.minimum} أحرف` };
      if (issue.type === 'number') return { message: `يجب ألا تقل القيمة عن ${issue.minimum}` };
      if (issue.type === 'array') return { message: `اختر ${issue.minimum} عنصر على الأقل` };
      return { message: 'القيمة صغيرة جداً' };
    case z.ZodIssueCode.too_big:
      if (issue.type === 'string') return { message: `يجب ألا يزيد عن ${issue.maximum} حرفاً` };
      return { message: `يجب ألا تزيد القيمة عن ${issue.maximum}` };
    case z.ZodIssueCode.invalid_enum_value:
      return { message: 'اختيار غير صالح' };
    case z.ZodIssueCode.invalid_string:
      return { message: 'صيغة غير صحيحة' };
    default:
      return { message: ctx.defaultError };
  }
});

export { z };
