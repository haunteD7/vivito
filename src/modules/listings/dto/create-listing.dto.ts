import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

export class CreateListingDto {
  @ApiProperty({ type: () => String, minLength: 3, maxLength: 120 })
  @Trim()
  @IsString()
  @Length(3, 120)
  title!: string;
  @ApiProperty({ type: () => String, minLength: 10, maxLength: 5000 })
  @Trim()
  @IsString()
  @Length(10, 5000)
  description!: string;
  @ApiProperty({ type: () => Number, minimum: 0, maximum: 100_000_000_000 })
  @IsInt()
  @Min(0)
  @Max(100_000_000_000)
  priceMinor!: number;
  @ApiProperty({ type: () => String, format: 'uuid' })
  @IsUUID()
  categoryId!: string;
  @ApiProperty({ type: () => String, minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  city!: string;
}
