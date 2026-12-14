import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import prisma from '@/lib/prisma';
import { couponData, createCouponSchema, serializeCoupon } from '@/lib/coupons';

export async function GET(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token || token.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const coupons = await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
    return NextResponse.json({ coupons: coupons.map(serializeCoupon) });
  } catch (error) {
    console.error('Error obteniendo cupones:', error);
    return NextResponse.json({ error: 'Error al obtener cupones' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token || token.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const validation = createCouponSchema.safeParse(await request.json());
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.errors[0].message }, { status: 400 });
    }

    const { code, ...terms } = validation.data;
    if (await prisma.coupon.findUnique({ where: { code } })) {
      return NextResponse.json({ error: 'Ya existe un cupon con ese codigo' }, { status: 400 });
    }

    const coupon = await prisma.coupon.create({ data: { code, ...couponData(terms) } });
    return NextResponse.json({ coupon: serializeCoupon(coupon) }, { status: 201 });
  } catch (error) {
    console.error('Error creando cupon:', error);
    return NextResponse.json({ error: 'Error al crear el cupon' }, { status: 500 });
  }
}
