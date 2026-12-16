import { IsString, Length, Matches, ValidateIf } from 'class-validator';
import { AtLeastOneOf } from '../../../common/validation/patch.validator';
import { Trim } from '../../../common/validation/transforms';

export class UpdateCategoryDto {
  @ValidateIf(
    (object: UpdateCategoryDto, value: unknown) =>
      value !== undefined || object.slug === undefined,
  )
  @AtLeastOneOf(['name', 'slug'])
  @Trim()
  @IsString()
  @Length(2, 100)
  name?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @Length(1, 100)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  slug?: string;
}
