import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, LessThanOrEqual, MoreThan } from 'typeorm';
import { SessionsRepository } from './sessions.repository';
import { AuthSession } from './entities/auth-session.entity';

@Injectable()
export class PostgresSessionsRepository extends SessionsRepository {
  constructor(private readonly db: DataSource) {
    super();
  }
  async create(
    input: Pick<AuthSession, 'userId' | 'refreshTokenHash' | 'expiresAt'>,
  ) {
    const repo = this.db.getRepository(AuthSession);
    const session = await repo.save(
      repo.create({
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
      }),
    );
    return (await repo.findOneBy({ id: session.id }))!;
  }
  findActiveById(id: string, userId: string, now: Date) {
    return this.db
      .getRepository(AuthSession)
      .findOneBy({ id, userId, revokedAt: IsNull(), expiresAt: MoreThan(now) });
  }
  findActiveByUser(userId: string, now: Date) {
    return this.db.getRepository(AuthSession).find({
      where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(now) },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }
  async rotateToken(oldHash: string, newHash: string, now: Date) {
    // RETURNING + reselect happen under the same transaction/row lock.
    return this.db.transaction(async (manager) => {
      const result = await manager
        .getRepository(AuthSession)
        .createQueryBuilder()
        .update()
        .set({ refreshTokenHash: newHash, lastUsedAt: now })
        .where(
          'refresh_token_hash = :oldHash AND revoked_at IS NULL AND expires_at > :now',
          { oldHash, now },
        )
        .returning('id')
        .execute();
      const rows = result.raw as { id: string }[];
      return rows[0]
        ? manager.getRepository(AuthSession).findOneBy({ id: rows[0].id })
        : null;
    });
  }
  async revoke(id: string, userId: string, now: Date) {
    const result = await this.db
      .getRepository(AuthSession)
      .update({ id, userId, revokedAt: IsNull() }, { revokedAt: now });
    return result.affected === 1;
  }
  async deleteExpired(now: Date) {
    return (
      (
        await this.db
          .getRepository(AuthSession)
          .delete({ expiresAt: LessThanOrEqual(now) })
      ).affected ?? 0
    );
  }
}
