'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Truck,
  User,
  Check,
  ShoppingBag,
  Building2,
  Banknote,
} from 'lucide-react';
import { PaymentLogos } from '@/components/layout';
import { useCartStore } from '@/store';
import { formatPrice, cn } from '@/lib/utils';
import { PAYMENT_CONFIG, SHIPPING_CONFIG } from '@/lib/constants';
import { resolveDiscount, type CouponTerms, type OrderPaymentMethod } from '@/lib/pricing';
import { findShippingMethod, shippingCostFor } from '@/lib/shipping';

/**
 * Schema de validacion para datos personales
 */
const personalDataSchema = z.object({
  firstName: z.string().min(2, 'Ingresa tu nombre'),
  lastName: z.string().min(2, 'Ingresa tu apellido'),
  email: z.string().email('Ingresa un email valido'),
  phone: z.string().min(8, 'Ingresa un telefono valido'),
  dni: z.string().min(7, 'Ingresa un DNI valido'),
});

/**
 * Schema de validacion para direccion de envio
 */
const shippingSchema = z.object({
  street: z.string().min(3, 'Ingresa la calle'),
  number: z.string().min(1, 'Ingresa la altura'),
  floor: z.string().optional(),
  apartment: z.string().optional(),
  city: z.string().min(2, 'Ingresa la ciudad'),
  province: z.string().min(2, 'Selecciona la provincia'),
  postalCode: z.string().min(4, 'Ingresa el codigo postal'),
});

type PersonalData = z.infer<typeof personalDataSchema>;
type ShippingData = z.infer<typeof shippingSchema>;

type CheckoutStep = 'cart' | 'shipping' | 'payment';

const PAYMENT_METHODS: Record<string, OrderPaymentMethod> = {
  mercadopago: 'MERCADOPAGO',
  transfer: 'TRANSFER',
  cash: 'CASH',
};

/** URL de la primera foto; el carrito guarda fotos como texto o como objeto */
function productImageUrl(product: { images?: Array<string | { url?: string }> }) {
  const first = product.images?.[0];
  return typeof first === 'string' ? first : first?.url;
}

/**
 * Pagina de checkout
 * Proceso de compra en multiples pasos
 */
