/**
 * Fotos del catalogo: unica fuente para el seed, la home y el script que
 * actualiza una base ya cargada (prisma/update-images.ts).
 *
 * Las prendas con estampa o bordado propio usan archivos de public/products;
 * el resto son fotos de Unsplash recortadas sobre el producto que se vende.
 * La segunda foto es siempre de la misma prenda: la tarjeta cambia a ella al
 * pasar el mouse.
 */

interface Crop {
  /** Punto que queda centrado, de 0 a 1 sobre cada eje de la foto original */
  x?: number;
  y?: number;
  zoom?: number;
}

function unsplash(id: string, width: number, height: number, crop: Crop = {}) {
  const { x = 0.5, y = 0.5, zoom = 1 } = crop;
  const params = new URLSearchParams({
    auto: 'format',
    fit: 'crop',
    crop: 'focalpoint',
    'fp-x': String(x),
    'fp-y': String(y),
    'fp-z': String(zoom),
    w: String(width),
    h: String(height),
    q: '80',
  });
  return `https://images.unsplash.com/photo-${id}?${params}`;
}

const product = (id: string, crop?: Crop) => unsplash(id, 1200, 1600, crop);
const category = (id: string, crop?: Crop) => unsplash(id, 900, 1200, crop);
const banner = (id: string, crop?: Crop) => unsplash(id, 1920, 1080, crop);

const PHOTOS = {
  hoodieNegro: '1647768617268-06697e8a91d4',
  hoodieNegroEspalda: '1648320397369-85ab3fa368bc',
  hoodieCalavera: '1609873814058-a8928924184a',
  hoodieHumo: '1509942774463-acf339cf87d5',
  cargoNegro: '1644955734676-9f24f7d4f929',
  jogger: '1762575910569-46971cd69df3',
  short: '1598151612582-aa40fb3237b4',
  mochila: '1581605405669-fcdf81165afa',
  zapatillaChunky: '1595341888016-a392ef81b7de',
  botaRoja: '1607522370275-f14206abe5d3',
};

/** Fotos por slug de producto */
export const PRODUCT_IMAGES: Record<string, string[]> = {
  'remera-dragon-spirit': [
    '/products/remera-dragon-spirit-1.webp',
    '/products/remera-dragon-spirit-2.webp',
  ],
  'remera-kanji-dark': [
    '/products/remera-kanji-dark-1.webp',
    '/products/remera-kanji-dark-2.webp',
  ],
  'remera-oni-mask': [
    '/products/remera-oni-mask-1.webp',
    '/products/remera-oni-mask-2.webp',
  ],
  'hoodie-shadow-black': [
    product(PHOTOS.hoodieNegro, { x: 0.55, zoom: 1.15 }),
    product(PHOTOS.hoodieNegroEspalda, { x: 0.6, y: 0.45, zoom: 1.1 }),
  ],
  'hoodie-street-art': [
    product(PHOTOS.hoodieCalavera, { y: 0.55, zoom: 1.1 }),
    product(PHOTOS.hoodieCalavera, { x: 0.46, y: 0.52, zoom: 2.3 }),
  ],
  'cargo-pants-tactical': [
    product(PHOTOS.cargoNegro, { y: 0.62, zoom: 1.6 }),
    product(PHOTOS.cargoNegro, { x: 0.48, y: 0.68, zoom: 2.8 }),
  ],
  'jogger-urban-fit': [
    product(PHOTOS.jogger, { y: 0.6, zoom: 1.25 }),
    product(PHOTOS.jogger, { x: 0.42, y: 0.72, zoom: 2.2 }),
  ],
  'short-mesh-basketball': [
    product(PHOTOS.short, { y: 0.45, zoom: 1.5 }),
    product(PHOTOS.short, { x: 0.52, y: 0.46, zoom: 3.2 }),
  ],
  'gorra-snapback-classic': [
    '/products/gorra-snapback-classic-1.webp',
    '/products/gorra-snapback-classic-2.webp',
  ],
  'mochila-urban-carrier': [
    product(PHOTOS.mochila, { zoom: 1.2 }),
    product(PHOTOS.mochila, { y: 0.55, zoom: 2.2 }),
  ],
  'sneakers-urban-runner': [
    product(PHOTOS.zapatillaChunky),
    product(PHOTOS.zapatillaChunky, { x: 0.4, y: 0.52, zoom: 1.8 }),
  ],
  'high-tops-street': [
    product(PHOTOS.botaRoja, { x: 0.33, y: 0.55 }),
    product(PHOTOS.botaRoja, { x: 0.25, y: 0.4, zoom: 1.8 }),
  ],
};

/** Portada por slug de categoria */
export const CATEGORY_IMAGES: Record<string, string> = {
  remeras: category('1576871337622-98d48d1cf531'),
  hoodies: category(PHOTOS.hoodieHumo, { y: 0.45 }),
  pants: category('1552902865-b72c031ac5ea', { y: 0.55, zoom: 1.1 }),
  shorts: category('1589910107389-21b7ad93b8f2', { x: 0.35, y: 0.55, zoom: 1.5 }),
  accesorios: category('1553062407-98eeb64c6a62'),
  calzado: category('1552346154-21d32810aba3', { x: 0.6 }),
};

/** Fotos de ambiente: banner principal y paginas institucionales */
export const SCENE_IMAGES = {
  tokyoNeon: banner('1540959733332-eab4deabeeaf', { y: 0.6 }),
  hoodieHumo: banner(PHOTOS.hoodieHumo, { y: 0.36 }),
  callejonTokyo: banner('1554797589-7241bb691973', { y: 0.62 }),
  streetwear: unsplash('1523398002811-999ca8dec234', 1000, 1000, { y: 0.42 }),
};

/**
 * Version apaisada de una foto de Unsplash, para cabeceras anchas. Conserva el
 * punto de foco del recorte original; las URLs de otros origenes no cambian.
 */
export function wideVersion(url: string, width = 1920, height = 640): string {
  if (!url.startsWith('https://images.unsplash.com/')) return url;
  const wide = new URL(url);
  wide.searchParams.set('fit', 'crop');
  wide.searchParams.set('w', String(width));
  wide.searchParams.set('h', String(height));
  return wide.toString();
}
