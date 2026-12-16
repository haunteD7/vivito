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
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(1, 200)
  search?: string;
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @IsUUID()
  categoryId?: string;
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(2, 100)
  city?: string;
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @QueryInteger()
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  minPriceMinor?: number;
  @ValidateIf((_o, value: unknown) => value !== undefined)
  @QueryInteger()
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  maxPriceMinor?: number;
  @IsEnum(CatalogSort) @ValidPriceRange() sort: CatalogSort =
    CatalogSort.NEWEST;
}
