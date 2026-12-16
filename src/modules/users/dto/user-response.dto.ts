import type { User } from '../entities/user.entity';
import type { UserRole } from '../entities/user-role.enum';

export class UserResponseDto {
  id!: string;
  email!: string;
  displayName!: string;
  role!: UserRole;
  createdAt!: Date;
  updatedAt!: Date;

  static fromEntity(user: User): UserResponseDto {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}

export class SellerResponseDto {
  id!: string;
  displayName!: string;

  static fromEntity(user: User): SellerResponseDto {
    return { id: user.id, displayName: user.displayName };
  }
}
