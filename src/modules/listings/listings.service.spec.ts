import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ListingsService } from './listings.service';
import type { ListingsRepository } from './listings.repository';
import type { CategoriesRepository } from '../categories/categories.repository';
import { Listing } from './entities/listing.entity';
import { ListingStatus as Status } from './entities/listing-status.enum';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user-role.enum';
import { Category } from '../categories/entities/category.entity';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CatalogQueryDto } from './dto/catalog-query.dto';

describe('ListingsService', () => {
  const owner = { id: 'owner', sessionId: 'session', role: UserRole.USER };
  const other = { ...owner, id: 'other' };
  const admin = { ...other, role: UserRole.ADMIN };
  let repo: jest.Mocked<ListingsRepository>;
  let categories: jest.Mocked<CategoriesRepository>;
  let service: ListingsService;
  let listing: Listing;
  beforeEach(() => {
    repo = {
      findByIdWithSeller: jest.fn(),
      findPublished: jest.fn(),
      findBySeller: jest.fn(),
      findAll: jest.fn(),
      createDraft: jest.fn(),
      updateContent: jest.fn(),
      transitionStatus: jest.fn(),
      delete: jest.fn(),
    };
    categories = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    listing = Object.assign(new Listing(), {
      id: 'listing',
      sellerId: owner.id,
      seller: Object.assign(new User(), {
        id: owner.id,
        displayName: 'Owner',
        email: 'private@example.test',
        passwordHash: 'secret',
      }),
      status: Status.DRAFT,
      categoryId: 'category',
    });
    repo.findByIdWithSeller.mockResolvedValue(listing);
    categories.findById.mockResolvedValue(new Category());
    service = new ListingsService(repo, categories);
  });
  it('hides missing and non-public content from guests and other users', async () => {
    for (const user of [undefined, other])
      await expect(service.findOne('listing', user)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    repo.findByIdWithSeller.mockResolvedValue(null);
    await expect(service.findOne('missing', admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('allows owner and admin to read hidden listings, mapping only safe seller fields', async () => {
    for (const user of [owner, admin])
      expect(await service.findOne('listing', user)).toMatchObject({
        seller: { id: owner.id, displayName: 'Owner' },
      });
    expect(JSON.stringify(await service.findOne('listing', owner))).not.toMatch(
      /email|passwordHash/,
    );
  });
  it('allows guests to read published listings', async () => {
    listing.status = Status.PUBLISHED;
    expect(await service.findOne('listing')).toHaveProperty(
      'status',
      Status.PUBLISHED,
    );
  });
  it('forbids mutating visible foreign listings', async () => {
    listing.status = Status.PUBLISHED;
    await expect(
      service.update('listing', other, { title: 'Foreign' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove('listing', other)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.changeStatus('listing', other, Status.CLOSED),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.updateContent.mock.calls).toHaveLength(0);
  });
  it('creates drafts using the authenticated owner', async () => {
    const dto = {
      title: 'Title',
      description: 'Description',
      categoryId: 'category',
      city: 'City',
      priceMinor: 0,
    };
    repo.createDraft.mockResolvedValue(listing);
    await service.create(owner, dto);
    expect(repo.createDraft.mock.calls).toContainEqual([owner.id, dto]);
    categories.findById.mockResolvedValue(null);
    await expect(service.create(owner, dto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('handles category deletion races without leaking database details', async () => {
    repo.updateContent.mockRejectedValue({ driverError: { code: '23503' } });
    await expect(
      service.update('listing', owner, { categoryId: 'category' }),
    ).rejects.toBeInstanceOf(ConflictException);
    const error = new Error('unexpected');
    repo.updateContent.mockRejectedValue(error);
    await expect(
      service.update('listing', owner, { title: 'Title' }),
    ).rejects.toBe(error);
  });
  it('updates content for owners and admins and detects disappearance', async () => {
    repo.updateContent.mockResolvedValue(listing);
    await service.update('listing', admin, { priceMinor: 0 });
    expect(repo.updateContent.mock.calls).toContainEqual([
      'listing',
      { priceMinor: 0 },
    ]);
    repo.updateContent.mockResolvedValue(null);
    await expect(
      service.update('listing', owner, { priceMinor: 0 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    categories.findById.mockResolvedValue(null);
    await expect(
      service.update('listing', owner, { categoryId: 'missing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('rejects invalid transitions before calling compare-and-set', async () => {
    await expect(
      service.changeStatus('listing', owner, Status.CLOSED),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repo.transitionStatus.mock.calls).toHaveLength(0);
  });
  it('uses atomic transitions including idempotent transitions and catches races', async () => {
    repo.transitionStatus.mockResolvedValue(listing);
    await service.changeStatus('listing', owner, Status.DRAFT);
    expect(repo.transitionStatus.mock.calls).toContainEqual([
      'listing',
      Status.DRAFT,
      Status.DRAFT,
      expect.any(Date),
    ]);
    await service.changeStatus('listing', admin, Status.PUBLISHED);
    repo.transitionStatus.mockResolvedValue(null);
    await expect(
      service.changeStatus('listing', owner, Status.PUBLISHED),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('deletes only after authorization and detects disappearance', async () => {
    repo.delete.mockResolvedValue(true);
    await service.remove('listing', owner);
    expect(repo.delete.mock.calls).toContainEqual(['listing']);
    repo.delete.mockResolvedValue(false);
    await expect(service.remove('listing', admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('maps every listing list without exposing seller secrets', async () => {
    const page = {
      items: [listing],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    };
    repo.findPublished.mockResolvedValue(page);
    repo.findBySeller.mockResolvedValue(page);
    repo.findAll.mockResolvedValue(page);
    const query = new PaginationDto();
    for (const result of [
      await service.catalog(new CatalogQueryDto()),
      await service.mine(owner, query),
      await service.all(query, Status.DRAFT),
    ]) {
      expect(result.meta).toEqual(page.meta);
      expect(JSON.stringify(result)).not.toMatch(/email|passwordHash/);
    }
    expect(repo.findBySeller.mock.calls).toContainEqual([owner.id, query]);
    expect(repo.findAll.mock.calls).toContainEqual([query, Status.DRAFT]);
  });
});
