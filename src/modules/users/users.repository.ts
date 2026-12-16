import type { Page } from '../../common/dto/pagination.dto';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import type { User } from './entities/user.entity';

export abstract class UsersRepository {
  abstract findById(id: string): Promise<User | null>;
  abstract findByEmailWithPassword(email: string): Promise<User | null>;
  abstract findPage(query: PaginationDto): Promise<Page<User>>;
  // Public registration cannot choose a role.
  abstract createUser(
    input: Pick<User, 'email' | 'passwordHash' | 'displayName'>,
  ): Promise<User>;
  abstract updateDisplayName(
    id: string,
    displayName: string,
  ): Promise<User | null>;
  // Implementation must lock/check the last admin and delete dependent data atomically.
  abstract deleteAccountAtomically(
    id: string,
  ): Promise<'deleted' | 'not_found' | 'last_admin'>;
}
