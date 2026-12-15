import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { findUsableCoupon } from '@/lib/coupons';
import { OrderValidationError } from '@/lib/order-error';
import { rateLimit } from '@/lib/rate-limit';

const schema = z.object({
  code: z.string().trim().min(1).max(40),
  subtotal: z.number().nonnegative(),
});

/**
 * POST /api/coupons/validate
 * Solo para mostrar el descuento en el checkout: al crear el pedido se vuelve a
 * validar todo con los precios de la base.
 */
export async function POST(request: NextRequest) {
  try {
    const limited = rateLimit(request, {
      keyPrefix: 'coupons:validate',
      limit: 10,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const validation = schema.safeParse(await request.json().catch(() => null));
    if (!validation.success) {
      return NextResponse.json({ error: 'Ingresa un cupon' }, { status: 400 });
    }

    const { code, discountType, discountValue, minPurchase } = await findUsableCoupon(
      prisma,
      validation.data.code,
      validation.data.subtotal
    );
    return NextResponse.json({ coupon: { code, discountType, discountValue, minPurchase } });
  } catch (error) {
    if (error instanceof OrderValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error validando cupon:', error);
    return NextResponse.json({ error: 'Error al validar el cupon' }, { status: 500 });
  }
}
