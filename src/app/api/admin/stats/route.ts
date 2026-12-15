import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Variacion porcentual contra el periodo anterior; null si no hay con que comparar. */
function growth(current: number, previous: number) {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function GET(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token || token.role !== 'ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const thisMonth = { gte: startOfMonth };
    // Hasta el inicio de este mes, sin incluirlo: asi entra todo el ultimo dia del anterior
    const lastMonth = { gte: startOfLastMonth, lt: startOfMonth };

    const [
      totalProducts,
      totalOrders,
      totalUsers,
      pendingOrders,
      monthlyOrders,
      lastMonthOrders,
      monthlyOrderCount,
      lastMonthOrderCount,
      recentOrders,
      topProducts,
      lowStockProducts,
      statusCounts,
    ] = await Promise.all([
      prisma.product.count({ where: { isActive: true } }),
      prisma.order.count(),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.order.count({ where: { status: 'PENDING' } }),
      prisma.order.findMany({
        where: { createdAt: thisMonth, paymentStatus: 'APPROVED' },
        select: { total: true },
      }),
      prisma.order.findMany({
        where: { createdAt: lastMonth, paymentStatus: 'APPROVED' },
        select: { total: true },
      }),
      prisma.order.count({ where: { createdAt: thisMonth } }),
      prisma.order.count({ where: { createdAt: lastMonth } }),
      prisma.order.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          total: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.orderItem.groupBy({
        by: ['productId'],
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      }),
      prisma.product.findMany({
        where: { stock: { lte: 10 }, isActive: true },
        take: 10,
        orderBy: { stock: 'asc' },
        select: { id: true, name: true, slug: true, stock: true },
      }),
      prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const monthlyRevenue = monthlyOrders.reduce((sum, order) => sum + Number(order.total), 0);
    const lastMonthRevenue = lastMonthOrders.reduce((sum, order) => sum + Number(order.total), 0);

    const topProductIds = topProducts.map((p) => p.productId);
    const topProductDetails = await prisma.product.findMany({
      where: { id: { in: topProductIds } },
      select: { id: true, name: true, slug: true },
    });

    const topProductsWithDetails = topProducts.map((p) => ({
      ...p,
      product: topProductDetails.find((d: { id: string }) => d.id === p.productId),
    }));

    return NextResponse.json({
      totalProducts: totalProducts || 0,
      totalOrders: totalOrders || 0,
      totalUsers: totalUsers || 0,
      pendingOrders: pendingOrders || 0,
      monthlyRevenue,
      lastMonthRevenue,
      revenueGrowth: growth(monthlyRevenue, lastMonthRevenue),
      monthlyOrders: monthlyOrderCount,
      ordersGrowth: growth(monthlyOrderCount, lastMonthOrderCount),
      recentOrders: recentOrders.map((order) => ({
        ...order,
        total: Number(order.total),
      })),
      topProducts: topProductsWithDetails,
      lowStockProducts,
      ordersByStatus: Object.fromEntries(
        statusCounts.map((row) => [row.status, row._count._all])
      ),
    });
  } catch (error) {
    console.error('Error obteniendo estadisticas:', error);
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
