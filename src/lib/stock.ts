import type { OrderStatus, Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { adjustCouponUse } from '@/lib/coupons';
import { OrderValidationError } from '@/lib/order-error';

/**
 * Regla unica: un pedido retiene su stock, y el uso de su cupon, salvo que este
 * CANCELLED o REFUNDED.
 *
 * Entrar o salir de esos estados mueve el stock en la misma transaccion que
 * cambia el estado. El cambio es un updateMany condicionado al estado anterior:
 * si dos procesos compiten, solo uno lo consigue y el stock se mueve una vez.
 */
const RELEASED_STATUSES: OrderStatus[] = ['CANCELLED', 'REFUNDED'];

type Tx = Prisma.TransactionClient;

interface StockItem {
  productId: string;
  name: string;
  size: string;
  quantity: number;
  stockSource?: 'size' | 'product';
}

export function isReleasedStatus(status: OrderStatus) {
  return RELEASED_STATUSES.includes(status);
}

// Siempre en el mismo orden, para que dos transacciones no se bloqueen entre si.
function inLockOrder<T extends StockItem>(items: T[]) {
  return [...items].sort((a, b) =>
    `${a.productId}|${a.size}`.localeCompare(`${b.productId}|${b.size}`)
  );
}

async function adjustOrderCoupon(tx: Tx, id: string, change: 1 | -1) {
  const order = await tx.order.findUnique({ where: { id }, select: { couponCode: true } });
  if (order?.couponCode) await adjustCouponUse(tx, order.couponCode, change);
}

/** Descuenta el stock de los items. Lanza OrderValidationError si no alcanza. */
export async function reserveStock(tx: Tx, items: StockItem[]) {
  for (const item of inLockOrder(items)) {
    const { productId, size, quantity } = item;
    const usesSizeStock = item.stockSource
      ? item.stockSource === 'size'
      : (await tx.productSize.count({ where: { productId, size } })) > 0;

    const productUpdate = await tx.product.updateMany({
      where: { id: productId, stock: { gte: quantity } },
      data: { stock: { decrement: quantity } },
    });

    if (productUpdate.count !== 1) {
      throw new OrderValidationError(`Stock insuficiente para ${item.name}`);
    }

    if (usesSizeStock) {
      const sizeUpdate = await tx.productSize.updateMany({
        where: { productId, size, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      });

      if (sizeUpdate.count !== 1) {
        throw new OrderValidationError(`Stock insuficiente para ${item.name}`);
      }
    }
  }
}

/**
 * Pasa a CANCELLED o REFUNDED el pedido que cumpla `where` y devuelve su stock.
 * Retorna false, sin tocar nada, si no habia un pedido que retuviera stock.
 */
export async function releaseOrder(
  tx: Tx,
  where: Prisma.OrderWhereInput & { id: string },
  data: Prisma.OrderUpdateManyMutationInput & { status: OrderStatus }
) {
  const { count } = await tx.order.updateMany({
    where: { AND: [where, { status: { notIn: RELEASED_STATUSES } }] },
    data,
  });
  if (count === 0) return false;

  const items = await tx.orderItem.findMany({ where: { orderId: where.id } });
  for (const { productId, size, quantity } of inLockOrder(items)) {
    await tx.product.updateMany({
      where: { id: productId },
      data: { stock: { increment: quantity } },
    });
    await tx.productSize.updateMany({
      where: { productId, size },
      data: { stock: { increment: quantity } },
    });
  }
  await adjustOrderCoupon(tx, where.id, -1);
  return true;
}

/**
 * Saca de CANCELLED o REFUNDED al pedido que cumpla `where` y vuelve a reservar
 * su stock. Si no alcanza lanza OrderValidationError y la transaccion se revierte.
 */
export async function reactivateOrder(
  tx: Tx,
  where: Prisma.OrderWhereInput & { id: string },
  data: Prisma.OrderUpdateManyMutationInput & { status: OrderStatus }
) {
  const { count } = await tx.order.updateMany({
    where: { AND: [where, { status: { in: RELEASED_STATUSES } }] },
    // Sin vencimiento: si no, la proxima limpieza lo volveria a cancelar.
    data: { ...data, expiresAt: null },
  });
  if (count === 0) return false;

  await reserveStock(tx, await tx.orderItem.findMany({ where: { orderId: where.id } }));
  await adjustOrderCoupon(tx, where.id, 1);
  return true;
}

/** Cancela los pedidos impagos ya vencidos y devuelve su stock. */
export async function releaseExpiredOrders(limit: number) {
  const expired = {
    status: 'PENDING',
    paymentStatus: { not: 'APPROVED' },
    expiresAt: { lt: new Date() },
  } satisfies Prisma.OrderWhereInput;

  const orders = await prisma.order.findMany({
    where: expired,
    select: { id: true },
    orderBy: { expiresAt: 'asc' },
    take: limit,
  });

  let released = 0;
  for (const { id } of orders) {
    // Se repite la condicion: el pago pudo aprobarse despues de la consulta.
    const done = await prisma.$transaction((tx) =>
      releaseOrder(tx, { id, ...expired }, { status: 'CANCELLED', paymentStatus: 'CANCELLED' })
    );
    if (done) released += 1;
  }
  return released;
}

/** Limpieza al iniciar un checkout: si falla, la compra sigue igual. */
export async function releaseExpiredOrdersQuietly() {
  try {
    await releaseExpiredOrders(5);
  } catch (error) {
    console.error('Error liberando pedidos vencidos:', error);
  }
}
