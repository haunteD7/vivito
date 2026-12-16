import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../database/paginate';
import { ListingsRepository } from './listings.repository';
import { Listing } from './entities/listing.entity';
import { ListingStatus } from './entities/listing-status.enum';
import { CatalogSort, CatalogQueryDto } from './dto/catalog-query.dto';
import { canTransitionListing } from './domain/listing-status';

type Content = Pick<
  Listing,
  'title' | 'description' | 'priceMinor' | 'categoryId' | 'city'
>;
function contentPatch(input: Partial<Content>): Partial<Content> {
  const patch: Partial<Content> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.priceMinor !== undefined) patch.priceMinor = input.priceMinor;
  if (input.categoryId !== undefined) patch.categoryId = input.categoryId;
  if (input.city !== undefined) patch.city = input.city;
  return patch;
}
function literalSearch(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

@Injectable()
export class PostgresListingsRepository extends ListingsRepository {
  constructor(private readonly db: DataSource) {
    super();
  }
  private query() {
    return this.db
      .getRepository(Listing)
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.seller', 'seller');
  }
  findByIdWithSeller(id: string) {
    return this.query().where('l.id = :id', { id }).getOne();
  }
  findPublished(query: CatalogQueryDto) {
    const builder = this.query().where('l.status = :status', {
      status: ListingStatus.PUBLISHED,
    });
    if (query.categoryId)
      builder.andWhere('l.categoryId = :category', {
        category: query.categoryId,
      });
    if (query.city)
      builder.andWhere('lower(l.city) = lower(:city)', { city: query.city });
    if (query.search)
      builder.andWhere(
        '(l.title ILIKE :search OR l.description ILIKE :search)',
        { search: `%${literalSearch(query.search)}%` },
      );
    if (query.minPriceMinor !== undefined)
      builder.andWhere('l.priceMinor >= :min', { min: query.minPriceMinor });
    if (query.maxPriceMinor !== undefined)
      builder.andWhere('l.priceMinor <= :max', { max: query.maxPriceMinor });
    if (query.sort === CatalogSort.PRICE_ASC)
      builder.orderBy('l.priceMinor', 'ASC');
    else if (query.sort === CatalogSort.PRICE_DESC)
      builder.orderBy('l.priceMinor', 'DESC');
    else builder.orderBy('l.createdAt', 'DESC');
    return paginate(builder.addOrderBy('l.id', 'DESC'), query);
  }
  findBySeller(sellerId: string, query: PaginationDto) {
    return paginate(
      this.query()
        .where('l.sellerId = :sellerId', { sellerId })
        .orderBy('l.createdAt', 'DESC')
        .addOrderBy('l.id', 'DESC'),
      query,
    );
  }
  findAll(query: PaginationDto, status?: ListingStatus) {
    const builder = this.query()
      .orderBy('l.createdAt', 'DESC')
      .addOrderBy('l.id', 'DESC');
    if (status !== undefined) builder.where('l.status = :status', { status });
    return paginate(builder, query);
  }
  async createDraft(sellerId: string, input: Content) {
    const repo = this.db.getRepository(Listing);
    const listing = await repo.save(
      repo.create({
        ...contentPatch(input),
        sellerId,
        status: ListingStatus.DRAFT,
        publishedAt: null,
      }),
    );
    return (await this.findByIdWithSeller(listing.id))!;
  }
  async updateContent(id: string, input: Partial<Content>) {
    const patch = contentPatch(input);
    if (Object.keys(patch).length)
      await this.db.getRepository(Listing).update({ id }, patch);
    return this.findByIdWithSeller(id);
  }
  async transitionStatus(
    id: string,
    expected: ListingStatus,
    next: ListingStatus,
    now: Date,
  ) {
    if (!canTransitionListing(expected, next)) return null;
    return this.db.transaction(async (manager) => {
      const repo = manager.getRepository(Listing);
      const listing = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!listing || listing.status !== expected) return null;
      if (expected !== next) {
        listing.status = next;
        if (next === ListingStatus.PUBLISHED && listing.publishedAt === null)
          listing.publishedAt = now;
        await repo.save(listing);
      }
      return repo.findOne({ where: { id }, relations: { seller: true } });
    });
  }
  async delete(id: string) {
    return (await this.db.getRepository(Listing).delete({ id })).affected === 1;
  }
}
