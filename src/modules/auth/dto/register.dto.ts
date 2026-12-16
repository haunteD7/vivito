import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import { NormalizeEmail, Trim } from '../../../common/validation/transforms';

export class RegisterDto {
  @ApiProperty({ type: () => String, format: 'email', maxLength: 254 })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;
  @ApiProperty({
    type: () => String,
    minLength: 12,
    maxLength: 128,
    writeOnly: true,
  })
  @IsString()
  @Length(12, 128)
  password!: string;
  @ApiProperty({ type: () => String, minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  displayName!: string;
}
