import { PAYMENT_CONFIG } from '@/lib/constants';

/**
 * Calculo de descuentos. Lo comparten el servidor, que define lo que se cobra,
 * y el checkout, que lo muestra: asi no pueden dar distinto.
 */
export type OrderPaymentMethod = 'MERCADOPAGO' | 'TRANSFER' | 'CASH';

export interface CouponTerms {
  code: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  minPurchase: number | null;
}

const PAYMENT_DISCOUNT_PERCENT: Record<OrderPaymentMethod, number> = {
  MERCADOPAGO: 0,
  TRANSFER: PAYMENT_CONFIG.transferDiscount,
  CASH: PAYMENT_CONFIG.cashDiscount,
};

/** El cupon y el descuento por medio de pago no se suman: se aplica el mayor. */
export function resolveDiscount(
  subtotal: number,
  paymentMethod: OrderPaymentMethod | null,
  coupon: CouponTerms | null
): { discount: number; source: 'payment' | 'coupon' | null } {
  const paymentPercent = paymentMethod ? PAYMENT_DISCOUNT_PERCENT[paymentMethod] : 0;
  const paymentDiscount = Math.round(subtotal * (paymentPercent / 100));

  let couponDiscount = 0;
  if (coupon && subtotal >= (coupon.minPurchase ?? 0)) {
    couponDiscount =
      coupon.discountType === 'PERCENTAGE'
        ? Math.round(subtotal * (coupon.discountValue / 100))
        : coupon.discountValue;
  }

  if (couponDiscount > paymentDiscount) return { discount: couponDiscount, source: 'coupon' };
  return { discount: paymentDiscount, source: paymentDiscount > 0 ? 'payment' : null };
}
