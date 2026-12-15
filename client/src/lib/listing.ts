import type { Gender, ListingKind, ListingType } from './types';

export const TYPE_LABEL: Record<ListingType, string> = {
  seat: 'Seat',
  room: 'Room',
  flat: 'Whole flat',
};
export const GENDER_LABEL: Record<Gender, string> = {
  male: 'Male',
  female: 'Female',
  any: 'Anyone',
};
export const KIND_LABEL: Record<ListingKind, string> = { offer: 'Available', wanted: 'Wanted' };

export function rentLabel(rent: number): string {
  return `৳${rent.toLocaleString('en-IN')}`;
}
