import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import { NormalizeEmail, Trim } from '../../../common/validation/transforms';

export class RegisterDto {
  @NormalizeEmail() @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(12, 128) password!: string;
  @Trim() @IsString() @Length(2, 100) displayName!: string;
}
