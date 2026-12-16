import type { Page, PaginationDto } from '../../common/dto/pagination.dto';
import type { CatalogQueryDto } from './dto/catalog-query.dto';
import type { Listing } from './entities/listing.entity';
import type { ListingStatus } from './entities/listing-status.enum';

type ListingContent = Pick<
  Listing,
  'title' | 'description' | 'priceMinor' | 'categoryId' | 'city'
>;

export abstract class ListingsRepository {
  abstract findByIdWithSeller(id: string): Promise<Listing | null>;
  abstract findPublished(query: CatalogQueryDto): Promise<Page<Listing>>;
  abstract findBySeller(
    sellerId: string,
    query: PaginationDto,
  ): Promise<Page<Listing>>;
  abstract findAll(
    query: PaginationDto,
    status?: ListingStatus,
  ): Promise<Page<Listing>>;
  // The implementation always inserts DRAFT; sellerId comes from the service, not DTO.
  abstract createDraft(
    sellerId: string,
    input: ListingContent,
  ): Promise<Listing>;
  abstract updateContent(
    id: string,
    input: Partial<ListingContent>,
  ): Promise<Listing | null>;
  // Compare-and-set; first publication time must be preserved. Service checks permissions.
  abstract transitionStatus(
    id: string,
    expected: ListingStatus,
    next: ListingStatus,
    now: Date,
  ): Promise<Listing | null>;
  abstract delete(id: string): Promise<boolean>;
}
