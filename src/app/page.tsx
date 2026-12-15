import {
  HeroBanner,
  ProductCarousel,
  CategoryGrid,
  FeaturesSection,
} from '@/components/home';
import { bannerSlides } from '@/data/home';
import { getHomeCatalog } from '@/lib/catalog';

// Consulta la base en cada visita; nunca en tiempo de compilacion
export const dynamic = 'force-dynamic';

/**
 * Pagina de inicio de la tienda
 * Muestra banner, productos destacados, categorias y beneficios
 */
export default async function HomePage() {
  const { newProducts, featuredProducts, saleProducts, categories } = await getHomeCatalog();

  return (
    <>
      {/* Banner principal con carrusel */}
      <HeroBanner slides={bannerSlides} />

      {/* Productos nuevos */}
      <ProductCarousel
        title="Novedades"
        subtitle="Los ultimos disenos de nuestra coleccion"
        products={newProducts}
        viewAllLink="/productos?filter=new"
      />

      {/* Grid de categorias */}
      {categories.length > 0 && <CategoryGrid categories={categories} />}

      {/* Productos destacados */}
      <ProductCarousel
        title="Destacados"
        subtitle="Los mas elegidos por nuestra comunidad"
        products={featuredProducts}
        viewAllLink="/productos?filter=featured"
      />

      {/* Seccion de beneficios */}
      <FeaturesSection />

      {/* Ofertas */}
      {saleProducts.length > 0 && (
        <ProductCarousel
          title="Ofertas"
          subtitle="Aprovecha los mejores descuentos"
          products={saleProducts}
          viewAllLink="/ofertas"
        />
      )}
    </>
  );
}
