import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../database/paginate';
import { UsersRepository } from './users.repository';
import { User } from './entities/user.entity';
import { UserRole } from './entities/user-role.enum';
import { Listing } from '../listings/entities/listing.entity';

@Injectable()
export class PostgresUsersRepository extends UsersRepository {
  constructor(private readonly db: DataSource) {
    super();
  }

  findById(id: string) {
    return this.db.getRepository(User).findOneBy({ id });
  }

  findByEmailWithPassword(email: string) {
    return this.db
      .getRepository(User)
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  findPage(query: PaginationDto) {
    return paginate(
      this.db
        .getRepository(User)
        .createQueryBuilder('u')
        .orderBy('u.createdAt', 'DESC')
        .addOrderBy('u.id', 'DESC'),
      query,
    );
  }

  async createUser(
    input: Pick<User, 'email' | 'passwordHash' | 'displayName'>,
  ) {
    const repo = this.db.getRepository(User);
    const user = await repo.save(
      repo.create({
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        displayName: input.displayName,
        role: UserRole.USER,
      }),
    );
    return (await this.findById(user.id))!;
  }

  async updateDisplayName(id: string, displayName: string) {
    await this.db.getRepository(User).update({ id }, { displayName });
    return this.findById(id);
  }

  deleteAccountAtomically(
    id: string,
  ): Promise<'deleted' | 'not_found' | 'last_admin'> {
    return this.db.transaction(async (manager) => {
      // All account deletions take the same lock BEFORE reading roles/counts.
      // This avoids the two-admin write skew and row-lock deadlocks.
      await manager.query('SELECT pg_advisory_xact_lock(1797465600)');
      const users = manager.getRepository(User);
      const user = await users.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) return 'not_found';
      if (
        user.role === UserRole.ADMIN &&
        (await users.countBy({ role: UserRole.ADMIN })) <= 1
      )
        return 'last_admin';
      await manager.delete(Listing, { sellerId: id });
      // Session and favorite FKs cascade; any failure rolls the whole deletion back.
      await users.delete({ id });
      return 'deleted';
    });
  }
}
