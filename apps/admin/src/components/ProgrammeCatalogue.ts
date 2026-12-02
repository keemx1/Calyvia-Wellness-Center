/**
 * Programme charges come from the shared tariff table (packages/shared), the
 * same table the payment agreement and the admission invoice use. This module
 * keeps the names the admin screens import.
 */
import {
  PROGRAMME_SERVICES,
  tariffItemsFor,
  type ProgrammeMode,
  type ProgrammePackage,
} from '@calyvia/shared';

export {
  packageItems,
  packageTotal,
  periodTotal,
  type ProgrammeMode,
  type ProgrammePackage,
  type ProgrammeLineItem,
  type ProgrammePeriod,
  type PaymentChannel,
} from '@calyvia/shared';

export const programmeServices: Array<{
  id: string;
  name: string;
  description: string;
  modes: ProgrammeMode[];
  note?: string;
  packages: ProgrammePackage[];
}> = PROGRAMME_SERVICES.map((service) => ({
  ...service,
  packages: tariffItemsFor(service.id),
}));
