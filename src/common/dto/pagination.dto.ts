import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { QueryInteger } from '../validation/transforms';

export class PaginationDto {
  @ApiProperty({
    type: () => Number,
    required: false,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @QueryInteger()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;
  @ApiProperty({
    type: () => Number,
    required: false,
    minimum: 1,
    maximum: 100,
  })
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
