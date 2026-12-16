import type { AuthSession } from './entities/auth-session.entity';

export abstract class SessionsRepository {
  abstract create(
    input: Pick<AuthSession, 'userId' | 'refreshTokenHash' | 'expiresAt'>,
  ): Promise<AuthSession>;
  abstract findActiveById(
    id: string,
    userId: string,
    now: Date,
  ): Promise<AuthSession | null>;
  abstract findActiveByUser(userId: string, now: Date): Promise<AuthSession[]>;
  // Match old hash, expiry and revocation in one atomic update; never extend expiresAt.
  abstract rotateToken(
    oldHash: string,
    newHash: string,
    now: Date,
  ): Promise<AuthSession | null>;
  abstract revoke(id: string, userId: string, now: Date): Promise<boolean>;
  abstract deleteExpired(now: Date): Promise<number>;
}
