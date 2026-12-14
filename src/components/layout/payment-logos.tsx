import { PAYMENT_CONFIG } from '@/lib/constants';
import { cn } from '@/lib/utils';

type PaymentMethodId = (typeof PAYMENT_CONFIG.methods)[number]['id'];

interface PaymentLogosProps {
  className?: string;
  /** Limita los logos a estos medios; por defecto se muestran todos */
  only?: PaymentMethodId[];
}

/**
 * Logos de los medios de pago aceptados, servidos desde public/icons/payment
 */
export function PaymentLogos({ className, only }: PaymentLogosProps) {
  const methods = PAYMENT_CONFIG.methods.filter((method) => !only || only.includes(method.id));

  return (
    <ul className={cn('flex flex-wrap items-center gap-2', className)} aria-label="Medios de pago">
      {methods.map((method) => (
        <li
          key={method.id}
          className="w-14 h-9 flex items-center justify-center bg-white rounded p-1.5"
          title={method.name}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={method.logo} alt={method.name} className="w-full h-full object-contain" />
        </li>
      ))}
    </ul>
  );
}
