import { IsInt, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

export class CreateListingDto {
  @Trim() @IsString() @Length(3, 120) title!: string;
  @Trim() @IsString() @Length(10, 5000) description!: string;
  @IsInt() @Min(0) @Max(100_000_000_000) priceMinor!: number;
  @IsUUID() categoryId!: string;
  @Trim() @IsString() @Length(2, 100) city!: string;
}
