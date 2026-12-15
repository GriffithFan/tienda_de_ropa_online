import { CreditCard, Store, Truck, type LucideIcon } from 'lucide-react';
import { PAYMENT_CONFIG, SHIPPING_CONFIG, SITE_CONFIG } from '@/lib/constants';
import { formatPrice } from '@/lib/utils';

/**
 * Configuracion de la tienda, de solo lectura.
 * Estos valores son los que usan el checkout y el sitio: viven en el codigo
 * (src/lib/constants.ts), asi que mostrarlos aca evita que alguien crea que
 * los cambia desde el panel.
 */

interface Row {
  label: string;
  value: string;
}

interface Section {
  title: string;
  icon: LucideIcon;
  rows: Row[];
}

const sections: Section[] = [
  {
    title: 'Tienda',
    icon: Store,
    rows: [
      { label: 'Nombre', value: SITE_CONFIG.name },
      { label: 'Email de contacto', value: SITE_CONFIG.email },
      { label: 'Telefono', value: SITE_CONFIG.phone },
      {
        label: 'Direccion',
        value: `${SITE_CONFIG.address.street}, ${SITE_CONFIG.address.city}, ${SITE_CONFIG.address.province}`,
      },
      { label: 'Instagram', value: SITE_CONFIG.social.instagram },
    ],
  },
  {
    title: 'Pagos',
    icon: CreditCard,
    rows: [
      { label: 'Descuento por transferencia', value: `${PAYMENT_CONFIG.transferDiscount}%` },
      { label: 'Descuento en efectivo', value: `${PAYMENT_CONFIG.cashDiscount}%` },
      {
        label: 'Cuotas sin interes',
        value: PAYMENT_CONFIG.installments.join(' y '),
      },
      { label: 'Banco', value: PAYMENT_CONFIG.transferInfo.bank },
      { label: 'Alias', value: PAYMENT_CONFIG.transferInfo.alias },
      { label: 'CBU', value: PAYMENT_CONFIG.transferInfo.cbu },
      { label: 'Titular', value: PAYMENT_CONFIG.transferInfo.holder },
    ],
  },
  {
    title: 'Envios',
    icon: Truck,
    rows: [
      {
        label: 'Envio gratis desde',
        value: formatPrice(SHIPPING_CONFIG.freeShippingThreshold),
      },
      { label: 'Correos', value: SHIPPING_CONFIG.carriers.map((c) => c.name).join(', ') },
      { label: 'Demora CABA', value: SHIPPING_CONFIG.estimatedDays.caba },
      { label: 'Demora GBA', value: SHIPPING_CONFIG.estimatedDays.gba },
      { label: 'Demora interior', value: SHIPPING_CONFIG.estimatedDays.interior },
    ],
  },
];

export default function ConfiguracionPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Configuracion</h1>
        <p className="text-zinc-400 mt-1">
          Valores que usa la tienda. Se cambian en{' '}
          <code className="text-zinc-300">src/lib/constants.ts</code> y se publican con un
          nuevo deploy; las claves de los servicios van en las variables de entorno.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {sections.map(({ title, icon: Icon, rows }) => (
          <section key={title} className="bg-zinc-900 border border-zinc-800 rounded-xl">
            <div className="flex items-center gap-3 p-5 border-b border-zinc-800">
              <div className="p-2 bg-zinc-800 rounded-lg">
                <Icon className="w-5 h-5 text-zinc-400" />
              </div>
              <h2 className="text-lg font-semibold text-white">{title}</h2>
            </div>
            <dl className="divide-y divide-zinc-800">
              {rows.map((row) => (
                <div key={row.label} className="flex justify-between gap-4 px-5 py-3 text-sm">
                  <dt className="text-zinc-400">{row.label}</dt>
                  <dd className="text-white text-right [overflow-wrap:anywhere]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}
