import { describe, expect, it } from 'vitest';
import { validateAndPriceOrder } from '@/lib/order-validation';
import { createFakeDb, product, type FakeProduct } from './fake-db';

type Db = Parameters<typeof validateAndPriceOrder>[0];

function dbWith(...products: FakeProduct[]) {
  const { db, state } = createFakeDb();
  state.products.push(...products);
  return db as unknown as Db;
}

const item = (overrides = {}) => ({
  productId: 'p1',
  quantity: 1,
  size: 'M',
  color: 'Negro',
  ...overrides,
});

describe('validateAndPriceOrder: precios', () => {
  it('suma los items y cobra envio por debajo del minimo', async () => {
    const result = await validateAndPriceOrder(
      dbWith(product(), product({ id: 'p2', price: 10000 })),
      [item({ quantity: 2 }), item({ productId: 'p2' })],
      'MERCADOPAGO'
    );
    expect(result).toMatchObject({
      subtotal: 60000,
      shippingCost: 5000,
      discount: 0,
      total: 65000,
    });
  });

  it.each([
    [149999, 5000],
    [150000, 0],
  ])('con subtotal %i el envio cuesta %i', async (price, shippingCost) => {
    const result = await validateAndPriceOrder(dbWith(product({ price })), [item()], 'MERCADOPAGO');
    expect(result.shippingCost).toBe(shippingCost);
  });

  it.each([
    ['TRANSFER', 25000, 80000],
    ['CASH', 30000, 75000],
  ] as const)('%s descuenta sobre el subtotal y no sobre el envio', async (method, discount, total) => {
    const result = await validateAndPriceOrder(
      dbWith(product({ price: 100000 })),
      [item()],
      method
    );
    expect(result).toMatchObject({ discount, shippingCost: 5000, total });
  });

  it('usa el precio de la base e ignora el que mande el cliente', async () => {
    const result = await validateAndPriceOrder(
      dbWith(product()),
      [item({ price: 1 })],
      'MERCADOPAGO'
    );
    expect(result.subtotal).toBe(25000);
  });
});

describe('validateAndPriceOrder: validaciones', () => {
  it('rechaza el carrito vacio', async () => {
    await expect(validateAndPriceOrder(dbWith(), [], 'TRANSFER')).rejects.toThrow('vacio');
  });

  it.each([0, -1, 11])('rechaza la cantidad %i', async (quantity) => {
    await expect(
      validateAndPriceOrder(dbWith(product({ stock: 100 })), [item({ quantity })], 'TRANSFER')
    ).rejects.toThrow('Cantidad invalida');
  });

  it('rechaza productos inactivos', async () => {
    await expect(
      validateAndPriceOrder(dbWith(product({ isActive: false })), [item()], 'TRANSFER')
    ).rejects.toThrow('ya no esta disponible');
  });

  it('mira el stock del talle aunque el producto tenga de sobra', async () => {
    await expect(
      validateAndPriceOrder(
        dbWith(product({ stock: 10, sizes: [{ size: 'M', stock: 1 }] })),
        [item({ quantity: 2 })],
        'TRANSFER'
      )
    ).rejects.toThrow('Stock insuficiente');
  });
});
