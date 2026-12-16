import { ApiProperty } from '@nestjs/swagger';
import type { AuthSession } from '../entities/auth-session.entity';

export class SessionResponseDto {
  @ApiProperty({ type: () => String })
  id!: string;
  @ApiProperty({ type: () => Date })
  createdAt!: Date;
  @ApiProperty({ type: () => Date })
  lastUsedAt!: Date;
  @ApiProperty({ type: () => Date })
  expiresAt!: Date;

  static fromEntity(session: AuthSession): SessionResponseDto {
    return {
      id: session.id,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
    };
  }
}
