import { NextRequest, NextResponse } from 'next/server';
import { MercadoPagoConfig, Payment } from 'mercadopago';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { OrderValidationError } from '@/lib/order-validation';
import { reactivateOrder, releaseOrder } from '@/lib/stock';
import { Resend } from 'resend';
import crypto from 'crypto';

const client = new MercadoPagoConfig({
  accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN || '',
});

const resend = new Resend(process.env.RESEND_API_KEY);

function verifyWebhookSignature(request: NextRequest, body: string): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) return true; // Skip verification if secret not configured

  const xSignature = request.headers.get('x-signature');
  const xRequestId = request.headers.get('x-request-id');

  if (!xSignature || !xRequestId) return false;

  const parts = xSignature.split(',');
  let ts = '';
  let hash = '';

  for (const part of parts) {
    const [key, value] = part.split('=');
    if (key.trim() === 'ts') ts = value.trim();
    if (key.trim() === 'v1') hash = value.trim();
  }

  if (!ts || !hash) return false;

  const dataId = JSON.parse(body).data?.id;
  if (!dataId) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expectedHash = crypto
    .createHmac('sha256', secret)
    .update(manifest)
    .digest('hex');

  const received = Buffer.from(hash, 'hex');
  const expected = Buffer.from(expectedHash, 'hex');

  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();

    if (!verifyWebhookSignature(request, rawBody)) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    const body = JSON.parse(rawBody);
    const { type, data } = body;

    if (type === 'payment') {
      const paymentId = data.id;
      const payment = new Payment(client);
      const paymentData = await payment.get({ id: paymentId });

      const orderId = paymentData.external_reference;
      const status = paymentData.status;

      if (!orderId) {
        // Pago sin referencia de orden - ignorar
        return NextResponse.json({ received: true });
      }

      const order = await prisma.order.findUnique({
        where: { orderNumber: orderId },
      });

      if (!order) {
        // Orden no encontrada - ignorar
        return NextResponse.json({ received: true });
      }

      switch (status) {
        case 'approved':
          if (await confirmPaidOrder(order.id, paymentId.toString())) {
            await sendConfirmationEmail(order.customerEmail, orderId);
          }
          break;

        // Un rechazo no libera stock: el comprador puede reintentar con otro medio
        // hasta que venza el pedido. Solo aplica mientras el pedido siga pendiente,
        // para no pisar otro pago que ya se aprobo.
        case 'pending':
        case 'rejected':
          await prisma.order.updateMany({
            where: { id: order.id, status: 'PENDING', paymentStatus: { not: 'APPROVED' } },
            data: { paymentStatus: status === 'pending' ? 'PENDING' : 'REJECTED' },
          });
          break;

        case 'refunded':
        case 'cancelled':
          await closeOrder(
            order.id,
            paymentId.toString(),
            status === 'refunded' ? 'REFUNDED' : 'CANCELLED'
          );
          break;
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Error procesando webhook de MercadoPago:', error);
    return NextResponse.json({ received: true });
  }
}

/**
 * Confirma un pedido pagado. Retorna true solo la primera vez que se confirma.
 * Si el pedido ya habia vencido intenta reservar el stock de nuevo; si no alcanza,
 * o si lo cancelo un admin, registra el pago y lo deja marcado para reembolsar.
 */
async function confirmPaidOrder(id: string, paymentId: string): Promise<boolean> {
  const payment = { paymentStatus: 'APPROVED', paymentId, paidAt: new Date() } as const;
  const confirmed = { ...payment, status: 'CONFIRMED' } as const;

  const { count } = await prisma.order.updateMany({
    where: {
      id,
      paymentStatus: { not: 'APPROVED' },
      status: { notIn: ['CANCELLED', 'REFUNDED'] },
    },
    data: confirmed,
  });
  if (count > 0) return true;

  try {
    // paymentStatus CANCELLED: lo cerro el vencimiento o MercadoPago, no un admin.
    const reactivated = await prisma.$transaction((tx) =>
      reactivateOrder(tx, { id, status: 'CANCELLED', paymentStatus: 'CANCELLED' }, confirmed)
    );
    if (reactivated) return true;
  } catch (error) {
    if (!(error instanceof OrderValidationError)) throw error;
  }

  const unfulfillable = await prisma.order.updateMany({
    where: {
      id,
      paymentStatus: { not: 'APPROVED' },
      status: { in: ['CANCELLED', 'REFUNDED'] },
    },
    data: { ...payment, notes: 'REEMBOLSAR: pago aprobado con el pedido ya cancelado.' },
  });
  if (unfulfillable.count > 0) {
    console.error(`Pago aprobado de un pedido cancelado, requiere reembolso: ${id}`);
  }
  return false;
}

/** Cierra el pedido y devuelve su stock, salvo que lo haya pagado otro pago. */
async function closeOrder(id: string, paymentId: string, status: 'CANCELLED' | 'REFUNDED') {
  const fromThisPayment = {
    id,
    OR: [{ paymentStatus: { not: 'APPROVED' } }, { paymentId }],
  } satisfies Prisma.OrderWhereInput;
  const data = { status, paymentStatus: status } as const;

  await prisma.$transaction(async (tx) => {
    const released = await releaseOrder(tx, fromThisPayment, data);
    // Ya estaba cerrado (por un admin, o pago tardio sin stock): el stock ya volvio,
    // solo falta registrar que el pago se devolvio.
    if (!released) {
      await tx.order.updateMany({ where: { id, paymentId, paymentStatus: 'APPROVED' }, data });
    }
  });
}

async function sendConfirmationEmail(email: string, orderId: string) {
  if (!process.env.RESEND_API_KEY) return;

  try {
    await resend.emails.send({
      from: 'KURO <pedidos@kuro.com.ar>',
      to: email,
      subject: `Pedido confirmado - ${orderId}`,
      html: `
        <h1>Gracias por tu compra!</h1>
        <p>Tu pedido <strong>${orderId}</strong> ha sido confirmado.</p>
        <p>Te enviaremos otro email cuando tu pedido sea despachado.</p>
        <p>Saludos,<br />KURO</p>
      `,
    });
  } catch (error) {
    console.error('Error enviando email de confirmacion:', error);
  }
}
