import type { AuthSession } from '../entities/auth-session.entity';

export class SessionResponseDto {
  id!: string;
  createdAt!: Date;
  lastUsedAt!: Date;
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
