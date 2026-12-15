# Assets Estáticos

Este directorio contiene los recursos estáticos del sitio.

---

## Estructura

### /images
Imágenes generales del sitio.

### /products
Fotos de las prendas con estampa o bordado propio.
- Nomenclatura: `{slug}-{numero}.webp`
- Ejemplo: `remera-dragon-spirit-1.webp`

El resto de las fotos (productos, categorías y banner) son de Unsplash. Todas
están listadas en `src/data/catalog-images.ts`. Después de cambiarlas,
`npm run db:images` muestra qué se actualizaría en la base y
`npm run db:images -- --apply` lo aplica.

### /icons
Iconos personalizados y logos de métodos de pago (Visa, American Express y
Mercado Pago salen de [Simple Icons](https://simpleicons.org), CC0).

### /logos
Logo de la marca en diferentes formatos.

---

## Especificaciones

### Productos
- Formato: JPG o WebP
- Tamaño: 800x1067px (ratio 3:4)
- Peso máximo: 200KB

### Banners
- Formato: JPG o WebP
- Desktop: 1920x800px
- Mobile: 768x600px
- Peso máximo: 300KB

### Categorías
- Formato: JPG o WebP
- Tamaño: 600x800px
- Peso máximo: 150KB

### Iconos
- Formato: SVG (preferido) o PNG
- Tamaño: 64x64px
- Fondo: Transparente
