import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { couponData, createCouponSchema } from '@/lib/coupons';
import { resolveDiscount } from '@/lib/pricing';
import { createFakeDb, product, type Data } from './fake-db';

const fake = createFakeDb();
const createPreference = vi.fn();

vi.mock('next-auth', () => ({ getServerSession: async () => null }));
vi.mock('@/lib/prisma', () => ({ default: fake.db }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => null }));
vi.mock('mercadopago', () => ({
  MercadoPagoConfig: class {},
  Preference: class {
    create = createPreference;
  },
}));

const DAY = 24 * 60 * 60 * 1000;

const setCoupon = (overrides: Data = {}) => {
  fake.state.coupons = [
    {
      id: 'c1',
      code: 'VERANO40',
      discountType: 'PERCENTAGE',
      discountValue: 40,
      minPurchase: null,
      maxUses: null,
      usedCount: 0,
      isActive: true,
      startDate: null,
      endDate: null,
      ...overrides,
    },
  ];
};

beforeEach(() => {
  fake.state.products = [product({ price: 100000, stock: 5 })];
  fake.state.orders = [];
  fake.state.orderItems = [];
  setCoupon();
  createPreference.mockReset().mockResolvedValue({ id: 'pref', init_point: 'https://mp.test' });
});

async function buy(method: 'MERCADOPAGO' | 'TRANSFER' | 'CASH', couponCode?: string) {
  const { POST } =
    method === 'MERCADOPAGO'
      ? await import('@/app/api/checkout/mercadopago/route')
      : await import('@/app/api/orders/transfer/route');
  const response: Response = await POST(
    new NextRequest('http://localhost/api', {
      method: 'POST',
      body: JSON.stringify({
        paymentMethod: method,
        customer: {
          firstName: 'Ana',
          lastName: 'Prueba',
          email: 'ana@example.com',
          phone: '1100000000',
          dni: '10000000',
        },
        shipping: { method: 'andreani', address: { street: 'Corrientes', number: '1234', city: 'CABA', province: 'CABA', postalCode: '1043' } },
        items: [{ productId: 'p1', size: 'M', color: 'Negro', quantity: 1 }],
        couponCode,
      }),
    })
  );
  return { status: response.status, body: await response.json() };
}

const uses = () => fake.state.coupons[0].usedCount;

describe('descuento mayor, sin sumar', () => {
  const percentage = (discountValue: number, minPurchase: number | null = null) =>
    ({ code: 'X', discountType: 'PERCENTAGE', discountValue, minPurchase }) as const;

  it.each([
    ['MERCADOPAGO', 10, 10000, 'coupon'],
    ['TRANSFER', 10, 25000, 'payment'],
    ['TRANSFER', 25, 25000, 'payment'],
    ['TRANSFER', 40, 40000, 'coupon'],
    ['CASH', 29, 30000, 'payment'],
  ] as const)('%s con cupon del %i%% descuenta %i', (method, percent, discount, source) => {
    expect(resolveDiscount(100000, method, percentage(percent))).toEqual({ discount, source });
  });

  it('respeta la compra minima', () => {
    expect(resolveDiscount(100000, 'MERCADOPAGO', percentage(10, 100001)).discount).toBe(0);
    expect(resolveDiscount(100000, 'MERCADOPAGO', percentage(10, 100000)).discount).toBe(10000);
  });
});

