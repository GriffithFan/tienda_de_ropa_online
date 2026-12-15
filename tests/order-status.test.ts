import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb, product } from './fake-db';

const fake = createFakeDb();
const getToken = vi.fn();

vi.mock('@/lib/prisma', () => ({ default: fake.db }));
vi.mock('next-auth/jwt', () => ({ getToken }));
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: vi.fn() };
  },
}));

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  getToken.mockReset().mockResolvedValue({ role: 'ADMIN' });
  fake.state.products = [product({ stock: 8, sizes: [{ size: 'M', stock: 3 }] })];
  fake.state.orderItems = [
    { orderId: 'o1', productId: 'p1', name: 'Remera', size: 'M', quantity: 2 },
  ];
  fake.state.orders = [
    {
      id: 'o1',
      status: 'PENDING',
      paymentStatus: 'PENDING',
      expiresAt: new Date(Date.now() + HOUR),
    },
  ];
});

afterEach(() => vi.unstubAllEnvs());

const productStock = () => fake.state.products[0].stock;

describe('cambio de estado desde el panel', () => {
  const setStatus = async (status: string) => {
    const { PATCH } = await import('@/app/api/admin/orders/[id]/route');
    return PATCH(
      new NextRequest('http://localhost/api', { method: 'PATCH', body: JSON.stringify({ status }) }),
      { params: { id: 'o1' } }
    );
  };

  it('cancelar devuelve el stock y reactivar lo vuelve a reservar', async () => {
    await setStatus('CANCELLED');
    expect(productStock()).toBe(10);
    await setStatus('REFUNDED');
    expect(productStock()).toBe(10);
    await setStatus('CONFIRMED');
    expect(productStock()).toBe(8);
    expect(fake.state.orders[0].status).toBe('CONFIRMED');
  });

  it('no mueve stock entre estados activos', async () => {
    await setStatus('CONFIRMED');
    await setStatus('SHIPPED');
    expect(productStock()).toBe(8);
  });

  it('avisa si no hay stock para reactivar y deja el pedido como estaba', async () => {
    await setStatus('CANCELLED');
    fake.state.products[0].stock = 1;
    const response = await setStatus('CONFIRMED');
    expect(response.status).toBe(409);
    expect(fake.state.orders[0].status).toBe('CANCELLED');
    expect(productStock()).toBe(1);
  });

  it('exige rol admin', async () => {
    getToken.mockResolvedValue({ role: 'CUSTOMER' });
    expect((await setStatus('CANCELLED')).status).toBe(401);
    expect(productStock()).toBe(8);
  });
});

describe('tarea programada', () => {
  const run = async (authorization?: string) => {
    const { GET } = await import('@/app/api/cron/release-orders/route');
    return GET(
      new NextRequest('http://localhost/api', { headers: authorization ? { authorization } : {} })
    );
  };
  const expire = () => {
    fake.state.orders[0].expiresAt = new Date(Date.now() - HOUR);
  };

  it.each([
    ['sin CRON_SECRET configurado', '', 'Bearer '],
    ['con otra clave', 'clave', 'Bearer otra'],
    ['sin header', 'clave', undefined],
  ])('rechaza el pedido %s', async (_name, secret, header) => {
    vi.stubEnv('CRON_SECRET', secret);
    expire();
    expect((await run(header)).status).toBe(401);
    expect(productStock()).toBe(8);
  });

  it('libera los vencidos una sola vez', async () => {
    vi.stubEnv('CRON_SECRET', 'clave');
    expire();
    expect(await (await run('Bearer clave')).json()).toEqual({ released: 1 });
    expect(await (await run('Bearer clave')).json()).toEqual({ released: 0 });
    expect(productStock()).toBe(10);
  });

  it.each([
    ['vigentes', {}],
    ['confirmados', { status: 'CONFIRMED', expiresAt: new Date(0) }],
    ['pagados', { paymentStatus: 'APPROVED', expiresAt: new Date(0) }],
  ])('no toca pedidos %s', async (_name, data) => {
    vi.stubEnv('CRON_SECRET', 'clave');
    Object.assign(fake.state.orders[0], data);
    expect(await (await run('Bearer clave')).json()).toEqual({ released: 0 });
    expect(productStock()).toBe(8);
  });
});
