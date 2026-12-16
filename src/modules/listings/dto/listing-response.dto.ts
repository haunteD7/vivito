import type { Listing } from '../entities/listing.entity';
import type { ListingStatus } from '../entities/listing-status.enum';
import { SellerResponseDto } from '../../users/dto/user-response.dto';

export class ListingResponseDto {
  id!: string;
  seller!: SellerResponseDto;
  categoryId!: string;
  title!: string;
  description!: string;
  priceMinor!: number;
  currency!: 'RUB';
  city!: string;
  status!: ListingStatus;
  publishedAt!: Date | null;
  createdAt!: Date;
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
