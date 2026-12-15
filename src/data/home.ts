import type { BannerSlide, Announcement } from '@/types';
import { SCENE_IMAGES } from '@/data/catalog-images';

/**
 * Slides del banner principal
 */
export const bannerSlides: BannerSlide[] = [
  {
    id: 'slide-1',
    title: 'Nueva Coleccion',
    subtitle: 'Descubri lo ultimo en streetwear japones',
    image: SCENE_IMAGES.tokyoNeon,
    mobileImage: SCENE_IMAGES.tokyoNeon,
    link: '/productos?filter=new',
    buttonText: 'Ver Novedades',
  },
  {
    id: 'slide-2',
    title: 'Hoodies Premium',
    subtitle: 'French Terry 320gsm - Maxima calidad',
    image: SCENE_IMAGES.hoodieHumo,
    mobileImage: SCENE_IMAGES.hoodieHumo,
    link: '/categoria/hoodies',
    buttonText: 'Explorar',
  },
  {
    id: 'slide-3',
    title: 'Ofertas de temporada',
    subtitle: 'Precios rebajados hasta agotar stock',
    image: SCENE_IMAGES.callejonTokyo,
    mobileImage: SCENE_IMAGES.callejonTokyo,
    link: '/ofertas',
    buttonText: 'Ver Ofertas',
  },
];

/**
 * Anuncios para la cinta superior
 */
export const announcements: Announcement[] = [
  { id: 'ann-1', text: 'ENVIOS GRATIS A TODO EL PAIS EN COMPRAS MAYORES A $150.000', isActive: true },
  { id: 'ann-2', text: '3 Y 6 CUOTAS SIN INTERES CON TODAS LAS TARJETAS', isActive: true },
  { id: 'ann-3', text: '25% OFF PAGANDO POR TRANSFERENCIA', isActive: true },
  { id: 'ann-4', text: '30% OFF RETIRANDO EN NUESTRO LOCAL', isActive: true },
  { id: 'ann-5', text: 'NUEVA COLECCION DISPONIBLE', link: '/productos?filter=new', isActive: true },
];
