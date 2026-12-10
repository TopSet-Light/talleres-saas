import { Injectable } from '@nestjs/common';
import type { Access } from '../auth/access';
import { hasPermission } from '../auth/permissions';
import { CustomersService } from '../customers/customers.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { WorkOrderManagementService } from '../work-orders/work-order-management.service';

/** Resultados por tipo: suficientes para elegir una ficha, no un listado completo. */
export const SEARCH_LIMIT = 8;

async function group<T>(read: (limit: number) => Promise<T[]>) {
  // Se pide uno más para saber si hay más coincidencias que las mostradas.
  const rows = await read(SEARCH_LIMIT + 1);
  return {
    items: rows.slice(0, SEARCH_LIMIT),
    truncated: rows.length > SEARCH_LIMIT,
  };
}

/**
 * HIS-01 · Búsqueda global por patente, VIN, marca o modelo, cliente (nombre, teléfono o documento) y número de
 * OT. Reutiliza las consultas de cada módulo, siempre con el taller de la sesión. Las OT aplican el
 * alcance del Mecánico; clientes y vehículos siguen el permiso de lectura de Clientes.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly customers: CustomersService,
    private readonly vehicles: VehiclesService,
    private readonly workOrders: WorkOrderManagementService,
  ) {}

  async search(access: Access, query: string) {
    const canReadCustomers = hasPermission(access.role, 'customers.read');
    const canReadOrders = hasPermission(access.role, 'workOrders.read');
    const empty = { items: [], truncated: false };
    const [vehicles, customers] = await Promise.all([
      canReadCustomers
        ? group((limit) =>
            this.vehicles.list(access, query, limit, { byModel: true }),
          )
        : empty,
      canReadCustomers
        ? group((limit) => this.customers.list(access, query, limit))
        : empty,
    ]);
    // Las OT de los clientes y vehículos encontrados también son resultados.
    const ids = (items: readonly { id: string }[]) => items.map(({ id }) => id);
    const workOrders = canReadOrders
      ? await group((limit) =>
          this.workOrders.searchByNumber(access, query, limit, {
            customerIds: ids(customers.items),
            vehicleIds: ids(vehicles.items),
          }),
        )
      : empty;
    return { query, vehicles, customers, workOrders };
  }
}
