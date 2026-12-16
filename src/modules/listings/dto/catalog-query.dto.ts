import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
  registerDecorator,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { QueryInteger, Trim } from '../../../common/validation/transforms';

export enum CatalogSort {
  NEWEST = 'newest',
  PRICE_ASC = 'priceAsc',
  PRICE_DESC = 'priceDesc',
}

function ValidPriceRange(): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'validPriceRange',
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: 'minPriceMinor must not exceed maxPriceMinor' },
      validator: {
        validate: (_value: unknown, args) => {
          const query = args?.object as CatalogQueryDto;
          return (
            query.minPriceMinor === undefined ||
            query.maxPriceMinor === undefined ||
            query.minPriceMinor <= query.maxPriceMinor
          );
        },
      },
    });
}

export class CatalogQueryDto extends PaginationDto {
  @ApiProperty({
    type: () => String,
    required: false,
    minLength: 1,
    maxLength: 200,
  })
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(1, 200)
  search?: string;
  @ApiProperty({ type: () => String, required: false, format: 'uuid' })
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @IsUUID()
  categoryId?: string;
  @ApiProperty({
    type: () => String,
    required: false,
    minLength: 2,
    maxLength: 100,
  })
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(2, 100)
  city?: string;
  @ApiProperty({
    type: () => Number,
    required: false,
    minimum: 0,
    maximum: 100_000_000_000,
  })
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @QueryInteger()
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  minPriceMinor?: number;
  @ApiProperty({
    type: () => Number,
    required: false,
    minimum: 0,
    maximum: 100_000_000_000,
  })
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @QueryInteger()
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  maxPriceMinor?: number;
  @ApiProperty({ enum: CatalogSort, required: false })
  @IsEnum(CatalogSort)
  @ValidPriceRange()
  sort: CatalogSort = CatalogSort.NEWEST;
}
