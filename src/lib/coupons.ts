import type { Coupon, Prisma } from '@prisma/client';
import { z } from 'zod';
import { OrderValidationError } from '@/lib/order-error';
import type { CouponTerms } from '@/lib/pricing';
import { formatPrice } from '@/lib/utils';

type Tx = Prisma.TransactionClient;

export const normalizeCouponCode = (code: string) => code.trim().toUpperCase();

/** Busca el cupon y lanza OrderValidationError si no se puede usar en esta compra. */
export async function findUsableCoupon(
  db: Pick<Tx, 'coupon'>,
  code: string,
  subtotal: number
): Promise<CouponTerms & { id: string; maxUses: number | null }> {
  const coupon = await db.coupon.findUnique({ where: { code: normalizeCouponCode(code) } });
  const now = new Date();

  if (
    !coupon ||
    !coupon.isActive ||
    (coupon.startDate && coupon.startDate > now) ||
    (coupon.endDate && coupon.endDate < now)
  ) {
    throw new OrderValidationError('El cupon no existe o no esta vigente');
  }

  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw new OrderValidationError('El cupon ya alcanzo su limite de usos');
  }

  const discountValue = Number(coupon.discountValue);
  const minPurchase = coupon.minPurchase === null ? null : Number(coupon.minPurchase);

  if (minPurchase !== null && subtotal < minPurchase) {
    throw new OrderValidationError(
      `La compra minima para este cupon es ${formatPrice(minPurchase)}`
    );
  }

  return {
    id: coupon.id,
    code: coupon.code,
    discountType: coupon.discountType,
    discountValue,
    minPurchase,
    maxUses: coupon.maxUses,
  };
}

/** Cuenta un uso. Si dos compras compiten por el ultimo, solo una lo consigue. */
export async function redeemCoupon(tx: Tx, coupon: { id: string; maxUses: number | null }) {
  const { count } = await tx.coupon.updateMany({
    where: {
      id: coupon.id,
      isActive: true,
      ...(coupon.maxUses !== null && { usedCount: { lt: coupon.maxUses } }),
    },
    data: { usedCount: { increment: 1 } },
  });
  if (count !== 1) throw new OrderValidationError('El cupon ya alcanzo su limite de usos');
}

/** Ajusta los usos cuando un pedido se cancela (-1) o se reactiva (+1). */
export async function adjustCouponUse(tx: Tx, code: string, change: 1 | -1) {
  await tx.coupon.updateMany({
    where: { code, ...(change < 0 && { usedCount: { gt: 0 } }) },
    data: { usedCount: { increment: change } },
  });
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha invalida').nullable();

const couponFields = z.object({
  description: z.string().trim().max(200).nullable(),
  discountType: z.enum(['PERCENTAGE', 'FIXED']),
  discountValue: z.number().positive('El descuento debe ser mayor a cero').max(99_999_999),
  minPurchase: z.number().positive('La compra minima debe ser mayor a cero').max(99_999_999).nullable(),
  maxUses: z.number().int().positive('El limite debe ser mayor a cero').nullable(),
  isActive: z.boolean(),
  startDate: day,
  endDate: day,
});

// Un cupon nunca puede dejar la compra en cero: MercadoPago rechaza ese importe.
function checkTerms(data: z.infer<typeof couponFields>, ctx: z.RefinementCtx) {
  const fail = (path: string, message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });

  if (data.discountType === 'PERCENTAGE' && data.discountValue > 90) {
    fail('discountValue', 'El porcentaje no puede superar 90');
  }
  if (data.discountType === 'FIXED' && (data.minPurchase ?? 0) <= data.discountValue) {
    fail('minPurchase', 'Con monto fijo, la compra minima debe ser mayor al descuento');
  }
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    fail('endDate', 'La fecha de fin es anterior a la de inicio');
  }
}

export const updateCouponSchema = couponFields.superRefine(checkTerms);
export const createCouponSchema = couponFields
  .extend({
    code: z
      .string()
      .transform(normalizeCouponCode)
      .pipe(
        z
          .string()
          .regex(/^[A-Z0-9_-]{3,30}$/, 'El codigo lleva de 3 a 30 letras, numeros o guiones')
      ),
  })
  .superRefine(checkTerms);

/** Las fechas son dias completos en hora argentina. */
export function couponData(input: z.infer<typeof couponFields>) {
  return {
    ...input,
    startDate: input.startDate && new Date(`${input.startDate}T00:00:00.000-03:00`),
    endDate: input.endDate && new Date(`${input.endDate}T23:59:59.999-03:00`),
  };
}

const toDay = (date: Date | null) =>
  date && date.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

export function serializeCoupon(coupon: Coupon) {
  return {
    id: coupon.id,
    code: coupon.code,
    description: coupon.description,
    discountType: coupon.discountType,
    discountValue: Number(coupon.discountValue),
    minPurchase: coupon.minPurchase === null ? null : Number(coupon.minPurchase),
    maxUses: coupon.maxUses,
    usedCount: coupon.usedCount,
    isActive: coupon.isActive,
    startDate: toDay(coupon.startDate),
    endDate: toDay(coupon.endDate),
  };
}

export type SerializedCoupon = ReturnType<typeof serializeCoupon>;
