import { NextRequest, NextResponse } from 'next/server';
import { releaseExpiredOrders } from '@/lib/stock';

export const dynamic = 'force-dynamic';

/**
 * GET /api/cron/release-orders
 * Cancela pedidos impagos vencidos y devuelve su stock. Lo llama Vercel Cron,
 * que manda CRON_SECRET en el header Authorization.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;

  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  try {
    return NextResponse.json({ released: await releaseExpiredOrders(25) });
  } catch (error) {
    console.error('Error liberando pedidos vencidos:', error);
    return NextResponse.json({ error: 'Error al liberar pedidos' }, { status: 500 });
  }
}