describe('cupones al comprar', () => {
  it('guarda el cupon, cuenta el uso y le cobra el total exacto a MercadoPago', async () => {
    expect((await buy('MERCADOPAGO', ' verano40 ')).status).toBe(200);
    expect(fake.state.orders[0]).toMatchObject({
      discount: 40000,
      shippingCost: 5000,
      total: 65000,
      couponCode: 'VERANO40',
    });
    const { body } = createPreference.mock.calls[0][0];
    expect(body.items).toHaveLength(1);
    expect(body.items[0].unit_price + body.shipments.cost).toBe(65000);
    expect(uses()).toBe(1);
  });

  it('no gasta el cupon si conviene el descuento por transferencia', async () => {
    setCoupon({ discountValue: 10 });
    expect((await buy('TRANSFER', 'VERANO40')).status).toBe(200);
    expect(fake.state.orders[0]).toMatchObject({ discount: 25000, couponCode: undefined });
    expect(uses()).toBe(0);
  });

  it('rechaza efectivo con envio a domicilio sin crear el pedido ni tocar el stock', async () => {
    const { status, body } = await buy('CASH');
    expect(status).toBe(400);
    expect(body.error).toContain('solo para retiro');
    expect(fake.state.orders).toHaveLength(0);
    expect(fake.state.products[0].stock).toBe(5);
  });

  it.each([
    ['inexistente', { code: 'OTRO' }, 'no existe'],
    ['inactivo', { isActive: false }, 'no existe'],
    ['vencido', { endDate: new Date(Date.now() - DAY) }, 'no existe'],
    ['que todavia no empezo', { startDate: new Date(Date.now() + DAY) }, 'no existe'],
    ['agotado', { maxUses: 3, usedCount: 3 }, 'limite de usos'],
    ['bajo el minimo', { minPurchase: 100001 }, 'compra minima'],
  ])('rechaza un cupon %s sin crear el pedido ni tocar el stock', async (_name, data, message) => {
    setCoupon(data);
    const { status, body } = await buy('MERCADOPAGO', 'VERANO40');
    expect(status).toBe(400);
    expect(body.error).toContain(message);
    expect(fake.state.orders).toHaveLength(0);
    expect(fake.state.products[0].stock).toBe(5);
  });

  it('el ultimo uso alcanza para una sola compra, y vuelve si el pedido vence', async () => {
    setCoupon({ maxUses: 1 });
    expect((await buy('MERCADOPAGO', 'VERANO40')).status).toBe(200);
    expect((await buy('MERCADOPAGO', 'VERANO40')).status).toBe(400);

    fake.state.orders[0].expiresAt = new Date(Date.now() - 1000);
    expect((await buy('MERCADOPAGO', 'VERANO40')).status).toBe(200);
    expect(uses()).toBe(1);
  });

  it('devuelve el uso si MercadoPago no crea el link', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    createPreference.mockRejectedValue(new Error('caido'));
    expect((await buy('MERCADOPAGO', 'VERANO40')).status).toBe(500);
    expect(uses()).toBe(0);
  });
});

describe('alta de cupones', () => {
  const input = {
    code: ' promo-10 ',
    description: null,
    discountType: 'PERCENTAGE',
    discountValue: 10,
    minPurchase: null,
    maxUses: null,
    isActive: true,
    startDate: null,
    endDate: null,
  };

  it('normaliza el codigo', () => {
    expect(createCouponSchema.parse(input).code).toBe('PROMO-10');
  });

  it.each([
    ['porcentaje mayor a 90', { discountValue: 91 }],
    ['descuento cero', { discountValue: 0 }],
    ['monto fijo sin compra minima', { discountType: 'FIXED', discountValue: 5000 }],
    ['monto fijo igual al minimo', { discountType: 'FIXED', discountValue: 5000, minPurchase: 5000 }],
    ['fechas al reves', { startDate: '2026-02-01', endDate: '2026-01-01' }],
    ['codigo con espacios', { code: 'DOS PALABRAS' }],
  ])('rechaza %s', (_name, data) => {
    expect(createCouponSchema.safeParse({ ...input, ...data }).success).toBe(false);
  });

  it('el dia de fin vale completo en hora argentina', () => {
    const { endDate } = couponData(createCouponSchema.parse({ ...input, endDate: '2026-01-31' }));
    expect((endDate as Date).toISOString()).toBe('2026-02-01T02:59:59.999Z');
  });
});
