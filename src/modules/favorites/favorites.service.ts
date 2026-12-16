import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { FavoritesRepository } from './favorites.repository';
import type { FavoriteResponseDto } from './dto/favorite-response.dto';
import { ListingResponseDto } from '../listings/dto/listing-response.dto';
import { ListingStatus } from '../listings/entities/listing-status.enum';

@Injectable()
export class FavoritesService {
  constructor(private readonly favorites: FavoritesRepository) {}
  async findAll(userId: string, query: PaginationDto) {
    const page = await this.favorites.findByUserWithListing(userId, query);
    return {
      ...page,
      items: page.items.map((favorite): FavoriteResponseDto =>
        favorite.listing?.status === ListingStatus.PUBLISHED
          ? {
              listingId: favorite.listingId,
              available: true,
              listing: ListingResponseDto.fromEntity(favorite.listing),
            }
          : { listingId: favorite.listingId, available: false },
      ),
    };
  }
  async add(userId: string, listingId: string) {
    const result = await this.favorites.addIfPublished(userId, listingId);
    if (result === 'unavailable')
      throw new NotFoundException('Объявление не найдено');
    if (result === 'own_listing')
      throw new ConflictException('Нельзя добавить собственное объявление');
  }
  remove(userId: string, listingId: string) {
    return this.favorites.remove(userId, listingId);
  }
}
