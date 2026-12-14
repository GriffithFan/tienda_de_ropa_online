import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb } from './fake-db';

const fake = createFakeDb();
const getPayment = vi.fn();
const sendEmail = vi.fn();

vi.mock('@/lib/prisma', () => ({ default: fake.db }));
vi.mock('mercadopago', () => ({
  MercadoPagoConfig: class {},
  Payment: class {
    get = getPayment;
  },
}));
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sendEmail };
  },
}));

const SECRET = 'secreto-de-prueba';

async function notify(secret = SECRET) {
  // Import diferido: los mocks usan `fake`, que tiene que existir antes.
  const { POST } = await import('@/app/api/webhooks/mercadopago/route');
  const hash = crypto
    .createHmac('sha256', secret)
    .update('id:123;request-id:req-1;ts:1700000000;')
    .digest('hex');
  return POST(
    new NextRequest('http://localhost/api/webhooks/mercadopago', {
      method: 'POST',
      headers: { 'x-signature': `ts=1700000000,v1=${hash}`, 'x-request-id': 'req-1' },
      body: JSON.stringify({ type: 'payment', data: { id: '123' } }),
    })
  );
}

beforeEach(() => {
  vi.stubEnv('MERCADOPAGO_WEBHOOK_SECRET', SECRET);
  vi.stubEnv('RESEND_API_KEY', 'clave-de-prueba');
  getPayment.mockReset().mockResolvedValue({ external_reference: 'KURO-1', status: 'approved' });
  sendEmail.mockReset();
  fake.state.orders = [
    {
      orderNumber: 'KURO-1',
      status: 'PENDING',
      paymentStatus: 'PENDING',
      customerEmail: 'ana@example.com',
    },
  ];
});

afterEach(() => vi.unstubAllEnvs());

describe('webhook de MercadoPago', () => {
  it('rechaza una firma invalida sin consultar el pago', async () => {
    const response = await notify('otro-secreto');
    expect(response.status).toBe(401);
    expect(getPayment).not.toHaveBeenCalled();
    expect(fake.state.orders[0]).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });
  });

  it('confirma el pedido cuando el pago esta aprobado', async () => {
    await notify();
    expect(fake.state.orders[0]).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'APPROVED',
      paymentId: '123',
    });
  });

  it('no manda dos mails si llega dos veces el mismo pago', async () => {
    await notify();
    await notify();
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });
});
