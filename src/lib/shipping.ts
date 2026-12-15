import { SHIPPING_CONFIG } from '@/lib/constants';

/**
 * Costo de envio, el mismo para el resumen del checkout y para lo que cobra
 * el servidor. Sale de la tabla SHIPPING_CONFIG.methods.
 */

export type ShippingMethod = (typeof SHIPPING_CONFIG.methods)[number];

export function findShippingMethod(id: string | null | undefined): ShippingMethod | undefined {
  return SHIPPING_CONFIG.methods.find((method) => method.id === id);
}

/** Pasando el minimo, todos los envios son gratis. */
export function shippingCostFor(method: ShippingMethod, subtotal: number): number {
  return subtotal >= SHIPPING_CONFIG.freeShippingThreshold ? 0 : method.price;
}
