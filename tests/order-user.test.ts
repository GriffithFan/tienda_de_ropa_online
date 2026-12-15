import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb, product } from './fake-db';

const fake = createFakeDb();
const getServerSession = vi.fn();

vi.mock('@/lib/prisma', () => ({ default: fake.db, prisma: fake.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => null }));
vi.mock('next-auth', () => ({ getServerSession }));
vi.mock('mercadopago', () => ({
  MercadoPagoConfig: class {},
  Preference: class {
    create = async () => ({ id: 'pref', init_point: 'https://mp.test' });
  },
}));

type Handler = (request: NextRequest) => Promise<Response>;

// Import diferido: los mocks usan `fake`, que tiene que existir antes.
const routes: Record<string, () => Promise<{ POST: Handler }>> = {
  transferencia: () => import('@/app/api/orders/transfer/route'),
  MercadoPago: () => import('@/app/api/checkout/mercadopago/route'),
};

async function buy(route: string) {
  const { POST } = await routes[route]();
  const response = await POST(
    new NextRequest('http://localhost/api', {
      method: 'POST',
      body: JSON.stringify({
        customer: {
          firstName: 'Ana',
          lastName: 'Prueba',
          email: 'ana@example.com',
          phone: '1100000000',
          dni: '10000000',
        },
        shipping: { method: 'andreani', address: { street: 'Corrientes', number: '1234', city: 'CABA', province: 'CABA', postalCode: '1043' } },
        items: [{ productId: 'p1', size: 'M', color: 'Negro', quantity: 1 }],
      }),
    })
  );
  expect(response.status).toBe(200);
  return fake.state.orders[0];
}

beforeEach(() => {
  fake.state.products = [product({ sizes: [{ size: 'M', stock: 5 }] })];
  fake.state.orders = [];
  fake.state.orderItems = [];
  fake.state.users = [{ id: 'u1' }];
  getServerSession.mockReset();
});

describe.each(Object.keys(routes))('pedido por %s', (route) => {
  it('queda asociado a la cuenta con sesion iniciada', async () => {
    getServerSession.mockResolvedValue({ user: { id: 'u1' } });
    expect((await buy(route)).userId).toBe('u1');
  });

  it('sin sesion queda como compra de invitado', async () => {
    getServerSession.mockResolvedValue(null);
    expect((await buy(route)).userId).toBeUndefined();
  });

  it('si la cuenta de la sesion ya no existe, compra igual como invitado', async () => {
    getServerSession.mockResolvedValue({ user: { id: 'borrado' } });
    expect((await buy(route)).userId).toBeUndefined();
  });

  it('si leer la sesion falla, compra igual como invitado', async () => {
    getServerSession.mockRejectedValue(new Error('sin secreto'));
    expect((await buy(route)).userId).toBeUndefined();
  });
});
