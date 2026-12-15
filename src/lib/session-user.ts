import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';

/**
 * Id del usuario con sesion iniciada, para asociarle el pedido y que aparezca
 * en "Mis pedidos". Sin sesion, o si la cuenta ya no existe, devuelve
 * undefined y el pedido queda como compra de invitado: leer la sesion nunca
 * hace fallar el checkout.
 */
export async function getCheckoutUserId(): Promise<string | undefined> {
  try {
    const session = await getServerSession(authOptions);
    const id = session?.user?.id;
    if (!id) return undefined;

    const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    return user?.id;
  } catch (error) {
    console.error('No se pudo leer la sesion del checkout:', error);
    return undefined;
  }
}
