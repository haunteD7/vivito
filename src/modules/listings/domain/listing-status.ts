import { ListingStatus } from '../entities/listing-status.enum';

export function canTransitionListing(
  from: ListingStatus,
  to: ListingStatus,
): boolean {
  if (from === to) return true;
  return (
    (from === ListingStatus.DRAFT && to === ListingStatus.PUBLISHED) ||
    (from === ListingStatus.PUBLISHED && to === ListingStatus.CLOSED) ||
    (from === ListingStatus.CLOSED && to === ListingStatus.PUBLISHED)
  );
}
