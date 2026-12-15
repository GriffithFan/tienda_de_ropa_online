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

const address = {
  street: 'Corrientes',
  number: '1234',
  city: 'CABA',
  province: 'CABA',
  postalCode: '1043',
};

/** Envio a domicilio por Andreani, el caso mas comun */
const delivery = { shipping: { method: 'andreani', address } };

describe('validateAndPriceOrder: precios', () => {
  it('suma los items y cobra envio por debajo del minimo', async () => {
    const result = await validateAndPriceOrder(
      dbWith(product(), product({ id: 'p2', price: 10000 })),
      [item({ quantity: 2 }), item({ productId: 'p2' })],
      'MERCADOPAGO',
      delivery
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
    const result = await validateAndPriceOrder(
      dbWith(product({ price })),
      [item()],
      'MERCADOPAGO',
      delivery
    );
    expect(result.shippingCost).toBe(shippingCost);
  });

  it('la transferencia descuenta sobre el subtotal y no sobre el envio', async () => {
    const result = await validateAndPriceOrder(
      dbWith(product({ price: 100000 })),
      [item()],
      'TRANSFER',
      delivery
    );
    expect(result).toMatchObject({ discount: 25000, shippingCost: 5000, total: 80000 });
  });

  it('el efectivo al retirar descuenta el 30%', async () => {
    const result = await validateAndPriceOrder(dbWith(product({ price: 100000 })), [item()], 'CASH', {
      shipping: { method: 'retiro' },
    });
    expect(result).toMatchObject({ discount: 30000, shippingCost: 0, total: 70000 });
  });

  it('usa el precio de la base e ignora el que mande el cliente', async () => {
    const result = await validateAndPriceOrder(
      dbWith(product()),
      [item({ price: 1 })],
      'MERCADOPAGO',
      delivery
    );
    expect(result.subtotal).toBe(25000);
  });
});

describe('validateAndPriceOrder: envio', () => {
  it.each([
    ['andreani', 5000],
    ['correo-argentino', 4500],
    ['retiro', 0],
  ])('%s cobra lo que muestra el checkout (%i)', async (method, shippingCost) => {
    const result = await validateAndPriceOrder(dbWith(product()), [item()], 'MERCADOPAGO', {
      shipping: { method, address },
    });
    expect(result).toMatchObject({ shippingCost, total: 25000 + shippingCost });
  });

  it.each(['andreani', 'correo-argentino'])('%s es gratis pasando el minimo', async (method) => {
    const result = await validateAndPriceOrder(
      dbWith(product({ price: 150000 })),
      [item()],
      'MERCADOPAGO',
      { shipping: { method, address } }
    );
    expect(result.shippingCost).toBe(0);
  });

  it('el retiro en local no pide direccion', async () => {
    const result = await validateAndPriceOrder(dbWith(product()), [item()], 'TRANSFER', {
      shipping: { method: 'retiro' },
    });
    expect(result.shippingCost).toBe(0);
  });

  it('rechaza un metodo de envio que no existe', async () => {
    await expect(
      validateAndPriceOrder(dbWith(product()), [item()], 'TRANSFER', {
        shipping: { method: 'oca', address },
      })
    ).rejects.toThrow('Metodo de envio invalido');
  });

  it.each(['andreani', 'correo-argentino'])(
    'rechaza efectivo con envio a domicilio (%s)',
    async (method) => {
      await expect(
        validateAndPriceOrder(dbWith(product()), [item()], 'CASH', {
          shipping: { method, address },
        })
      ).rejects.toThrow('solo para retiro en el local');
    }
  );

  it('rechaza el envio a domicilio sin direccion', async () => {
    await expect(
      validateAndPriceOrder(dbWith(product()), [item()], 'TRANSFER', {
        shipping: { method: 'correo-argentino' },
      })
    ).rejects.toThrow('Falta la direccion');
  });
});

describe('validateAndPriceOrder: validaciones', () => {
  it('rechaza el carrito vacio', async () => {
    await expect(validateAndPriceOrder(dbWith(), [], 'TRANSFER', delivery)).rejects.toThrow(
      'vacio'
    );
  });

  it.each([0, -1, 11])('rechaza la cantidad %i', async (quantity) => {
    await expect(
      validateAndPriceOrder(
        dbWith(product({ stock: 100 })),
        [item({ quantity })],
        'TRANSFER',
        delivery
      )
    ).rejects.toThrow('Cantidad invalida');
  });

  it('rechaza productos inactivos', async () => {
    await expect(
      validateAndPriceOrder(dbWith(product({ isActive: false })), [item()], 'TRANSFER', delivery)
    ).rejects.toThrow('ya no esta disponible');
  });

  it('mira el stock del talle aunque el producto tenga de sobra', async () => {
    await expect(
      validateAndPriceOrder(
        dbWith(product({ stock: 10, sizes: [{ size: 'M', stock: 1 }] })),
        [item({ quantity: 2 })],
        'TRANSFER',
        delivery
      )
    ).rejects.toThrow('Stock insuficiente');
  });
});
