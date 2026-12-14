import { PrismaClient } from '@prisma/client';
import { CATEGORY_IMAGES, PRODUCT_IMAGES } from '../src/data/catalog-images';

/**
 * Actualiza solo las fotos de una base ya cargada, sin tocar productos, stock
 * ni pedidos (el seed, en cambio, borra y recrea el catalogo).
 *
 *   npm run db:images              muestra que cambiaria, no escribe
 *   npm run db:images -- --apply   aplica los cambios en una transaccion
 *
 * Las rutas /products/... tienen que estar publicadas antes de aplicarlo.
 */
const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');

async function main() {
  const [categories, products] = await Promise.all([
    prisma.category.findMany({
      where: { slug: { in: Object.keys(CATEGORY_IMAGES) } },
      select: { id: true, slug: true, image: true },
    }),
    prisma.product.findMany({
      where: { slug: { in: Object.keys(PRODUCT_IMAGES) } },
      select: {
        id: true,
        slug: true,
        name: true,
        images: { orderBy: { order: 'asc' }, select: { url: true } },
      },
    }),
  ]);

  const staleCategories = categories.filter((c) => c.image !== CATEGORY_IMAGES[c.slug]);
  const staleProducts = products.filter(
    (p) => p.images.map((image) => image.url).join('\n') !== PRODUCT_IMAGES[p.slug].join('\n')
  );

  for (const c of staleCategories) console.log(`categoria ${c.slug}: cambia la portada`);
  for (const p of staleProducts) {
    console.log(`producto ${p.slug}: ${p.images.length} fotos -> ${PRODUCT_IMAGES[p.slug].length}`);
  }

  if (staleCategories.length + staleProducts.length === 0) {
    console.log('Las fotos ya estan al dia.');
    return;
  }

  if (!apply) {
    console.log('Simulacion: no se escribio nada. Para aplicar: npm run db:images -- --apply');
    return;
  }

  await prisma.$transaction([
    ...staleCategories.map((c) =>
      prisma.category.update({ where: { id: c.id }, data: { image: CATEGORY_IMAGES[c.slug] } })
    ),
    prisma.productImage.deleteMany({ where: { productId: { in: staleProducts.map((p) => p.id) } } }),
    prisma.productImage.createMany({
      data: staleProducts.flatMap((p) =>
        PRODUCT_IMAGES[p.slug].map((url, order) => ({ productId: p.id, url, alt: p.name, order }))
      ),
    }),
  ]);
  console.log(`Listo: ${staleCategories.length} categorias y ${staleProducts.length} productos.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
