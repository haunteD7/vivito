import {
  IsInt,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { AtLeastOneOf } from '../../../common/validation/patch.validator';
import { Trim } from '../../../common/validation/transforms';

export class UpdateListingDto {
  @ValidateIf(
    (object: UpdateListingDto, value: unknown) =>
      value !== undefined ||
      [
        object.description,
        object.priceMinor,
        object.categoryId,
        object.city,
      ].every((field) => field === undefined),
  )
  @AtLeastOneOf(['title', 'description', 'priceMinor', 'categoryId', 'city'])
  @Trim()
  @IsString()
  @Length(3, 120)
  title?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(10, 5000)
  description?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  priceMinor?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  categoryId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(2, 100)
  city?: string;
}
