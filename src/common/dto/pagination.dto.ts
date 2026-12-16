import { IsInt, Max, Min } from 'class-validator';
import { QueryInteger } from '../validation/transforms';

export class PaginationDto {
  @QueryInteger()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;
  @QueryInteger()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export interface Page<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
