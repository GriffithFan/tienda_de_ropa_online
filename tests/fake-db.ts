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

export type Data = Record<string, unknown>;
export interface FakeOrderItem {
  orderId: string;
  productId: string;
  name: string;
  size: string;
  quantity: number;
}

type Comparable = number | Date;

const OPERATORS: Record<string, (value: unknown, expected: never) => boolean> = {
  gte: (value, expected) => value != null && (value as Comparable) >= (expected as Comparable),
  gt: (value, expected) => value != null && (value as Comparable) > (expected as Comparable),
  lt: (value, expected) => value != null && (value as Comparable) < (expected as Comparable),
  in: (value, expected: unknown[]) => expected.includes(value),
  notIn: (value, expected: unknown[]) => !expected.includes(value),
  not: (value, expected) => value !== expected,
};

/** Los filtros de Prisma que usa la app. Un operador desconocido hace fallar la prueba. */
function matches(row: object, where: Data): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'AND') return (condition as Data[]).every((w) => matches(row, w));
    if (key === 'OR') return (condition as Data[]).some((w) => matches(row, w));
    const value = (row as Data)[key];
    if (condition === null || typeof condition !== 'object') return value === condition;
    return Object.entries(condition).every(([op, expected]) => {
      if (!OPERATORS[op]) throw new Error(`Operador no soportado en fake-db: ${op}`);
      return OPERATORS[op](value, expected as never);
    });
  });
}

function updateRows(rows: object[], data: Data) {
  for (const row of rows as Data[]) {
    for (const [key, value] of Object.entries(data)) {
      const change = value as { increment?: number; decrement?: number } | null;
      if (change?.increment !== undefined) row[key] = (row[key] as number) + change.increment;
      else if (change?.decrement !== undefined) row[key] = (row[key] as number) - change.decrement;
      else row[key] = value;
    }
  }
  return { count: rows.length };
}

export function createFakeDb() {
  const state = {
    products: [] as FakeProduct[],
    orders: [] as Data[],
    orderItems: [] as FakeOrderItem[],
    coupons: [] as Data[],
    users: [] as Data[],
  };

  const sizesOf = (where: Data) => {
    const { productId, ...rest } = where;
    const sizes = state.products.find((p) => p.id === productId)?.sizes ?? [];
    return sizes.filter((s) => matches(s, rest));
  };

  const db = {
    product: {
      findMany: async ({ where }: { where: Data }) =>
        structuredClone(state.products.filter((p) => matches(p, where))),
      updateMany: async ({ where, data }: { where: Data; data: Data }) =>
        updateRows(state.products.filter((p) => matches(p, where)), data),
    },
    productSize: {
      count: async ({ where }: { where: Data }) => sizesOf(where).length,
      updateMany: async ({ where, data }: { where: Data; data: Data }) =>
        updateRows(sizesOf(where), data),
    },
    coupon: {
      findUnique: async ({ where }: { where: Data }) =>
        structuredClone(state.coupons.find((c) => matches(c, where)) ?? null),
      updateMany: async ({ where, data }: { where: Data; data: Data }) =>
        updateRows(state.coupons.filter((c) => matches(c, where)), data),
    },
    user: {
      findUnique: async ({ where }: { where: Data }) =>
        structuredClone(state.users.find((u) => matches(u, where)) ?? null),
    },
    orderItem: {
      findMany: async ({ where }: { where: Data }) =>
        structuredClone(state.orderItems.filter((i) => matches(i, where))),
    },
    order: {
      create: async ({ data }: { data: Data }) => {
        const { items, ...fields } = data as Data & { items: { create: FakeOrderItem[] } };
        const id = `o${state.orders.length + 1}`;
        const order = { id, status: 'PENDING', paymentStatus: 'PENDING', ...fields };
        state.orders.push(order);
        state.orderItems.push(...items.create.map((item) => ({ ...item, orderId: id })));
        return order;
      },
      findUnique: async ({ where }: { where: Data }) =>
        structuredClone(state.orders.find((o) => matches(o, where)) ?? null),
      findMany: async ({ where, take }: { where: Data; take?: number }) =>
        structuredClone(state.orders.filter((o) => matches(o, where)).slice(0, take)),
      updateMany: async ({ where, data }: { where: Data; data: Data }) =>
        updateRows(state.orders.filter((o) => matches(o, where)), data),
      update: async ({ where, data }: { where: Data; data: Data }) => {
        const order = state.orders.find((o) => matches(o, where));
        if (!order) throw new Error('Orden no encontrada');
        updateRows([order], data);
        return order;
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
