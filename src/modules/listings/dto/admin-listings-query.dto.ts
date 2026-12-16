import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, ValidateIf } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { ListingStatus } from '../entities/listing-status.enum';
export class AdminListingsQueryDto extends PaginationDto {
  @ApiProperty({ enum: ListingStatus, required: false })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(ListingStatus)
  status?: ListingStatus;
}
