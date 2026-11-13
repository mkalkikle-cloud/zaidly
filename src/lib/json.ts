import { Decimal } from 'decimal.js';

/** JSON replacer: Decimal → string, BigInt → string, Date → ISO. */
export function jsonReplacer(_k: string, v: unknown): unknown {
  if (typeof v === 'bigint') return v.toString();
  if (v && typeof v === 'object' && Decimal.isDecimal(v)) return (v as Decimal).toString();
  return v;
}

export function toJson(v: unknown): string {
  return JSON.stringify(v, jsonReplacer);
}

/** Type of a value after JSON serialization (Date/Decimal/bigint → string). */
export type Serialized<T> = T extends Date
  ? string
  : T extends bigint
    ? string
    : T extends { toFixed(dp?: number): string; d: unknown }
      ? string
      : T extends Array<infer U>
        ? Array<Serialized<U>>
        : T extends object
          ? { [K in keyof T]: Serialized<T[K]> }
          : T;

/** Deep-convert to plain JSON-safe values (for passing Prisma results to client components). */
export function plain<T>(v: T): Serialized<T> {
  return JSON.parse(toJson(v)) as Serialized<T>;
}
