import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class RefreshDto {
  @ApiProperty({ type: () => String, minLength: 43, maxLength: 512 })
  @IsString()
  @Length(43, 512)
  refreshToken!: string;
}
