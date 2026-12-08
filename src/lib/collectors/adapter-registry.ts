import type { SourceKind } from "@/lib/db/schema";

import type { SourceAdapter } from "./types";

/** El contrato completo vive en `./types` (SDD §5.1); el registro lo indexa por `kind`. */
export type { SourceAdapter } from "./types";

/** Se lanza al registrar dos adaptadores para el mismo `kind`. */
export class DuplicateAdapterError extends Error {
  constructor(public readonly kind: SourceKind) {
    super(`Ya hay un adaptador registrado para kind "${kind}"`);
    this.name = "DuplicateAdapterError";
  }
}

/** Se lanza al pedir un `kind` sin adaptador. Error tipado, no `undefined`. */
export class UnknownAdapterError extends Error {
  constructor(public readonly kind: SourceKind) {
    super(`No hay adaptador registrado para kind "${kind}"`);
    this.name = "UnknownAdapterError";
  }
}

/**
 * Registro de adaptadores por `kind`. Un registro, un adaptador por tipo:
 * registrar duplicado es un error de programación explícito.
 */
export class AdapterRegistry {
  private readonly adapters = new Map<SourceKind, SourceAdapter>();

  register(adapter: SourceAdapter): void {
    if (this.adapters.has(adapter.kind)) {
      throw new DuplicateAdapterError(adapter.kind);
    }
    this.adapters.set(adapter.kind, adapter);
  }

  get(kind: SourceKind): SourceAdapter {
    const adapter = this.adapters.get(kind);
    if (!adapter) {
      throw new UnknownAdapterError(kind);
    }
    return adapter;
  }

  has(kind: SourceKind): boolean {
    return this.adapters.has(kind);
  }

  kinds(): SourceKind[] {
    return [...this.adapters.keys()];
  }
}
