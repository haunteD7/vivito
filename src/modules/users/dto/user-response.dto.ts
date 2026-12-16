import { ApiProperty } from '@nestjs/swagger';
import type { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.enum';

export class UserResponseDto {
  @ApiProperty({ type: () => String })
  id!: string;
  @ApiProperty({ type: () => String })
  email!: string;
  @ApiProperty({ type: () => String })
  displayName!: string;
  @ApiProperty({ enum: UserRole })
  role!: UserRole;
  @ApiProperty({ type: () => Date })
  createdAt!: Date;
  @ApiProperty({ type: () => Date })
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
  @ApiProperty({ type: () => String })
  id!: string;
  @ApiProperty({ type: () => String })
  displayName!: string;

  static fromEntity(user: User): SellerResponseDto {
    return { id: user.id, displayName: user.displayName };
  }
}
