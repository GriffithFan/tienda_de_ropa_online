import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { CATEGORY_IMAGES } from '@/data/catalog-images';
import type { Category, Product } from '@/types';

/**
 * Lecturas del catalogo para paginas renderizadas en el servidor.
 * Si la base falla devuelven listas vacias: la pagina se muestra igual, sin
 * esa seccion.
 */

const PRODUCTS_PER_SECTION = 12;

const productInclude = {
  category: { select: { id: true, name: true, slug: true } },
  images: { orderBy: { order: 'asc' } },
  sizes: true,
  colors: true,
} satisfies Prisma.ProductInclude;

type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

function toProduct(row: ProductRow): Product {
  const price = Number(row.price);
  const compareAtPrice = row.compareAtPrice ? Number(row.compareAtPrice) : 0;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    price,
    originalPrice: compareAtPrice > price ? compareAtPrice : undefined,
    images: row.images.map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt || row.name,
    })),
    category: row.category,
    tags: row.tags,
    sizes: row.sizes.map((size) => ({ id: size.id, name: size.size })),
    colors: row.colors.map((color) => ({ id: color.id, name: color.name, hexCode: color.hex })),
    stock: {},
    sku: row.sku || '',
    featured: row.isFeatured,
    isNew: row.isNew,
    isOnSale: row.isOnSale,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function findProducts(where: Prisma.ProductWhereInput, take?: number): Promise<Product[]> {
  const rows = await prisma.product.findMany({
    where: { ...where, isActive: true },
    orderBy: { createdAt: 'desc' },
    take,
    include: productInclude,
  });
  return rows.map(toProduct);
}

async function findCategories(): Promise<Category[]> {
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { order: 'asc' },
    include: { _count: { select: { products: { where: { isActive: true } } } } },
  });

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description || undefined,
    image: row.image || CATEGORY_IMAGES[row.slug],
    productCount: row._count.products,
  }));
}

async function orEmpty<T>(query: Promise<T[]>): Promise<T[]> {
  try {
    return await query;
  } catch (error) {
    console.error('Error leyendo el catalogo:', error);
    return [];
  }
}

export async function getHomeCatalog() {
  const [newProducts, featuredProducts, saleProducts, categories] = await Promise.all([
    orEmpty(findProducts({ isNew: true }, PRODUCTS_PER_SECTION)),
    orEmpty(findProducts({ isFeatured: true }, PRODUCTS_PER_SECTION)),
    orEmpty(findProducts({ isOnSale: true }, PRODUCTS_PER_SECTION)),
    orEmpty(findCategories()),
  ]);

  return { newProducts, featuredProducts, saleProducts, categories };
}

export function getSaleProducts() {
  return orEmpty(findProducts({ isOnSale: true }));
}