export default function CheckoutPage() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<CheckoutStep>('cart');
  const [personalData, setPersonalData] = useState<PersonalData | null>(null);
  // null con retiro en local, que no necesita direccion
  const [shippingData, setShippingData] = useState<ShippingData | null>(null);
  const [shippingReady, setShippingReady] = useState(false);
  const [selectedShipping, setSelectedShipping] = useState<string>('');
  const [selectedPayment, setSelectedPayment] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponTerms | null>(null);

  const items = useCartStore((state) => state.items);
  const getSubtotal = useCartStore((state) => state.getSubtotal);
  const clearCart = useCartStore((state) => state.clearCart);

  const subtotal = getSubtotal();
  const shippingMethod = findShippingMethod(selectedShipping);
  // Hasta elegir el envio no hay costo que mostrar
  const shippingCost = shippingMethod ? shippingCostFor(shippingMethod, subtotal) : null;
  // Si el carrito bajo del minimo, el cupon queda en pausa y no se manda.
  const coupon =
    appliedCoupon && subtotal >= (appliedCoupon.minPurchase ?? 0) ? appliedCoupon : null;
  const { discount, source: discountSource } = resolveDiscount(
    subtotal,
    PAYMENT_METHODS[selectedPayment] ?? null,
    coupon
  );
  const paymentLabel = selectedPayment === 'cash' ? 'efectivo' : 'transferencia';
  // El efectivo se paga en mano al retirar en el local
  const cashAllowed = shippingMethod?.requiresAddress === false;

  const handleShippingChange = (value: string) => {
    setSelectedShipping(value);
    if (selectedPayment === 'cash' && findShippingMethod(value)?.requiresAddress) {
      setSelectedPayment('');
    }
  };
  const total = subtotal + (shippingCost ?? 0) - discount;

  const steps = [
    { id: 'cart', label: 'Carrito', icon: ShoppingBag },
    { id: 'shipping', label: 'Envio', icon: Truck },
    { id: 'payment', label: 'Pago', icon: CreditCard },
  ];

  const handlePersonalDataSubmit = (data: PersonalData) => {
    setPersonalData(data);
    setCurrentStep('shipping');
  };

  const handleShippingSubmit = (data: ShippingData | null) => {
    setShippingData(data);
    setShippingReady(true);
    setCurrentStep('payment');
  };

  const handlePaymentSubmit = async () => {
    if (!selectedPayment || !personalData || !shippingReady) return;

    setIsProcessing(true);

    try {
      // Si es MercadoPago, crear preferencia y redirigir
      if (selectedPayment === 'mercadopago') {
        const checkoutItems = items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          size: item.size,
          color: item.color,
        }));

        const response = await fetch('/api/checkout/mercadopago', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer: personalData,
            shipping: {
              method: selectedShipping,
              address: shippingData ?? undefined,
            },
            items: checkoutItems,
            couponCode: coupon?.code,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          // Mensaje más descriptivo según el error
          if (data.error?.includes('access token') || data.error?.includes('unauthorized')) {
            throw new Error('Error de configuración de MercadoPago. Por favor, contacta al administrador.');
          }
          throw new Error(data.error || 'Error al crear el pago');
        }

        // Redirigir al checkout de MercadoPago
        // En desarrollo usar sandbox_init_point, en producción usar init_point
        const checkoutUrl = process.env.NODE_ENV === 'production' 
          ? data.init_point 
          : data.sandbox_init_point || data.init_point;

        if (checkoutUrl) {
          clearCart();
          window.location.assign(checkoutUrl);
        } else {
          throw new Error('No se pudo obtener la URL de pago');
        }
        return;
      }

      const response = await fetch('/api/orders/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod: selectedPayment === 'cash' ? 'CASH' : 'TRANSFER',
          customer: personalData,
          shipping: {
            method: selectedShipping,
            address: shippingData ?? undefined,
          },
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            size: item.size,
            color: item.color,
          })),
          couponCode: coupon?.code,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al crear la orden');
      }

      clearCart();
      router.push(`/checkout/confirmacion?orderId=${data.orderId}&method=${selectedPayment}`);
    } catch (error) {
      console.error('Error en el pago:', error);
      toast.error(error instanceof Error ? error.message : 'Error al procesar el pago');
    } finally {
      setIsProcessing(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <ShoppingBag className="w-16 h-16 mx-auto text-accent-muted mb-4" />
          <h1 className="section-title mb-4">Tu carrito esta vacio</h1>
          <p className="text-accent-muted mb-6">
            Agrega productos para continuar con la compra
          </p>
          <Link href="/productos" className="btn-primary">
            Ver productos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface">
      {/* Header */}
      <div className="bg-background border-b border-border">
        <div className="container-custom py-6">
          <Link
            href="/productos"
            className="inline-flex items-center gap-2 text-sm text-accent-muted hover:text-accent mb-4"
          >
            <ChevronLeft className="w-4 h-4" />
            Seguir comprando
          </Link>
          <h1 className="section-title">Checkout</h1>
        </div>
      </div>

      {/* Progress steps */}
      <div className="bg-background border-b border-border">
        <div className="container-custom py-4">
          <div className="flex items-center justify-center gap-4">
            {steps.map((step, index) => {
              const isActive = step.id === currentStep;
              const isCompleted =
                (step.id === 'cart' && currentStep !== 'cart') ||
                (step.id === 'shipping' && currentStep === 'payment');

              return (
                <div key={step.id} className="flex items-center gap-4">
                  {index > 0 && (
                    <div
                      className={cn(
                        'w-12 h-0.5',
                        isCompleted || isActive ? 'bg-accent' : 'bg-border'
                      )}
                    />
                  )}
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors',
                        isActive && 'bg-accent text-background',
                        isCompleted && 'bg-success text-white',
                        !isActive && !isCompleted && 'bg-surface text-accent-muted'
                      )}
                    >
                      {isCompleted ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <step.icon className="w-4 h-4" />
                      )}
                    </div>
                    <span
                      className={cn(
                        'text-sm font-medium hidden sm:block',
                        isActive ? 'text-accent' : 'text-accent-muted'
                      )}
                    >
                      {step.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Contenido principal */}
      <div className="container-custom py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Formulario */}
          <div className="lg:col-span-2">
            <AnimatePresence mode="wait">
              {currentStep === 'cart' && (
                <motion.div
                  key="cart"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                >
                  <CartStep onSubmit={handlePersonalDataSubmit} />
                </motion.div>
              )}
              {currentStep === 'shipping' && (
                <motion.div
                  key="shipping"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                >
                  <ShippingStep
                    subtotal={subtotal}
                    onSubmit={handleShippingSubmit}
                    onBack={() => setCurrentStep('cart')}
                    selectedShipping={selectedShipping}
                    onShippingChange={handleShippingChange}
                  />
                </motion.div>
              )}
              {currentStep === 'payment' && (
                <motion.div
                  key="payment"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                >
                  <PaymentStep
                    cashAllowed={cashAllowed}
                    selectedPayment={selectedPayment}
                    onPaymentChange={setSelectedPayment}
                    onSubmit={handlePaymentSubmit}
                    onBack={() => setCurrentStep('shipping')}
                    isProcessing={isProcessing}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Resumen del pedido */}
          <div className="lg:col-span-1">
            <div className="card p-6 sticky top-32">
              <h2 className="font-display font-bold text-lg mb-6">
                Resumen del pedido
              </h2>

              {/* Items */}
              <div className="space-y-4 mb-6">
                {items.map((item) => (
                  <div
                    key={`${item.productId}-${item.size}-${item.color}`}
                    className="flex gap-4"
                  >
                    <div className="relative w-16 h-20 bg-surface rounded-lg overflow-hidden flex items-center justify-center flex-shrink-0">
                      {productImageUrl(item.product) ? (
                        <Image
                          src={productImageUrl(item.product)!}
                          alt={item.product.name}
                          fill
                          className="object-cover"
                          sizes="64px"
                        />
                      ) : (
                        <ShoppingBag className="w-6 h-6 text-accent-muted" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm line-clamp-2">
                        {item.product.name}
                      </p>
                      <p className="text-xs text-accent-muted mt-1">
                        {item.color} / {item.size} x {item.quantity}
                      </p>
                      <p className="text-sm font-medium mt-1">
                        {formatPrice(item.product.price * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="divider mb-6" />

              {/* Totales */}
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-accent-muted">Subtotal</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-accent-muted">Envio</span>
                  <span>
                    {shippingCost === null ? (
                      <span className="text-accent-muted">Se elige en el paso de envio</span>
                    ) : shippingCost === 0 ? (
                      <span className="text-success">Gratis</span>
                    ) : (
                      formatPrice(shippingCost)
                    )}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-success">
                    <span>
                      {discountSource === 'coupon'
                        ? `Cupon ${coupon?.code}`
                        : `Descuento ${paymentLabel}`}
                    </span>
                    <span>-{formatPrice(discount)}</span>
                  </div>
                )}
              </div>

              <div className="divider my-4" />

              <div className="flex justify-between font-display font-bold text-lg">
                <span>Total</span>
                <span>{formatPrice(total)}</span>
              </div>

              {discountSource === 'payment' && (
                <p className="text-xs text-success mt-2">
                  Ahorraste {formatPrice(discount)} pagando por {paymentLabel}
                </p>
              )}

              <CouponField
                subtotal={subtotal}
                applied={appliedCoupon}
                onChange={setAppliedCoupon}
                notice={getCouponNotice(appliedCoupon, coupon, discountSource, paymentLabel)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Explica por que un cupon aplicado no se ve reflejado en el total. */
function getCouponNotice(
  applied: CouponTerms | null,
  active: CouponTerms | null,
  source: 'payment' | 'coupon' | null,
  paymentLabel: string
) {
  if (applied && !active) {
    return `Necesitas una compra minima de ${formatPrice(applied.minPurchase ?? 0)}`;
  }
  if (active && source === 'payment') {
    return `El descuento por ${paymentLabel} es mayor y no se suma: tu cupon no se gasta`;
  }
  return null;
}

/**
 * Campo para aplicar o quitar un cupon
 */
function CouponField({
  subtotal,
  applied,
  onChange,
  notice,
}: {
  subtotal: number;
  applied: CouponTerms | null;
  onChange: (coupon: CouponTerms | null) => void;
  notice: string | null;
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsChecking(true);
    setError('');
    try {
      const response = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onChange(data.coupon);
      setCode('');
    } catch (err) {
      setError((err instanceof Error && err.message) || 'No se pudo validar el cupon');
    } finally {
      setIsChecking(false);
    }
  };

  if (applied) {
    return (
      <div className="mt-6 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span>
            Cupon <span className="font-mono font-medium">{applied.code}</span>
          </span>
          <button type="button" onClick={() => onChange(null)} className="link">
            Quitar
          </button>
        </div>
        {notice && <p className="text-xs text-accent-muted mt-1">{notice}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 input-group">
      <label htmlFor="coupon" className="input-label">
        Cupon de descuento
      </label>
      <div className="flex gap-2">
        <input
          id="coupon"
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={40}
          autoComplete="off"
          className="flex-1 min-w-0 uppercase"
          aria-invalid={!!error}
          aria-describedby={error ? 'coupon-error' : undefined}
        />
        <button type="submit" disabled={isChecking || !code.trim()} className="btn-secondary btn-sm">
          Aplicar
        </button>
      </div>
      {error && (
        <span id="coupon-error" role="alert" className="input-error">
          {error}
        </span>
      )}
    </form>
  );
}

/**
 * Paso 1: Carrito y datos personales
 */
function CartStep({ onSubmit }: { onSubmit: (data: PersonalData) => void }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PersonalData>({
    resolver: zodResolver(personalDataSchema),
  });

  return (
    <div className="card p-6 lg:p-8">
      <div className="flex items-center gap-3 mb-6">
        <User className="w-6 h-6" />
        <h2 className="font-display font-bold text-xl">Datos personales</h2>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="input-group">
            <label className="input-label">Nombre *</label>
            <input
              type="text"
              placeholder="Tu nombre"
              {...register('firstName')}
              className={cn(errors.firstName && 'border-error')}
            />
            {errors.firstName && (
              <span className="input-error">{errors.firstName.message}</span>
            )}
          </div>
          <div className="input-group">
            <label className="input-label">Apellido *</label>
            <input
              type="text"
              placeholder="Tu apellido"
              {...register('lastName')}
              className={cn(errors.lastName && 'border-error')}
            />
            {errors.lastName && (
              <span className="input-error">{errors.lastName.message}</span>
            )}
          </div>
        </div>

        <div className="input-group">
          <label className="input-label">Email *</label>
          <input
            type="email"
            placeholder="tu@email.com"
            {...register('email')}
            className={cn(errors.email && 'border-error')}
          />
          {errors.email && (
            <span className="input-error">{errors.email.message}</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="input-group">
            <label className="input-label">Telefono *</label>
            <input
              type="tel"
              placeholder="11 1234-5678"
              {...register('phone')}
              className={cn(errors.phone && 'border-error')}
            />
            {errors.phone && (
              <span className="input-error">{errors.phone.message}</span>
            )}
          </div>
          <div className="input-group">
            <label className="input-label">DNI *</label>
            <input
              type="text"
              placeholder="12345678"
              {...register('dni')}
              className={cn(errors.dni && 'border-error')}
            />
            {errors.dni && (
              <span className="input-error">{errors.dni.message}</span>
            )}
          </div>
        </div>

        <button type="submit" className="btn-primary w-full justify-center">
          Continuar
          <ChevronRight className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}

/**
 * Paso 2: Envio
 */
function ShippingStep({
  subtotal,
  onSubmit,
  onBack,
  selectedShipping,
  onShippingChange,
}: {
  subtotal: number;
  onSubmit: (data: ShippingData | null) => void;
  onBack: () => void;
  selectedShipping: string;
  onShippingChange: (value: string) => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ShippingData>({
    resolver: zodResolver(shippingSchema),
  });

  const shippingOptions = SHIPPING_CONFIG.methods;
  // Sin metodo elegido se muestra el formulario: es lo mas comun
  const needsAddress = findShippingMethod(selectedShipping)?.requiresAddress ?? true;

  return (
    <div className="card p-6 lg:p-8">
      <div className="flex items-center gap-3 mb-6">
        <Truck className="w-6 h-6" />
        <h2 className="font-display font-bold text-xl">Datos de envio</h2>
      </div>

      <form
        onSubmit={
          needsAddress
            ? handleSubmit(onSubmit)
            : (event) => {
                event.preventDefault();
                onSubmit(null);
              }
        }
        className="space-y-6"
      >
        {/* Metodo de envio */}
        <div>
          <label className="input-label mb-3 block">Metodo de envio</label>
          <div className="space-y-3">
            {shippingOptions.map((option) => (
              <label
                key={option.id}
                className={cn(
                  'flex items-center justify-between gap-3 p-4 rounded-lg border cursor-pointer transition-colors',
                  selectedShipping === option.id
                    ? 'border-accent bg-surface'
                    : 'border-border hover:border-accent-muted'
                )}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="shipping"
                    value={option.id}
                    checked={selectedShipping === option.id}
                    onChange={(e) => onShippingChange(e.target.value)}
                    className="sr-only"
                  />
                  <div
                    className={cn(
                      'w-5 h-5 rounded-full border-2 flex items-center justify-center',
                      selectedShipping === option.id
                        ? 'border-accent'
                        : 'border-border'
                    )}
                  >
                    {selectedShipping === option.id && (
                      <div className="w-2.5 h-2.5 rounded-full bg-accent" />
                    )}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{option.name}</p>
                    <p className="text-xs text-accent-muted">{option.time}</p>
                  </div>
                </div>
                <span className="font-medium whitespace-nowrap">
                  {shippingCostFor(option, subtotal) === 0
                    ? 'Gratis'
                    : formatPrice(shippingCostFor(option, subtotal))}
                </span>
              </label>
            ))}
          </div>
        </div>

        {needsAddress && (
          <>
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2 input-group">
                <label className="input-label">Calle *</label>
                <input
                  type="text"
                  placeholder="Av. Corrientes"
                  {...register('street')}
                  className={cn(errors.street && 'border-error')}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Altura *</label>
                <input
                  type="text"
                  placeholder="1234"
                  {...register('number')}
                  className={cn(errors.number && 'border-error')}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="input-group">
                <label className="input-label">Piso</label>
                <input type="text" placeholder="4" {...register('floor')} />
              </div>
              <div className="input-group">
                <label className="input-label">Depto</label>
                <input type="text" placeholder="A" {...register('apartment')} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="input-group">
                <label className="input-label">Ciudad *</label>
                <input
                  type="text"
                  placeholder="Buenos Aires"
                  {...register('city')}
                  className={cn(errors.city && 'border-error')}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Provincia *</label>
                <select
                  {...register('province')}
                  className={cn(errors.province && 'border-error')}
                >
                  <option value="">Seleccionar</option>
                  <option value="CABA">CABA</option>
                  <option value="Buenos Aires">Buenos Aires</option>
                  <option value="Cordoba">Cordoba</option>
                  <option value="Santa Fe">Santa Fe</option>
                  <option value="Mendoza">Mendoza</option>
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">Codigo Postal *</label>
                <input
                  type="text"
                  placeholder="1043"
                  {...register('postalCode')}
                  className={cn(errors.postalCode && 'border-error')}
                />
              </div>
            </div>
          </>
        )}

        <div className="flex gap-4">
          <button type="button" onClick={onBack} className="btn-secondary flex-1">
            <ChevronLeft className="w-5 h-5" />
            Volver
          </button>
          <button
            type="submit"
            disabled={!selectedShipping}
            className="btn-primary flex-1 justify-center"
          >
            Continuar
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * Paso 3: Pago
 */
function PaymentStep({
  cashAllowed,
  selectedPayment,
  onPaymentChange,
  onSubmit,
  onBack,
  isProcessing,
}: {
  cashAllowed: boolean;
  selectedPayment: string;
  onPaymentChange: (value: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  isProcessing: boolean;
}) {
  const paymentOptions = [
    {
      id: 'mercadopago',
      name: 'MercadoPago',
      description: 'Tarjetas de credito y debito, Pago Facil, Rapipago',
      icon: CreditCard,
      discount: 0,
      disabled: false,
    },
    {
      id: 'transfer',
      name: 'Transferencia Bancaria',
      description: `${PAYMENT_CONFIG.transferDiscount}% de descuento`,
      icon: Building2,
      discount: PAYMENT_CONFIG.transferDiscount,
      disabled: false,
    },
    {
      id: 'cash',
      name: 'Efectivo al retirar',
      description: cashAllowed
        ? `${PAYMENT_CONFIG.cashDiscount}% de descuento`
        : 'Solo con retiro en el local',
      icon: Banknote,
      discount: PAYMENT_CONFIG.cashDiscount,
      disabled: !cashAllowed,
    },
  ];

  return (
    <div className="card p-6 lg:p-8">
      <div className="flex items-center gap-3 mb-6">
        <CreditCard className="w-6 h-6" />
        <h2 className="font-display font-bold text-xl">Metodo de pago</h2>
      </div>

      <div className="space-y-6">
        <div className="space-y-3">
          {paymentOptions.map((option) => (
            <label
              key={option.id}
              className={cn(
                'flex items-start gap-4 p-4 rounded-lg border transition-colors',
                option.disabled
                  ? 'border-border opacity-50 cursor-not-allowed'
                  : selectedPayment === option.id
                    ? 'border-accent bg-surface cursor-pointer'
                    : 'border-border hover:border-accent-muted cursor-pointer'
              )}
            >
              <input
                type="radio"
                name="payment"
                value={option.id}
                disabled={option.disabled}
                checked={selectedPayment === option.id}
                onChange={(e) => onPaymentChange(e.target.value)}
                className="sr-only"
              />
              <div
                className={cn(
                  'w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5',
                  selectedPayment === option.id
                    ? 'border-accent'
                    : 'border-border'
                )}
              >
                {selectedPayment === option.id && (
                  <div className="w-2.5 h-2.5 rounded-full bg-accent" />
                )}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <option.icon className="w-5 h-5" />
                  <span className="font-medium">{option.name}</span>
                  {option.discount > 0 && (
                    <span className="badge-success">{option.discount}% OFF</span>
                  )}
                </div>
                <p className="text-sm text-accent-muted mt-1">
                  {option.description}
                </p>
                {option.id === 'mercadopago' && (
                  <PaymentLogos className="mt-3" only={['visa', 'mastercard', 'amex', 'mercadopago']} />
                )}
              </div>
            </label>
          ))}
        </div>

        {/* Datos bancarios para transferencia */}
        {selectedPayment === 'transfer' && (
          <div className="p-4 bg-surface rounded-lg">
            <h3 className="font-medium mb-3">Datos para transferencia</h3>
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-accent-muted">Banco:</span>{' '}
                {PAYMENT_CONFIG.transferInfo.bank}
              </p>
              <p>
                <span className="text-accent-muted">CBU:</span>{' '}
                <span className="font-mono">{PAYMENT_CONFIG.transferInfo.cbu}</span>
              </p>
              <p>
                <span className="text-accent-muted">Alias:</span>{' '}
                {PAYMENT_CONFIG.transferInfo.alias}
              </p>
              <p>
                <span className="text-accent-muted">Titular:</span>{' '}
                {PAYMENT_CONFIG.transferInfo.holder}
              </p>
              <p>
                <span className="text-accent-muted">CUIT:</span>{' '}
                {PAYMENT_CONFIG.transferInfo.cuit}
              </p>
            </div>
            <p className="text-xs text-accent-muted mt-4">
              Luego de realizar la transferencia, envianos el comprobante por
              WhatsApp para confirmar tu pedido.
            </p>
          </div>
        )}

        <div className="flex gap-4">
          <button type="button" onClick={onBack} className="btn-secondary flex-1">
            <ChevronLeft className="w-5 h-5" />
            Volver
          </button>
          <button
            onClick={onSubmit}
            disabled={!selectedPayment || isProcessing}
            className="btn-primary flex-1 justify-center"
          >
            {isProcessing ? (
              <>
                <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                Procesando...
              </>
            ) : (
              <>
                Confirmar pedido
                <Check className="w-5 h-5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
