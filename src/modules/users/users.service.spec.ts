/* eslint-disable @typescript-eslint/unbound-method -- Methods asserted below are Jest mocks or spies. */
import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordService } from '../../common/security/password.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { User } from './entities/user.entity';
import { UserRole } from './entities/user-role.enum';
import type { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let repository: jest.Mocked<UsersRepository>;
  let passwords: PasswordService;
  let service: UsersService;
  let user: User;

  beforeEach(() => {
    repository = {
      findById: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      findPage: jest.fn(),
      createUser: jest.fn(),
      updateDisplayName: jest.fn(),
      deleteAccountAtomically: jest.fn(),
    };
    passwords = new PasswordService();
    jest.spyOn(passwords, 'verify').mockResolvedValue(true);
    service = new UsersService(repository, passwords);
    user = Object.assign(new User(), {
      id: 'user-id',
      email: 'user@example.com',
      displayName: 'User',
      passwordHash: 'must-never-leak',
      role: UserRole.USER,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    repository.findById.mockResolvedValue(user);
    repository.findByEmailWithPassword.mockResolvedValue(user);
  });

  it('explicitly maps profile responses without password hashes', async () => {
    const result = await service.findById(user.id);
    expect(result.id).toBe(user.id);
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('maps every paginated item and retains pagination metadata', async () => {
    const query = new PaginationDto();
    const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };
    repository.findPage.mockResolvedValue({ items: [user], meta });
    const result = await service.findPage(query);
    expect(result.meta).toEqual(meta);
    expect(result.items[0]).not.toHaveProperty('passwordHash');
    expect(repository.findPage).toHaveBeenCalledWith(query);
  });

  it('updates only the display name and maps the result', async () => {
    repository.updateDisplayName.mockResolvedValue(user);
    expect(await service.updateProfile(user.id, 'New name')).not.toHaveProperty(
      'passwordHash',
    );
    expect(repository.updateDisplayName).toHaveBeenCalledWith(
      user.id,
      'New name',
    );
  });

  it('reports missing profiles', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(service.findById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    repository.updateDisplayName.mockResolvedValue(null);
    await expect(
      service.updateProfile('missing', 'New name'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('requires the current password before invoking transactional deletion', async () => {
    jest.spyOn(passwords, 'verify').mockResolvedValue(false);
    await expect(
      service.deleteAccount(user.id, 'wrong password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(repository.deleteAccountAtomically).not.toHaveBeenCalled();
  });

  it('fails closed if the credential lookup now belongs to another user', async () => {
    repository.findByEmailWithPassword.mockResolvedValue(
      Object.assign(new User(), user, { id: 'different' }),
    );
    await expect(
      service.deleteAccount(user.id, 'password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(repository.deleteAccountAtomically).not.toHaveBeenCalled();
  });

  it('deletes through the repository atomic last-admin-safe operation', async () => {
    repository.deleteAccountAtomically.mockResolvedValue('deleted');
    await expect(
      service.deleteAccount(user.id, 'current password'),
    ).resolves.toBeUndefined();
    expect(passwords.verify).toHaveBeenCalledWith(
      user.passwordHash,
      'current password',
    );
    expect(repository.deleteAccountAtomically).toHaveBeenCalledWith(user.id);
  });

  it('returns a conflict rather than deleting the last administrator', async () => {
    repository.deleteAccountAtomically.mockResolvedValue('last_admin');
    await expect(
      service.deleteAccount(user.id, 'password'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('handles an account deleted concurrently', async () => {
    repository.deleteAccountAtomically.mockResolvedValue('not_found');
    await expect(
      service.deleteAccount(user.id, 'password'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
