import { ApiProperty } from '@nestjs/swagger';
import { ListingResponseDto } from '../../listings/dto/listing-response.dto';

// HTTP response is a discriminated union; unavailable entries never include listing.
export class FavoriteViewDto {
  @ApiProperty({ format: 'uuid' }) listingId!: string;
  @ApiProperty({
    description: 'false: ответ содержит только listingId и available',
  })
  available!: boolean;
  @ApiProperty({
    type: () => ListingResponseDto,
    required: false,
    description: 'Присутствует только при available=true',
  })
  listing?: ListingResponseDto;
}
