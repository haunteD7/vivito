import { IsEnum } from 'class-validator';
import { ListingStatus } from '../entities/listing-status.enum';

export class ChangeListingStatusDto {
  @IsEnum(ListingStatus) status!: ListingStatus;
}
