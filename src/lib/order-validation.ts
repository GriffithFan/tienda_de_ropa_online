import prisma from '@/lib/prisma';
import { MAX_CART_QUANTITY } from '@/lib/constants';
import { findShippingMethod, shippingCostFor } from '@/lib/shipping';
import { findUsableCoupon } from '@/lib/coupons';
import { OrderValidationError } from '@/lib/order-error';
import { resolveDiscount, type OrderPaymentMethod } from '@/lib/pricing';

export { OrderValidationError };
export type { OrderPaymentMethod };

type PrismaClientLike = Pick<typeof prisma, 'product' | 'coupon'>;

export interface OrderCustomerInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dni: string;
}

export interface OrderShippingInput {
  method: string;
  address?: {
    street: string;
    number: string;
    floor?: string;
    apartment?: string;
    city: string;
    province: string;
    postalCode: string;
  };
}

export interface OrderItemInput {
  productId: string;
  quantity: number;
  size: string;
  color: string;
}

export interface ValidatedOrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  size: string;
  color: string;
  image?: string;
  stockSource: 'size' | 'product';
}

export interface OrderOptions {
  /** Metodo de envio elegido y la direccion, si el metodo la necesita */
  shipping: { method: string; address?: unknown };
  couponCode?: string;
}

export async function validateAndPriceOrder(
  db: PrismaClientLike,
  items: OrderItemInput[],
  paymentMethod: OrderPaymentMethod,
  { shipping, couponCode }: OrderOptions
) {
  if (!items.length) {
    throw new OrderValidationError('El carrito esta vacio');
  }

  const shippingMethod = findShippingMethod(shipping.method);
  if (!shippingMethod) {
    throw new OrderValidationError('Metodo de envio invalido');
  }
  if (shippingMethod.requiresAddress && !shipping.address) {
    throw new OrderValidationError('Falta la direccion de envio');
  }
  // El efectivo se paga en mano al retirar; un envio a domicilio no tiene quien lo cobre
  if (paymentMethod === 'CASH' && shippingMethod.requiresAddress) {
    throw new OrderValidationError('El pago en efectivo es solo para retiro en el local');
  }

  const normalizedItems = items.map((item) => ({
    productId: item.productId,
    quantity: Math.trunc(Number(item.quantity)),
    size: item.size?.trim() || 'Unico',
    color: item.color?.trim() || 'Default',
  }));

  for (const item of normalizedItems) {
    if (!item.productId || item.quantity < 1 || item.quantity > MAX_CART_QUANTITY) {
      throw new OrderValidationError('Cantidad invalida en el carrito');
    }
  }

  const uniqueIds = Array.from(new Set(normalizedItems.map((item) => item.productId)));
  const products = await db.product.findMany({
    where: {
      id: { in: uniqueIds },
      isActive: true,
    },
    include: {
      images: { orderBy: { order: 'asc' }, take: 1 },
      sizes: true,
    },
  });

  const productMap = new Map(products.map((product) => [product.id, product]));

  const validatedItems: ValidatedOrderItem[] = normalizedItems.map((item) => {
    const product = productMap.get(item.productId);

    if (!product) {
      throw new OrderValidationError('Uno de los productos ya no esta disponible');
    }

    const sizeStock = product.sizes.find((size) => size.size === item.size);
    const availableStock = sizeStock ? sizeStock.stock : product.stock;

    if (availableStock < item.quantity) {
      throw new OrderValidationError(`Stock insuficiente para ${product.name}`);
    }

    return {
      productId: product.id,
      name: product.name,
      price: Number(product.price),
      quantity: item.quantity,
      size: item.size,
      color: item.color,
      image: product.images[0]?.url,
      stockSource: sizeStock ? 'size' : 'product',
    };
  });

  const subtotal = validatedItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  const shippingCost = shippingCostFor(shippingMethod, subtotal);
  const coupon = couponCode ? await findUsableCoupon(db, couponCode, subtotal) : null;
  const { discount, source } = resolveDiscount(subtotal, paymentMethod, coupon);
  const total = subtotal + shippingCost - discount;

  return {
    items: validatedItems,
    subtotal,
    shippingCost,
    discount,
    total,
    // null si el descuento por medio de pago era mejor: ahi el cupon no se gasta.
    coupon: source === 'coupon' ? coupon : null,
  };
}

export function createOrderNumber(suffix?: string) {
  const base = `KURO-${Date.now().toString(36).toUpperCase()}`;
  return suffix ? `${base}-${suffix}` : base;
}