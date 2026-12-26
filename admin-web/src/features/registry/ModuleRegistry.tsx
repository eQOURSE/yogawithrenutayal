/**
 * ModuleRegistry — tracks available admin modules based on backend contracts.
 * Gated modules stay unavailable: false until their backend dependency is merged.
 */

export interface AdminModule {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly available: boolean;
  readonly frIds: readonly string[];
}

export function ModuleRegistry() {
  return <div>Module Registry</div>;
}
