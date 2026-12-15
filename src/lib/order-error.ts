/** Error de negocio de un pedido: su mensaje se le puede mostrar al comprador. */
export class OrderValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrderValidationError';
  }
}
