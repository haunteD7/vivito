import { IsString, Length, Matches } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

export class CreateCategoryDto {
  @Trim() @IsString() @Length(2, 100) name!: string;
  @Trim()
  @IsString()
  @Length(1, 100)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  slug!: string;
}
