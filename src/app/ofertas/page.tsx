import { getSaleProducts } from '@/lib/catalog';
import { OfertasContent } from './ofertas-content';

// Consulta la base en cada visita; nunca en tiempo de compilacion
export const dynamic = 'force-dynamic';

/**
 * Pagina de Ofertas
 * Muestra los productos marcados en oferta
 */
export default async function OfertasPage() {
  return <OfertasContent products={await getSaleProducts()} />;
}
