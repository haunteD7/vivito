import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from './user-response.dto';

class UsersPageMetaDto {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() totalPages!: number;
}

export class UsersPageResponseDto {
  @ApiProperty({ type: () => [UserResponseDto] })
  items!: UserResponseDto[];

  @ApiProperty({ type: () => UsersPageMetaDto })
  meta!: UsersPageMetaDto;
}
