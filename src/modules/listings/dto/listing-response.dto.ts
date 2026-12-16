import { ApiProperty } from '@nestjs/swagger';
import type { Listing } from '../entities/listing.entity';
import { ListingStatus } from '../entities/listing-status.enum';
import { SellerResponseDto } from '../../users/dto/user-response.dto';

export class ListingResponseDto {
  @ApiProperty({ type: () => String })
  id!: string;
  @ApiProperty({ type: () => SellerResponseDto })
  seller!: SellerResponseDto;
  @ApiProperty({ type: () => String })
  categoryId!: string;
  @ApiProperty({ type: () => String })
  title!: string;
  @ApiProperty({ type: () => String })
  description!: string;
  @ApiProperty({ type: () => Number })
  priceMinor!: number;
  @ApiProperty({ enum: ['RUB'], type: String })
  currency!: 'RUB';
  @ApiProperty({ type: () => String })
  city!: string;
  @ApiProperty({ enum: ListingStatus })
  status!: ListingStatus;
  @ApiProperty({ type: () => Date, nullable: true })
  publishedAt!: Date | null;
  @ApiProperty({ type: () => Date })
  createdAt!: Date;
  @ApiProperty({ type: () => Date })
  updatedAt!: Date;

  // Caller must load the seller and enforce visibility before mapping.
  static fromEntity(listing: Listing): ListingResponseDto {
    return {
      id: listing.id,
      seller: SellerResponseDto.fromEntity(listing.seller),
      categoryId: listing.categoryId,
      title: listing.title,
      description: listing.description,
      priceMinor: listing.priceMinor,
      currency: 'RUB',
      city: listing.city,
      status: listing.status,
      publishedAt: listing.publishedAt,
      createdAt: listing.createdAt,
      updatedAt: listing.updatedAt,
    };
  }
}
