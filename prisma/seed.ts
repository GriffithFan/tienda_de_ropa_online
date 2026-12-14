import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { CATEGORY_IMAGES, PRODUCT_IMAGES } from '../src/data/catalog-images';

const prisma = new PrismaClient();

const MIN_ADMIN_PASSWORD_LENGTH = 12;

/**
 * Crea el usuario admin si todavia no existe. Nunca modifica uno existente.
 * Sin SEED_ADMIN_PASSWORD genera una contrasena aleatoria y la muestra una
 * sola vez por consola.
 */
async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL || 'admin@kurostore.com';

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin user already exists, left unchanged: ${email}`);
    return;
  }

  const envPassword = process.env.SEED_ADMIN_PASSWORD;
  if (envPassword && envPassword.length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(
      `SEED_ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters long`
    );
  }

  const password = envPassword || randomBytes(18).toString('base64url');

  await prisma.user.create({
    data: {
      email,
      password: await bcrypt.hash(password, 12),
      firstName: 'Admin',
      lastName: 'KURO',
      role: 'ADMIN',
    },
  });

  console.log('Admin user created:', email);
  if (!envPassword) {
    console.log(`Generated admin password (shown only once): ${password}`);
  }
}

async function main() {
  console.log('Seeding database...');

  await seedAdmin();

  // Crear categorias
  const categoriesData = [
    { name: 'Remeras', slug: 'remeras', description: 'Remeras con disenos unicos', order: 1, image: CATEGORY_IMAGES.remeras },
    { name: 'Hoodies', slug: 'hoodies', description: 'Hoodies y buzos oversize', order: 2, image: CATEGORY_IMAGES.hoodies },
    { name: 'Pants', slug: 'pants', description: 'Pantalones cargo y joggers', order: 3, image: CATEGORY_IMAGES.pants },
    { name: 'Shorts', slug: 'shorts', description: 'Shorts y bermudas', order: 4, image: CATEGORY_IMAGES.shorts },
    { name: 'Accesorios', slug: 'accesorios', description: 'Gorras, bolsos y mas', order: 5, image: CATEGORY_IMAGES.accesorios },
    { name: 'Calzado', slug: 'calzado', description: 'Zapatillas y botas', order: 6, image: CATEGORY_IMAGES.calzado },
  ];

  for (const cat of categoriesData) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: cat,
      create: cat,
    });
  }
  console.log('Categories created');

  // Obtener categorias
  const remerasCategory = await prisma.category.findUnique({ where: { slug: 'remeras' } });
  const hoodiesCategory = await prisma.category.findUnique({ where: { slug: 'hoodies' } });
  const pantsCategory = await prisma.category.findUnique({ where: { slug: 'pants' } });
  const shortsCategory = await prisma.category.findUnique({ where: { slug: 'shorts' } });
  const accesoriosCategory = await prisma.category.findUnique({ where: { slug: 'accesorios' } });
  const calzadoCategory = await prisma.category.findUnique({ where: { slug: 'calzado' } });

  if (remerasCategory && hoodiesCategory && pantsCategory && shortsCategory && accesoriosCategory && calzadoCategory) {
    // Limpiar productos existentes para recrear con imagenes nuevas
    await prisma.productImage.deleteMany({});
    await prisma.productSize.deleteMany({});
    await prisma.productColor.deleteMany({});
    await prisma.product.deleteMany({});
    console.log('Existing products cleared');

    // Productos de Remeras
    const remerasProducts = [
      {
        name: 'Remera Dragon Spirit',
        slug: 'remera-dragon-spirit',
        description: 'Remera oversize con estampado de dragon japones. Algodon 100%, ideal para un look streetwear autentico.',
        price: 25000,
        compareAtPrice: 32000,
        categoryId: remerasCategory.id,
        stock: 50,
        isNew: true,
        isFeatured: true,
        isOnSale: true,
        tags: ['dragon', 'japones', 'oversize'],
      },
      {
        name: 'Remera Kanji Dark',
        slug: 'remera-kanji-dark',
        description: 'Remera negra con kanjis en blanco. Corte relajado, perfecta para combinar con cualquier outfit.',
        price: 22000,
        categoryId: remerasCategory.id,
        stock: 35,
        isNew: true,
        tags: ['kanji', 'minimalista'],
      },
      {
        name: 'Remera Oni Mask',
        slug: 'remera-oni-mask',
        description: 'Remera con estampado de mascara Oni tradicional. Diseno exclusivo, edicion limitada.',
        price: 28000,
        categoryId: remerasCategory.id,
        stock: 20,
        isFeatured: true,
        tags: ['oni', 'mascara', 'tradicional'],
      },
    ];

    // Productos de Hoodies
    const hoodiesProducts = [
      {
        name: 'Hoodie Shadow Black',
        slug: 'hoodie-shadow-black',
        description: 'Hoodie oversize negro con capucha doble. Interior afelpado, ideal para el invierno.',
        price: 45000,
        compareAtPrice: 55000,
        categoryId: hoodiesCategory.id,
        stock: 30,
        isNew: true,
        isFeatured: true,
        isOnSale: true,
        tags: ['oversize', 'negro', 'invierno'],
      },
      {
        name: 'Hoodie Street Art',
        slug: 'hoodie-street-art',
        description: 'Hoodie con estampado de graffiti en la espalda. Algodon premium, ajuste regular.',
        price: 42000,
        categoryId: hoodiesCategory.id,
        stock: 25,
        tags: ['graffiti', 'urbano'],
      },
    ];

    // Productos de Pants
    const pantsProducts = [
      {
        name: 'Cargo Pants Tactical',
        slug: 'cargo-pants-tactical',
        description: 'Pantalon cargo con multiples bolsillos. Tela resistente, perfecto para el dia a dia.',
        price: 38000,
        categoryId: pantsCategory.id,
        stock: 40,
        isNew: true,
        isFeatured: true,
        tags: ['cargo', 'tactico', 'streetwear'],
      },
      {
        name: 'Jogger Urban Fit',
        slug: 'jogger-urban-fit',
        description: 'Jogger con ajuste en los tobillos. Tela elastizada, comodidad maxima.',
        price: 32000,
        compareAtPrice: 38000,
        categoryId: pantsCategory.id,
        stock: 35,
        isOnSale: true,
        tags: ['jogger', 'comodo'],
      },
    ];

    // Productos de Shorts
    const shortsProducts = [
      {
        name: 'Short Mesh Basketball',
        slug: 'short-mesh-basketball',
        description: 'Short de malla estilo basketball. Ligero y transpirable.',
        price: 18000,
        categoryId: shortsCategory.id,
        stock: 45,
        isNew: true,
        tags: ['basketball', 'deportivo'],
      },
    ];

    // Productos de Accesorios
    const accesoriosProducts = [
      {
        name: 'Gorra Snapback Classic',
        slug: 'gorra-snapback-classic',
        description: 'Gorra snapback con logo bordado. Ajuste universal.',
        price: 12000,
        categoryId: accesoriosCategory.id,
        stock: 60,
        isFeatured: true,
        tags: ['gorra', 'snapback'],
      },
      {
        name: 'Mochila Urban Carrier',
        slug: 'mochila-urban-carrier',
        description: 'Mochila con compartimento para laptop. Resistente al agua.',
        price: 35000,
        categoryId: accesoriosCategory.id,
        stock: 20,
        isNew: true,
        tags: ['mochila', 'laptop'],
      },
    ];

    // Productos de Calzado
    const calzadoProducts = [
      {
        name: 'Sneakers Urban Runner',
        slug: 'sneakers-urban-runner',
        description: 'Zapatillas urbanas con suela chunky. Comodidad y estilo.',
        price: 55000,
        compareAtPrice: 68000,
        categoryId: calzadoCategory.id,
        stock: 25,
        isFeatured: true,
        isOnSale: true,
        tags: ['sneakers', 'chunky'],
      },
      {
        name: 'High Tops Street',
        slug: 'high-tops-street',
        description: 'Zapatillas bota alta estilo street. Cuero sintetico premium.',
        price: 48000,
        categoryId: calzadoCategory.id,
        stock: 30,
        isNew: true,
        tags: ['high-tops', 'bota'],
      },
    ];

    const allProducts = [
      ...remerasProducts,
      ...hoodiesProducts,
      ...pantsProducts,
      ...shortsProducts,
      ...accesoriosProducts,
      ...calzadoProducts,
    ];

    for (const prod of allProducts) {
      const product = await prisma.product.upsert({
        where: { slug: prod.slug },
        update: prod,
        create: prod,
      });

      // Agregar imagenes
      await prisma.productImage.deleteMany({ where: { productId: product.id } });
      await prisma.productImage.createMany({
        data: PRODUCT_IMAGES[prod.slug].map((url, index) => ({
          productId: product.id,
          url,
          alt: prod.name,
          order: index,
        })),
      });

      // Agregar talles
      const sizes = ['XS', 'S', 'M', 'L', 'XL'];
      for (const size of sizes) {
        await prisma.productSize.upsert({
          where: { id: `${product.id}-${size}` },
          update: { stock: 10 },
          create: { id: `${product.id}-${size}`, productId: product.id, size, stock: 10 },
        });
      }

      // Agregar colores
      const colors = [
        { name: 'Negro', hex: '#000000' },
        { name: 'Blanco', hex: '#FFFFFF' },
      ];
      for (const color of colors) {
        await prisma.productColor.upsert({
          where: { id: `${product.id}-${color.name}` },
          update: color,
          create: { id: `${product.id}-${color.name}`, productId: product.id, ...color },
        });
      }
    }
    console.log('Products created: ' + allProducts.length + ' items');
  }

  console.log('Database seeded successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
