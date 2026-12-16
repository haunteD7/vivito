import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Page, PaginationDto } from '../../common/dto/pagination.dto';
import { PasswordService } from '../../common/security/password.service';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersRepository } from './users.repository';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwords: PasswordService,
  ) {}

  async findById(id: string): Promise<UserResponseDto> {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return UserResponseDto.fromEntity(user);
  }

  async findPage(query: PaginationDto): Promise<Page<UserResponseDto>> {
    const page = await this.users.findPage(query);
    return {
      items: page.items.map((user) => UserResponseDto.fromEntity(user)),
      meta: page.meta,
    };
  }

  async updateProfile(
    id: string,
    displayName: string,
  ): Promise<UserResponseDto> {
    const user = await this.users.updateDisplayName(id, displayName);
    if (!user) throw new NotFoundException('User not found');
    return UserResponseDto.fromEntity(user);
  }

  async deleteAccount(id: string, password: string): Promise<void> {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('User not found');
    const withPassword = await this.users.findByEmailWithPassword(user.email);
    if (
      !withPassword ||
      withPassword.id !== id ||
      !(await this.passwords.verify(withPassword.passwordHash, password))
    ) {
      throw new UnauthorizedException('Invalid password');
    }
    // Repository owns all deletion locks/cascades and the last-admin invariant.
    const outcome = await this.users.deleteAccountAtomically(id);
    if (outcome === 'last_admin') {
      throw new ConflictException('The last administrator cannot be deleted');
    }
    if (outcome === 'not_found') throw new NotFoundException('User not found');
  }
}
