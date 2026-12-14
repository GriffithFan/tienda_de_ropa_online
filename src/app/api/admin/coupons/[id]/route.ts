import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import prisma from '@/lib/prisma';
import { couponData, serializeCoupon, updateCouponSchema } from '@/lib/coupons';

/** El codigo no se edita: los pedidos lo guardan para devolver el uso si se cancelan. */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token || token.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const validation = updateCouponSchema.safeParse(await request.json());
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.errors[0].message }, { status: 400 });
    }

    const coupon = await prisma.coupon.update({
      where: { id: params.id },
      data: couponData(validation.data),
    });
    return NextResponse.json({ coupon: serializeCoupon(coupon) });
  } catch (error) {
    console.error('Error actualizando cupon:', error);
    return NextResponse.json({ error: 'Error al actualizar el cupon' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token || token.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    await prisma.coupon.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error eliminando cupon:', error);
    return NextResponse.json({ error: 'Error al eliminar el cupon' }, { status: 500 });
  }
}
