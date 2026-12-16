import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import type { Page, PaginationDto } from '../common/dto/pagination.dto';

export async function paginate<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  { page, limit }: PaginationDto,
): Promise<Page<T>> {
  const offset = BigInt(page - 1) * BigInt(limit);
  // PostgreSQL OFFSET is int8; enormous valid page numbers are simply empty.
  if (offset > BigInt(Number.MAX_SAFE_INTEGER)) {
    const total = await query.getCount();
    return {
      items: [],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
  const [items, total] = await query
    .skip(Number(offset))
    .take(limit)
    .getManyAndCount();
  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
