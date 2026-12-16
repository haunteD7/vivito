import { ApiProperty } from '@nestjs/swagger';
import type { Category } from '../entities/category.entity';

export class CategoryResponseDto {
  @ApiProperty({ type: () => String })
  id!: string;
  @ApiProperty({ type: () => String })
  name!: string;
  @ApiProperty({ type: () => String })
  slug!: string;
  @ApiProperty({ type: () => Date })
  createdAt!: Date;
  @ApiProperty({ type: () => Date })
  updatedAt!: Date;

  static fromEntity(category: Category): CategoryResponseDto {
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      createdAt: category.createdAt,
      updatedAt: category.updatedAt,
    };
  }
}
