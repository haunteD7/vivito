import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../database/paginate';
import { FavoritesRepository } from './favorites.repository';
import { Favorite } from './entities/favorite.entity';
import { Listing } from '../listings/entities/listing.entity';
import { ListingStatus } from '../listings/entities/listing-status.enum';

@Injectable()
export class PostgresFavoritesRepository extends FavoritesRepository {
  constructor(private readonly db: DataSource) {
    super();
  }
  findByUserWithListing(userId: string, query: PaginationDto) {
    return paginate(
      this.db
        .getRepository(Favorite)
        .createQueryBuilder('f')
        // Do not even load hidden content into the application for unavailable favorites.
        .leftJoinAndSelect('f.listing', 'l', 'l.status = :status', {
          status: ListingStatus.PUBLISHED,
        })
        .leftJoinAndSelect('l.seller', 'seller')
        .where('f.userId = :userId', { userId })
        .orderBy('f.createdAt', 'DESC')
        .addOrderBy('f.listingId', 'DESC'),
      query,
    );
  }
  addIfPublished(
    userId: string,
    listingId: string,
  ): Promise<'added' | 'exists' | 'unavailable' | 'own_listing'> {
    return this.db.transaction(async (manager) => {
      // SHARE serializes with status changes/deletion, but allows parallel additions.
      const listing = await manager.getRepository(Listing).findOne({
        where: { id: listingId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!listing || listing.status !== ListingStatus.PUBLISHED)
        return 'unavailable';
      if (listing.sellerId === userId) return 'own_listing';
      const result = await manager
        .getRepository(Favorite)
        .createQueryBuilder()
        .insert()
        .values({ userId, listingId })
        .orIgnore()
        .returning('user_id')
        .execute();
      const rows = result.raw as { user_id: string }[];
      return rows.length > 0 ? 'added' : 'exists';
    });
  }
  async remove(userId: string, listingId: string) {
    await this.db.getRepository(Favorite).delete({ userId, listingId });
  }
}
