import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createFakeDb, product } from './fake-db';

const fake = createFakeDb();
const createPreference = vi.fn();

vi.mock('next-auth', () => ({ getServerSession: async () => null }));
vi.mock('@/lib/prisma', () => ({ default: fake.db }));
vi.mock('mercadopago', () => ({
  MercadoPagoConfig: class {},
  Preference: class {
    create = createPreference;
  },
}));

async function checkoutWithImages(images: { url: string }[]) {
  fake.state.products = [product({ images, sizes: [{ size: 'M', stock: 5 }] })];
  // Import diferido: los mocks usan `fake`, que tiene que existir antes.
  const { POST } = await import('@/app/api/checkout/mercadopago/route');
  const response = await POST(
    new NextRequest('http://localhost/api/checkout/mercadopago', {
      method: 'POST',
      body: JSON.stringify({
        customer: {
          firstName: 'Ana',
          lastName: 'Prueba',
          email: 'ana@example.com',
          phone: '1112345678',
          dni: '12345678',
        },
        shipping: { method: 'andreani', address: { street: 'Corrientes', number: '1234', city: 'CABA', province: 'CABA', postalCode: '1043' } },
        items: [{ productId: 'p1', quantity: 1, size: 'M', color: 'Negro' }],
      }),
    })
  );
  expect(response.status).toBe(200);
  return createPreference.mock.calls[0][0].body.items[0].picture_url;
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://tienda.example');
  createPreference.mockReset().mockResolvedValue({ id: 'pref-1', init_point: 'https://mp.example' });
  fake.state.orders = [];
  fake.state.orderItems = [];
});

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['completa la ruta de una foto local', '/products/remera-1.webp', 'https://tienda.example/products/remera-1.webp'],
  ['deja igual una foto externa', 'https://example.com/remera.jpg', 'https://example.com/remera.jpg'],
])('%s', async (_name, stored, sent) => {
  expect(await checkoutWithImages([{ url: stored }])).toBe(sent);
});

it('acepta un producto sin foto', async () => {
  expect(await checkoutWithImages([])).toBeUndefined();
});
