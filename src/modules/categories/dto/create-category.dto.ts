import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

export class CreateCategoryDto {
  @ApiProperty({ type: () => String, minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name!: string;
  @ApiProperty({ type: () => String, minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  slug!: string;
}
