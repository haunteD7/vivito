import { canTransitionListing } from './listing-status';
import { ListingStatus as S } from '../entities/listing-status.enum';

describe('listing lifecycle', () => {
  it.each([
    [S.DRAFT, S.DRAFT, true],
    [S.DRAFT, S.PUBLISHED, true],
    [S.DRAFT, S.CLOSED, false],
    [S.PUBLISHED, S.DRAFT, false],
    [S.PUBLISHED, S.PUBLISHED, true],
    [S.PUBLISHED, S.CLOSED, true],
    [S.CLOSED, S.DRAFT, false],
    [S.CLOSED, S.PUBLISHED, true],
    [S.CLOSED, S.CLOSED, true],
  ])('%s → %s: %s', (from, to, allowed) => {
    expect(canTransitionListing(from, to)).toBe(allowed);
  });
});
