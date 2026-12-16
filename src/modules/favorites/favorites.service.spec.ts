import { ConflictException, NotFoundException } from '@nestjs/common';
import { FavoritesService } from './favorites.service';
import type { FavoritesRepository } from './favorites.repository';
import { Favorite } from './entities/favorite.entity';
import { Listing } from '../listings/entities/listing.entity';
import { ListingStatus } from '../listings/entities/listing-status.enum';
import { User } from '../users/entities/user.entity';
import { PaginationDto } from '../../common/dto/pagination.dto';

describe('FavoritesService', () => {
  let repo: jest.Mocked<FavoritesRepository>;
  let service: FavoritesService;
  beforeEach(() => {
    repo = {
      findByUserWithListing: jest.fn(),
      addIfPublished: jest.fn(),
      remove: jest.fn(),
    };
    service = new FavoritesService(repo);
  });
  it.each(['added', 'exists'] as const)(
    'accepts %s idempotently',
    async (result) => {
      repo.addIfPublished.mockResolvedValue(result);
      await expect(service.add('user', 'listing')).resolves.toBeUndefined();
      expect(repo.addIfPublished.mock.calls).toContainEqual([
        'user',
        'listing',
      ]);
    },
  );
  it('rejects unavailable and owned listings', async () => {
    repo.addIfPublished.mockResolvedValue('unavailable');
    await expect(service.add('user', 'listing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    repo.addIfPublished.mockResolvedValue('own_listing');
    await expect(service.add('user', 'listing')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
  it('returns only listingId and available for hidden content', async () => {
    const listing = Object.assign(new Listing(), {
      id: 'listing',
      status: ListingStatus.CLOSED,
      description: 'private-content',
    });
    const favorite = Object.assign(new Favorite(), {
      listingId: listing.id,
      listing,
    });
    const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };
    repo.findByUserWithListing.mockResolvedValue({ items: [favorite], meta });
    expect(await service.findAll('user', new PaginationDto())).toEqual({
      items: [{ listingId: listing.id, available: false }],
      meta,
    });
    listing.status = ListingStatus.PUBLISHED;
    listing.seller = Object.assign(new User(), {
      id: 'seller',
      displayName: 'Seller',
      email: 'private@example.test',
    });
    const result = await service.findAll('user', new PaginationDto());
    expect(result.items[0]).toMatchObject({
      available: true,
      listing: { id: listing.id },
    });
    expect(JSON.stringify(result)).not.toContain('private@example.test');
  });
  it('removes only the current user connection', async () => {
    await service.remove('user', 'listing');
    expect(repo.remove.mock.calls).toContainEqual(['user', 'listing']);
  });
});
