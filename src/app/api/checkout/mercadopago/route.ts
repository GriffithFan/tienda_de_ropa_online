import { NextRequest, NextResponse } from 'next/server';
import { MercadoPagoConfig, Preference } from 'mercadopago';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  createOrderNumber,
  OrderValidationError,
  validateAndPriceOrder,
} from '@/lib/order-validation';
import { redeemCoupon } from '@/lib/coupons';
import { rateLimit } from '@/lib/rate-limit';
import { getCheckoutUserId } from '@/lib/session-user';
import { releaseExpiredOrdersQuietly, releaseOrder, reserveStock } from '@/lib/stock';

/**
 * Inicializacion del cliente de MercadoPago
 * El access token debe configurarse en las variables de entorno
 */
const client = new MercadoPagoConfig({
  accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN || '',
});

const mercadoPagoOrderSchema = z.object({
  customer: z.object({
    firstName: z.string().min(2),
    lastName: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(8),
    dni: z.string().min(7),
  }),
  shipping: z.object({
    method: z.string(),
    address: z
      .object({
        street: z.string().min(3),
        number: z.string().min(1),
        floor: z.string().optional(),
        apartment: z.string().optional(),
        city: z.string().min(2),
        province: z.string().min(2),
        postalCode: z.string().min(4),
      })
      .optional(),
  }),
  items: z.array(
    z.object({
      productId: z.string(),
      quantity: z.number().int().min(1),
      size: z.string(),
      color: z.string(),
    })
  ),
  couponCode: z.string().trim().max(40).optional(),
});

/**
 * POST /api/checkout/mercadopago
 * Crea una preferencia de pago en MercadoPago
 * 
 * @param request - Request con los items del carrito y datos del comprador
 * @returns URL de checkout de MercadoPago
 */
export async function POST(request: NextRequest) {
  try {
    const limited = rateLimit(request, {
      keyPrefix: 'checkout:mercadopago',
      limit: 10,
      windowMs: 60_000,
    });

    if (limited) return limited;

    const body = await request.json();
    const validation = mercadoPagoOrderSchema.safeParse(body);

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:3000';

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Datos de checkout invalidos', details: validation.error.errors },
        { status: 400 }
      );
    }

    const { customer, shipping, items, couponCode } = validation.data;

    await releaseExpiredOrdersQuietly();

    const userId = await getCheckoutUserId();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    const { order, pricedOrder } = await prisma.$transaction(async (tx) => {
      const priced = await validateAndPriceOrder(tx, items, 'MERCADOPAGO', { shipping, couponCode });

      await reserveStock(tx, priced.items);
      if (priced.coupon) await redeemCoupon(tx, priced.coupon);

      const createdOrder = await tx.order.create({
        data: {
          orderNumber: createOrderNumber('MP'),
          userId,
          customerEmail: customer.email,
          customerName: `${customer.firstName} ${customer.lastName}`,
          customerPhone: customer.phone,
          customerDni: customer.dni,
          paymentMethod: 'MERCADOPAGO',
          shippingMethod: shipping.method,
          shippingAddress: shipping.address,
          subtotal: priced.subtotal,
          shippingCost: priced.shippingCost,
          discount: priced.discount,
          total: priced.total,
          couponCode: priced.coupon?.code,
          expiresAt,
          items: {
            create: priced.items.map((item) => ({
              productId: item.productId,
              name: item.name,
              price: item.price,
              quantity: item.quantity,
              size: item.size,
              color: item.color,
              image: item.image,
            })),
          },
        },
      });

      return { order: createdOrder, pricedOrder: priced };
    });

    const preference = new Preference(client);
    const isLocalhost = baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1');
    const phoneParts = customer.phone.replace(/\D/g, '');
    
    const { coupon, subtotal, discount } = pricedOrder;

    const preferenceBody: Record<string, unknown> = {
      // Con cupon va un solo item con el importe ya descontado, para cobrar
      // exactamente el total del pedido sin repartir centavos entre productos.
      items: coupon
        ? [
            {
              id: order.orderNumber,
              title: `Compra KURO - cupon ${coupon.code}`,
              quantity: 1,
              unit_price: Number((subtotal - discount).toFixed(2)),
              currency_id: 'ARS' as const,
            },
          ]
        : pricedOrder.items.map((item) => ({
            id: item.productId,
            title: `${item.name} - ${item.size}`,
            quantity: item.quantity,
            unit_price: item.price,
            currency_id: 'ARS' as const,
            // Las fotos propias se guardan como ruta local; MercadoPago necesita la URL completa.
            picture_url: item.image?.startsWith('/') ? `${baseUrl}${item.image}` : item.image,
          })),
      payer: {
        name: customer.firstName,
        surname: customer.lastName,
        email: customer.email,
        phone: {
          area_code: phoneParts.slice(0, 2),
          number: phoneParts.slice(2),
        },
        identification: {
          type: 'DNI',
          number: customer.dni,
        },
        address: shipping.address
          ? {
              street_name: shipping.address.street,
              street_number: shipping.address.number,
              zip_code: shipping.address.postalCode,
            }
          : undefined,
      },
      shipments: {
        mode: 'not_specified',
        cost: pricedOrder.shippingCost,
      },
      external_reference: order.orderNumber,
      // El link deja de aceptar pagos cuando vence la reserva de stock.
      expires: true,
      expiration_date_to: expiresAt.toISOString(),
      statement_descriptor: 'KURO STORE',
    };

    if (!isLocalhost) {
      preferenceBody.back_urls = {
        success: `${baseUrl}/checkout/confirmacion`,
        failure: `${baseUrl}/checkout?error=payment_failed`,
        pending: `${baseUrl}/checkout/pendiente`,
      };
      preferenceBody.auto_return = 'approved';
    }

    const preferenceData = await preference
      .create({ body: preferenceBody as Parameters<typeof preference.create>[0]['body'] })
      .catch(async (error: unknown) => {
        // Sin link no hay forma de pagar: se libera la reserva sin esperar a que venza.
        await prisma
          .$transaction((tx) =>
            releaseOrder(tx, { id: order.id }, { status: 'CANCELLED', paymentStatus: 'CANCELLED' })
          )
          .catch((releaseError) => console.error('Error liberando el pedido:', releaseError));
        throw error;
      });

    return NextResponse.json({
      id: preferenceData.id,
      orderId: order.orderNumber,
      init_point: preferenceData.init_point,
      sandbox_init_point: preferenceData.sandbox_init_point,
    });
  } catch (error: unknown) {
    if (error instanceof OrderValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error('MercadoPago preference creation failed:', error);

    const mpError = error as { code?: string; message?: string };
    
    if (mpError?.code === 'unauthorized' || mpError?.message?.includes('invalid access token')) {
      return NextResponse.json(
        { error: 'Credenciales de MercadoPago inválidas o expiradas. Contacta al administrador.' },
        { status: 401 }
      );
    }

    return NextResponse.json(
      { error: 'Error al procesar el pago. Intenta nuevamente.' },
      { status: 500 }
    );
  }
}
