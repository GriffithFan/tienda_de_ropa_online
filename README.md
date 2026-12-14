# KURO E-commerce Platform

[![CI](https://github.com/GriffithFan/tienda_de_ropa_online/actions/workflows/ci.yml/badge.svg)](https://github.com/GriffithFan/tienda_de_ropa_online/actions/workflows/ci.yml)

Plataforma de e-commerce completa para tienda de ropa alternativa y streetwear japonés. Desarrollada con Next.js 14, TypeScript y PostgreSQL.

**Demo:** [tienda-de-ropa-online.vercel.app](https://tienda-de-ropa-online.vercel.app)

---

## Stack Tecnológico

| Categoría | Tecnología |
|-----------|------------|
| Framework | Next.js 14 (App Router) |
| Lenguaje | TypeScript 5 |
| Estilos | Tailwind CSS 3 |
| Base de Datos | PostgreSQL 17 (Neon) |
| ORM | Prisma 6 |
| Autenticación | NextAuth.js 4 |
| Pagos | MercadoPago SDK |
| Emails | Resend |
| Imágenes | Cloudinary |
| Estado | Zustand |
| Animaciones | Framer Motion |

---

## Características

### Frontend
- Diseño dark minimalista con paleta de colores zinc/negro
- Diseño responsive para móvil, tablet y desktop
- Renderizado híbrido SSR/SSG para SEO y performance
- Animaciones fluidas con Framer Motion

### E-commerce
- Catálogo de productos con categorías, variantes de talle y color
- Carrito persistente en localStorage
- Checkout multi-paso: Datos, Envío, Pago, Confirmación
- Sistema de favoritos
- Filtros avanzados por categoría, precio, talle, color
- Cupones de descuento con vigencia, compra mínima y límite de usos

### Pagos
- Integración completa con MercadoPago
- Soporte para tarjetas de crédito/débito
- Transferencia bancaria con descuento del 25%
- Webhooks para notificaciones automáticas de pago

### Usuarios
- Autenticación con NextAuth.js
- Login con email/contraseña
- OAuth con Google
- Perfiles de usuario con historial de pedidos
- Sistema de roles (Usuario/Admin)

### Panel de Administración
- Dashboard con métricas y estadísticas
- CRUD completo de productos con imágenes
- Gestión de categorías
- Control de inventario por variante
- Gestión de pedidos con estados
- Gestión de usuarios y roles

### Comunicaciones
- Emails transaccionales con Resend
- Confirmación de pedido
- Notificaciones de envío
- Formulario de contacto

---

## Estructura del Proyecto

```
src/
├── app/                    # App Router (Next.js 14)
│   ├── admin/              # Panel de administración
│   │   ├── productos/      # CRUD de productos
│   │   ├── pedidos/        # Gestión de pedidos
│   │   ├── usuarios/       # Gestión de usuarios
│   │   └── categorias/     # Gestión de categorías
│   ├── api/                # API Routes
│   │   ├── admin/          # Endpoints protegidos
│   │   ├── auth/           # NextAuth endpoints
│   │   ├── products/       # Productos públicos
│   │   ├── checkout/       # Proceso de pago
│   │   └── webhooks/       # MercadoPago webhooks
│   ├── auth/               # Login / Registro
│   ├── checkout/           # Flujo de compra
│   ├── cuenta/             # Área de usuario
│   ├── categoria/[slug]/   # Páginas de categoría
│   └── producto/[slug]/    # Páginas de producto
├── components/             # Componentes React
│   ├── cart/               # Carrito de compras
│   ├── home/               # Componentes del home
│   ├── layout/             # Header, Footer
│   ├── products/           # Cards, grids, filtros
│   └── admin/              # Componentes del admin
├── lib/                    # Utilidades
│   ├── prisma.ts           # Cliente Prisma
│   ├── auth.ts             # Configuración NextAuth
│   ├── cloudinary.ts       # Upload de imágenes
│   ├── mercadopago.ts      # SDK MercadoPago
│   └── utils.ts            # Helpers
├── store/                  # Estado global (Zustand)
├── types/                  # Tipos TypeScript
└── styles/                 # CSS global
```

---

## Instalación

### Prerrequisitos

- Node.js 18+
- PostgreSQL (o cuenta en Neon.tech)
- Cuentas en: Cloudinary, Resend, MercadoPago

### 1. Clonar el repositorio

```bash
git clone https://github.com/GriffithFan/tienda_de_ropa_online.git
cd tienda_de_ropa_online
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Configurar variables de entorno

```bash
cp .env.example .env
```

Editar `.env` con las credenciales correspondientes:

```env
# Base de Datos
DATABASE_URL="postgresql://user:pass@host:5432/db"

# Admin inicial que crea el seed (opcional)
SEED_ADMIN_EMAIL="..."
SEED_ADMIN_PASSWORD="..."

# NextAuth
NEXTAUTH_SECRET="secret-key-generada"
NEXTAUTH_URL="http://localhost:3000"

# Google OAuth (opcional)
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."

# MercadoPago
MERCADOPAGO_ACCESS_TOKEN="..."
NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY="..."

# Cloudinary
CLOUDINARY_CLOUD_NAME="..."
CLOUDINARY_API_KEY="..."
CLOUDINARY_API_SECRET="..."

# Resend
RESEND_API_KEY="..."
```

### 4. Configurar base de datos

```bash
npx prisma db push
npx prisma db seed
```

El seed es para bases de desarrollo: **borra y vuelve a crear el catálogo**. No ejecutarlo sobre una base con datos reales.

### 5. Iniciar servidor de desarrollo

```bash
npm run dev
```

Acceder a [http://localhost:3000](http://localhost:3000)

---

## Acceso de Administrador

El demo público no comparte credenciales de administración. Para probar el panel en una instalación local:

- El seed crea un usuario ADMIN con `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD` (mínimo 12 caracteres).
- Sin `SEED_ADMIN_EMAIL` usa `admin@kurostore.com`. Sin `SEED_ADMIN_PASSWORD` genera una contraseña aleatoria y la muestra una sola vez por consola.
- Si el usuario ya existe, el seed no lo modifica.

## Pagos en el Demo

MercadoPago está en modo sandbox a propósito: el demo no cobra dinero real y los pagos se prueban con las [tarjetas de prueba de MercadoPago](https://www.mercadopago.com.ar/developers/es/docs/your-integrations/test/cards).

---

## Páginas Disponibles

### Públicas
| Ruta | Descripción |
|------|-------------|
| `/` | Página principal |
| `/productos` | Catálogo con filtros |
| `/categoria/[slug]` | Productos por categoría |
| `/producto/[slug]` | Detalle de producto |
| `/ofertas` | Productos en descuento |
| `/contacto` | Formulario de contacto |
| `/guia-de-talles` | Tabla de medidas |

### Usuario
| Ruta | Descripción |
|------|-------------|
| `/auth/login` | Iniciar sesión |
| `/auth/registro` | Crear cuenta |
| `/perfil` | Perfil de usuario |
| `/favoritos` | Lista de favoritos |
| `/checkout` | Proceso de compra |

### Administración
| Ruta | Descripción |
|------|-------------|
| `/admin` | Dashboard |
| `/admin/productos` | Gestión de productos |
| `/admin/pedidos` | Gestión de pedidos |
| `/admin/cupones` | Gestión de cupones |
| `/admin/usuarios` | Gestión de usuarios |
| `/admin/categorias` | Gestión de categorías |

---

## API Endpoints

### Productos
```
GET  /api/products          # Lista con filtros y paginación
GET  /api/products/[slug]   # Detalle de producto
```

### Checkout
```
POST /api/checkout/mercadopago  # Crear preferencia de pago
POST /api/orders/transfer       # Orden por transferencia
POST /api/coupons/validate      # Validar un cupón
```

### Admin (requiere autenticación)
```
GET/POST   /api/admin/products      # CRUD productos
PUT/DELETE /api/admin/products/[id] # Actualizar/eliminar
GET/PUT    /api/admin/orders/[id]   # Gestión de pedidos
```

### Webhooks
```
POST /api/webhooks/mercadopago  # Notificaciones de pago
```

---

## Build y Deploy

### Producción local

```bash
npm run build
npm run start
```

### Vercel

1. Conectar repositorio en vercel.com
2. Configurar variables de entorno en el dashboard
3. Deploy automático en cada push a main

Variables requeridas en producción:
- `NEXTAUTH_URL` con el dominio de producción
- `DATABASE_URL` con la base de datos de producción
- Credenciales de producción de MercadoPago
- `MERCADOPAGO_WEBHOOK_SECRET`, para que el webhook valide la firma
- `CRON_SECRET`, para la tarea que libera pedidos vencidos

### Cupones

Un cupón no se suma al descuento por transferencia o efectivo: se aplica el mayor de los dos, y si gana el del medio de pago el cupón no se gasta. Si el pedido se cancela, el uso vuelve al cupón.

### Reserva de stock

El stock se descuenta al crear el pedido y vuelve si el pedido se cancela, se reembolsa o vence sin pagarse: 60 minutos para MercadoPago, 48 horas para transferencia y efectivo. Los vencidos se liberan al iniciar cada checkout y, como respaldo, con una tarea diaria de Vercel Cron.

---

## Personalización

### Colores (tailwind.config.ts)

```typescript
colors: {
  background: { DEFAULT: '#0a0a0a', secondary: '#141414' },
  surface: { DEFAULT: '#1a1a1a', hover: '#252525' },
  accent: { DEFAULT: '#ffffff', muted: '#a0a0a0' },
}
```

### Tipografías

- **Inter** - Texto general
- **Space Grotesk** - Títulos y logo

---

## Licencia

MIT License - Disponible para uso comercial.

---

## Contacto

- GitHub: [@GriffithFan](https://github.com/GriffithFan)
