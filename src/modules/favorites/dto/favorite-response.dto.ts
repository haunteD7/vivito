import type { ListingResponseDto } from '../../listings/dto/listing-response.dto';

export type FavoriteResponseDto =
  | { listingId: string; available: false }
  | { listingId: string; available: true; listing: ListingResponseDto };
