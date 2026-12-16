import type { Page, PaginationDto } from '../../common/dto/pagination.dto';
import type { Favorite } from './entities/favorite.entity';

export abstract class FavoritesRepository {
  abstract findByUserWithListing(
    userId: string,
    query: PaginationDto,
  ): Promise<Page<Favorite>>;
  // Check publication and non-ownership in the same transaction as the insert.
  abstract addIfPublished(
    userId: string,
    listingId: string,
  ): Promise<'added' | 'exists' | 'unavailable' | 'own_listing'>;
  abstract remove(userId: string, listingId: string): Promise<void>;
}
