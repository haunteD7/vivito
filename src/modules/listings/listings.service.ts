import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import type { Page, PaginationDto } from '../../common/dto/pagination.dto';
import { CategoriesRepository } from '../categories/categories.repository';
import { UserRole } from '../users/entities/user-role.enum';
import { ListingsRepository } from './listings.repository';
import type { Listing } from './entities/listing.entity';
import { ListingStatus } from './entities/listing-status.enum';
import { canTransitionListing } from './domain/listing-status';
import type { CatalogQueryDto } from './dto/catalog-query.dto';
import type { CreateListingDto } from './dto/create-listing.dto';
import type { UpdateListingDto } from './dto/update-listing.dto';
import { ListingResponseDto } from './dto/listing-response.dto';

@Injectable()
export class ListingsService {
  constructor(
    private readonly listings: ListingsRepository,
    private readonly categories: CategoriesRepository,
  ) {}
  private mapPage(page: Page<Listing>) {
    return {
      ...page,
      items: page.items.map((listing) =>
        ListingResponseDto.fromEntity(listing),
      ),
    };
  }
  async catalog(query: CatalogQueryDto) {
    return this.mapPage(await this.listings.findPublished(query));
  }
  async mine(user: AuthenticatedUser, query: PaginationDto) {
    return this.mapPage(await this.listings.findBySeller(user.id, query));
  }
  async all(query: PaginationDto, status?: ListingStatus) {
    return this.mapPage(await this.listings.findAll(query, status));
  }
  private async visible(id: string, user?: AuthenticatedUser) {
    const listing = await this.listings.findByIdWithSeller(id);
    if (
      !listing ||
      (listing.status !== ListingStatus.PUBLISHED &&
        listing.sellerId !== user?.id &&
        user?.role !== UserRole.ADMIN)
    )
      throw new NotFoundException('Объявление не найдено');
    return listing;
  }
  private async writable(id: string, user: AuthenticatedUser) {
    const listing = await this.visible(id, user);
    if (listing.sellerId !== user.id && user.role !== UserRole.ADMIN)
      throw new ForbiddenException('Недостаточно прав');
    return listing;
  }
  async findOne(id: string, user?: AuthenticatedUser) {
    return ListingResponseDto.fromEntity(await this.visible(id, user));
  }
  private async checkCategory(id: string) {
    if (!(await this.categories.findById(id)))
      throw new NotFoundException('Категория не найдена');
  }
  private rethrowCategoryConflict(error: unknown): never {
    if (
      (error as { driverError?: { code?: string } })?.driverError?.code ===
      '23503'
    )
      throw new ConflictException(
        'Категория или пользователь больше недоступны',
      );
    throw error;
  }
  async create(user: AuthenticatedUser, dto: CreateListingDto) {
    await this.checkCategory(dto.categoryId);
    try {
      return ListingResponseDto.fromEntity(
        await this.listings.createDraft(user.id, dto),
      );
    } catch (error) {
      this.rethrowCategoryConflict(error);
    }
  }
  async update(id: string, user: AuthenticatedUser, dto: UpdateListingDto) {
    await this.writable(id, user);
    if (dto.categoryId !== undefined) await this.checkCategory(dto.categoryId);
    try {
      const listing = await this.listings.updateContent(id, dto);
      if (!listing) throw new NotFoundException('Объявление не найдено');
      return ListingResponseDto.fromEntity(listing);
    } catch (error) {
      this.rethrowCategoryConflict(error);
    }
  }
  async changeStatus(id: string, user: AuthenticatedUser, next: ListingStatus) {
    const listing = await this.writable(id, user);
    if (!canTransitionListing(listing.status, next))
      throw new ConflictException('Недопустимый переход статуса');
    const updated = await this.listings.transitionStatus(
      id,
      listing.status,
      next,
      new Date(),
    );
    if (!updated)
      throw new ConflictException('Объявление изменено другим запросом');
    return ListingResponseDto.fromEntity(updated);
  }
  async remove(id: string, user: AuthenticatedUser) {
    await this.writable(id, user);
    if (!(await this.listings.delete(id)))
      throw new NotFoundException('Объявление не найдено');
  }
}
