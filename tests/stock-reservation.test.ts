import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb, product } from './fake-db';

const fake = createFakeDb();

vi.mock('@/lib/prisma', () => ({ default: fake.db, prisma: fake.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => null }));
vi.mock('mercadopago', () => ({
  MercadoPagoConfig: class {},
  Preference: class {
    create = async () => ({ id: 'pref', init_point: 'https://mp.test', sandbox_init_point: '' });
  },
}));

type Handler = (request: NextRequest) => Promise<Response>;

// Import diferido: los mocks usan `fake`, que tiene que existir antes.
const routes: Record<string, () => Promise<{ POST: Handler }>> = {
  transferencia: () => import('@/app/api/orders/transfer/route'),
  MercadoPago: () => import('@/app/api/checkout/mercadopago/route'),
};

const buy = async (route: string, items: { productId?: string; quantity: number }[]) =>
  (await routes[route]()).POST(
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
        shipping: { method: 'oca' },
        items: items.map((i) => ({ productId: 'p1', size: 'M', color: 'Negro', ...i })),
      }),
    })
  );

beforeEach(() => {
  fake.state.products = [product({ stock: 3, sizes: [{ size: 'M', stock: 2 }] })];
  fake.state.orders = [];
});

describe.each(Object.keys(routes))('reserva de stock por %s', (route) => {
  it('descuenta del producto y del talle', async () => {
    const response = await buy(route, [{ quantity: 2 }]);
    expect(response.status).toBe(200);
    expect(fake.state.products[0]).toMatchObject({ stock: 1, sizes: [{ size: 'M', stock: 0 }] });
    expect(fake.state.orders).toHaveLength(1);
  });

  it('no vende de mas si el mismo talle viene en dos lineas', async () => {
    // Cada linea pasa la validacion por separado; las frena el updateMany condicionado.
    const response = await buy(route, [{ quantity: 2 }, { quantity: 1 }]);
    expect(response.status).toBe(400);
    expect(fake.state.products[0]).toMatchObject({ stock: 3, sizes: [{ size: 'M', stock: 2 }] });
    expect(fake.state.orders).toHaveLength(0);
  });
});
