import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

export class UpdateProfileDto {
  @ApiProperty({ type: () => String, minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  displayName!: string;
}
