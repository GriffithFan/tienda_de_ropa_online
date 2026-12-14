/**
 * Prisma minimo en memoria: solo lo que usan el checkout y el webhook.
 * Las pruebas nunca abren una conexion, aunque exista un .env con una base real.
 */
export interface FakeProduct {
  id: string;
  name: string;
  price: number;
  stock: number;
  isActive: boolean;
  images: { url: string }[];
  sizes: { size: string; stock: number }[];
}

type Data = Record<string, unknown>;
type StockUpdate = { data: { stock: { decrement: number } } };

export function createFakeDb() {
  const state = { products: [] as FakeProduct[], orders: [] as Data[] };

  const decrement = (row: { stock: number } | undefined, min: number, by: number) => {
    if (!row || row.stock < min) return { count: 0 };
    row.stock -= by;
    return { count: 1 };
  };

  const db = {
    product: {
      findMany: async ({ where }: { where: { id: { in: string[] }; isActive: boolean } }) =>
        structuredClone(
          state.products.filter(
            (p) => where.id.in.includes(p.id) && p.isActive === where.isActive
          )
        ),
      updateMany: async ({
        where,
        data,
      }: StockUpdate & { where: { id: string; stock: { gte: number } } }) =>
        decrement(
          state.products.find((p) => p.id === where.id),
          where.stock.gte,
          data.stock.decrement
        ),
    },
    productSize: {
      updateMany: async ({
        where,
        data,
      }: StockUpdate & {
        where: { productId: string; size: string; stock: { gte: number } };
      }) =>
        decrement(
          state.products
            .find((p) => p.id === where.productId)
            ?.sizes.find((s) => s.size === where.size),
          where.stock.gte,
          data.stock.decrement
        ),
    },
    order: {
      create: async ({ data }: { data: Data }) => {
        const order = { status: 'PENDING', paymentStatus: 'PENDING', ...data };
        state.orders.push(order);
        return order;
      },
      findUnique: async ({ where }: { where: { orderNumber: string } }) =>
        structuredClone(state.orders.find((o) => o.orderNumber === where.orderNumber) ?? null),
      update: async ({ where, data }: { where: { orderNumber: string }; data: Data }) => {
        const order = state.orders.find((o) => o.orderNumber === where.orderNumber);
        if (!order) throw new Error('Orden no encontrada');
        return Object.assign(order, data);
      },
    },
    // Como Postgres: si la transaccion falla, se vuelve al estado anterior.
    $transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> => {
      const before = structuredClone(state);
      try {
        return await run(db);
      } catch (error) {
        Object.assign(state, before);
        throw error;
      }
    },
  };

  return { db, state };
}

export function product(overrides: Partial<FakeProduct> = {}): FakeProduct {
  return {
    id: 'p1',
    name: 'Remera',
    price: 25000,
    stock: 10,
    isActive: true,
    images: [{ url: 'https://example.com/remera.jpg' }],
    sizes: [],
    ...overrides,
  };
}
