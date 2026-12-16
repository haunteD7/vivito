import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

export class UpdateProfileDto {
  @Trim() @IsString() @Length(2, 100) displayName!: string;
}
