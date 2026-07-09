import type { User } from '@/types';

export function passwordChangeDestination(role: User['role']): string {
  return role === 'BUSINESS_OWNER' || role === 'STAFF'
    ? '/business-panel'
    : '/account/appointments';
}
