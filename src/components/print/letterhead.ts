// The clinic details at the top of every printed page.
import type { Prisma } from "@/app/generated/prisma/client";
import { formatPhone } from "@/src/lib/patient-format";

export const letterheadOrganization = {
  name: true,
  npi: true,
  taxId: true,
  timezone: true,
} satisfies Prisma.OrganizationSelect;

export const letterheadLocation = {
  name: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
  phone: true,
  timezone: true,
} satisfies Prisma.ClinicLocationSelect;

type Organization = Prisma.OrganizationGetPayload<{ select: typeof letterheadOrganization }>;
type Location = Prisma.ClinicLocationGetPayload<{ select: typeof letterheadLocation }>;

export type Letterhead = {
  organization: string;
  facility: string;
  /** Lines that are on file; a telehealth location may have none. */
  address: string[];
  phone: string | null;
  /** The organization's Type 2 NPI. */
  npi: string | null;
  taxId: string | null;
};

export function toLetterhead(organization: Organization, location: Location): Letterhead {
  const street = [location.addressLine1, location.addressLine2].filter(Boolean).join(", ");
  const region = [location.state, location.postalCode].filter(Boolean).join(" ");
  const city = [location.city, region].filter(Boolean).join(", ");
  return {
    organization: organization.name,
    facility: location.name,
    address: [street, city].filter(Boolean),
    phone: location.phone && formatPhone(location.phone),
    npi: organization.npi,
    taxId: organization.taxId,
  };
}
