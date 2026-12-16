import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto';

export class AuthResponseDto {
  @ApiProperty({ type: () => UserResponseDto })
  user!: UserResponseDto;
  @ApiProperty({ type: () => String })
  accessToken!: string;
  @ApiProperty({ type: () => String })
  refreshToken!: string;
  @ApiProperty({ type: () => Number })
  expiresIn!: number;
}
