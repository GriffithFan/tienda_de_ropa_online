import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb, product, type Data } from './fake-db';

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

/** Simula el aviso de MercadoPago de que el pago `id` quedo en `status`. */
async function payment(status: string, id = '123') {
  getPayment.mockResolvedValue({ external_reference: 'KURO-1', status });
  return notify(SECRET, id);
}

const stock = () => ({
  producto: fake.state.products[0].stock,
  talle: fake.state.products[0].sizes[0].stock,
});
const setOrder = (data: Data) => Object.assign(fake.state.orders[0], data);

async function notify(secret = SECRET, id = '123') {
  // Import diferido: los mocks usan `fake`, que tiene que existir antes.
  const { POST } = await import('@/app/api/webhooks/mercadopago/route');
  const hash = crypto
    .createHmac('sha256', secret)
    .update(`id:${id};request-id:req-1;ts:1700000000;`)
    .digest('hex');
  return POST(
    new NextRequest('http://localhost/api/webhooks/mercadopago', {
      method: 'POST',
      headers: { 'x-signature': `ts=1700000000,v1=${hash}`, 'x-request-id': 'req-1' },
      body: JSON.stringify({ type: 'payment', data: { id } }),
    })
  );
}

beforeEach(() => {
  vi.stubEnv('MERCADOPAGO_WEBHOOK_SECRET', SECRET);
  vi.stubEnv('RESEND_API_KEY', 'clave-de-prueba');
  getPayment.mockReset().mockResolvedValue({ external_reference: 'KURO-1', status: 'approved' });
  sendEmail.mockReset();
  // Pedido por 2 unidades, ya descontadas: quedan 8 del producto y 3 del talle.
  fake.state.products = [product({ stock: 8, sizes: [{ size: 'M', stock: 3 }] })];
  fake.state.orderItems = [
    { orderId: 'o1', productId: 'p1', name: 'Remera', size: 'M', quantity: 2 },
  ];
  fake.state.orders = [
    {
      id: 'o1',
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

describe('webhook de MercadoPago: stock', () => {
  it.each(['cancelled', 'refunded'])('%s devuelve el stock una sola vez', async (status) => {
    await payment(status);
    await payment(status);
    expect(stock()).toEqual({ producto: 10, talle: 5 });
    expect(fake.state.orders[0].status).toBe(status.toUpperCase());
  });

  it('un rechazo no devuelve stock y deja reintentar', async () => {
    await payment('rejected', '1');
    expect(stock()).toEqual({ producto: 8, talle: 3 });
    await payment('approved', '2');
    expect(fake.state.orders[0]).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'APPROVED' });
    expect(stock()).toEqual({ producto: 8, talle: 3 });
  });

  it.each(['rejected', 'pending', 'cancelled', 'refunded'])(
    '%s de otro intento no toca un pedido ya pagado',
    async (status) => {
      await payment('approved', '2');
      await payment(status, '1');
      expect(fake.state.orders[0]).toMatchObject({
        status: 'CONFIRMED',
        paymentStatus: 'APPROVED',
        paymentId: '2',
      });
      expect(stock()).toEqual({ producto: 8, talle: 3 });
    }
  );

  it('un pago que llega despues del vencimiento vuelve a reservar', async () => {
    await payment('cancelled', '1');
    await payment('approved', '2');
    expect(fake.state.orders[0]).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'APPROVED' });
    expect(stock()).toEqual({ producto: 8, talle: 3 });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('si ya no hay stock, marca el pago para reembolsar y no manda confirmacion', async () => {
    await payment('cancelled', '1');
    fake.state.products[0].sizes[0].stock = 1;
    await payment('approved', '2');
    expect(fake.state.orders[0]).toMatchObject({ status: 'CANCELLED', paymentStatus: 'APPROVED' });
    expect(fake.state.orders[0].notes).toContain('REEMBOLSAR');
    expect(stock()).toEqual({ producto: 10, talle: 1 });
    expect(sendEmail).not.toHaveBeenCalled();

    await payment('refunded', '2');
    expect(fake.state.orders[0]).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(stock()).toEqual({ producto: 10, talle: 1 });
  });

  it('no revive un pedido que cancelo un admin', async () => {
    setOrder({ status: 'CANCELLED' });
    await payment('approved');
    expect(fake.state.orders[0]).toMatchObject({ status: 'CANCELLED', paymentStatus: 'APPROVED' });
    expect(stock()).toEqual({ producto: 8, talle: 3 });
  });
});
