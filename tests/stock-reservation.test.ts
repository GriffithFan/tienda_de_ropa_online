import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb, product } from './fake-db';

const fake = createFakeDb();
const createPreference = vi.fn();

vi.mock('next-auth', () => ({ getServerSession: async () => null }));
vi.mock('@/lib/prisma', () => ({ default: fake.db, prisma: fake.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => null }));
vi.mock('mercadopago', () => ({
  MercadoPagoConfig: class {},
  Preference: class {
    create = createPreference;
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
        shipping: { method: 'andreani', address: { street: 'Corrientes', number: '1234', city: 'CABA', province: 'CABA', postalCode: '1043' } },
        items: items.map((i) => ({ productId: 'p1', size: 'M', color: 'Negro', ...i })),
      }),
    })
  );

beforeEach(() => {
  fake.state.products = [product({ stock: 3, sizes: [{ size: 'M', stock: 2 }] })];
  fake.state.orders = [];
  fake.state.orderItems = [];
  createPreference.mockReset().mockResolvedValue({ id: 'pref', init_point: 'https://mp.test' });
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

  it('libera antes los pedidos vencidos, asi se puede vender esa unidad', async () => {
    await buy(route, [{ quantity: 2 }]);
    fake.state.orders[0].expiresAt = new Date(Date.now() - 1000);
    const response = await buy(route, [{ quantity: 2 }]);
    expect(response.status).toBe(200);
    expect(fake.state.orders.map((o) => o.status)).toEqual(['CANCELLED', 'PENDING']);
    expect(fake.state.products[0]).toMatchObject({ stock: 1, sizes: [{ size: 'M', stock: 0 }] });
  });
});

describe('preferencia de MercadoPago', () => {
  it('cobra lo mismo que guarda el pedido, envio incluido, y vence con la reserva', async () => {
    await buy('MercadoPago', [{ quantity: 2 }]);
    const { body } = createPreference.mock.calls[0][0];
    const charged =
      body.items.reduce(
        (sum: number, i: { unit_price: number; quantity: number }) => sum + i.unit_price * i.quantity,
        0
      ) + body.shipments.cost;
    const order = fake.state.orders[0] as { total: number; expiresAt: Date };
    expect(body.shipments.cost).toBe(5000);
    expect(charged).toBe(order.total);
    expect(body.expiration_date_to).toBe(order.expiresAt.toISOString());
  });

  it('devuelve el stock si MercadoPago no crea el link', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    createPreference.mockRejectedValue(new Error('caido'));
    const response = await buy('MercadoPago', [{ quantity: 2 }]);
    expect(response.status).toBe(500);
    expect(fake.state.orders[0].status).toBe('CANCELLED');
    expect(fake.state.products[0]).toMatchObject({ stock: 3, sizes: [{ size: 'M', stock: 2 }] });
  });
});
