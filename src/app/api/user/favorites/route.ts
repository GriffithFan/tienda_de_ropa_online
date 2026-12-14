import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const slugsSchema = z.object({
  slugs: z.array(z.string().min(1).max(200)).min(1).max(200),
});

async function getUserId() {
  const session = await getServerSession(authOptions);
  return session?.user?.id;
}

async function listSlugs(userId: string) {
  const favorites = await prisma.favorite.findMany({
    where: { userId, product: { isActive: true } },
    orderBy: { createdAt: 'asc' },
    select: { product: { select: { slug: true } } },
  });
  return favorites.map((favorite) => favorite.product.slug);
}

/** Valida sesion y slugs, ejecuta el cambio y responde la lista actualizada. */
async function handleChange(
  request: NextRequest,
  change: (userId: string, slugs: string[]) => Promise<unknown>
) {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const validation = slugsSchema.safeParse(await request.json().catch(() => null));
    if (!validation.success) {
      return NextResponse.json({ error: 'Datos invalidos' }, { status: 400 });
    }

    await change(userId, validation.data.slugs);
    return NextResponse.json({ slugs: await listSlugs(userId) });
  } catch (error) {
    console.error('Error actualizando favoritos:', error);
    return NextResponse.json({ error: 'Error al actualizar favoritos' }, { status: 500 });
  }
}

export async function GET() {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    return NextResponse.json({ slugs: await listSlugs(userId) });
  } catch (error) {
    console.error('Error obteniendo favoritos:', error);
    return NextResponse.json({ error: 'Error al obtener favoritos' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return handleChange(request, async (userId, slugs) => {
    const products = await prisma.product.findMany({
      where: { slug: { in: slugs }, isActive: true },
      select: { id: true },
    });
    await prisma.favorite.createMany({
      data: products.map(({ id }) => ({ userId, productId: id })),
      skipDuplicates: true,
    });
  });
}

export async function DELETE(request: NextRequest) {
  return handleChange(request, (userId, slugs) =>
    prisma.favorite.deleteMany({ where: { userId, product: { slug: { in: slugs } } } })
  );
}
