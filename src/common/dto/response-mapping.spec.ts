import { User } from '../../modules/users/entities/user.entity';
import { UserRole } from '../../modules/users/entities/user-role.enum';
import {
  UserResponseDto,
  SellerResponseDto,
} from '../../modules/users/dto/user-response.dto';
import { AuthSession } from '../../modules/auth/entities/auth-session.entity';
import { SessionResponseDto } from '../../modules/auth/dto/session-response.dto';
import { Category } from '../../modules/categories/entities/category.entity';
import { CategoryResponseDto } from '../../modules/categories/dto/category-response.dto';
import { Listing } from '../../modules/listings/entities/listing.entity';
import { ListingStatus } from '../../modules/listings/entities/listing-status.enum';
import { ListingResponseDto } from '../../modules/listings/dto/listing-response.dto';

const now = new Date('2026-01-01T00:00:00Z');
const user = Object.assign(new User(), {
  id: 'user',
  email: 'private@example.com',
  displayName: 'Продавец',
  role: UserRole.USER,
  passwordHash: 'sensitive-password-hash',
  createdAt: now,
  updatedAt: now,
});

describe('explicit response mapping', () => {
  it('does not leak password hashes or seller emails', () => {
    expect(UserResponseDto.fromEntity(user)).toEqual({
      id: 'user',
      email: 'private@example.com',
      displayName: 'Продавец',
      role: UserRole.USER,
      createdAt: now,
      updatedAt: now,
    });
    expect(SellerResponseDto.fromEntity(user)).toEqual({
      id: 'user',
      displayName: 'Продавец',
    });
  });
  it('returns only safe session metadata', () => {
    const session = Object.assign(new AuthSession(), {
      id: 'session',
      userId: 'user',
      refreshTokenHash: 'sensitive-refresh-hash',
      revokedAt: null,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: now,
    });
    expect(SessionResponseDto.fromEntity(session)).toEqual({
      id: 'session',
      createdAt: now,
      lastUsedAt: now,
      expiresAt: now,
    });
  });
  it('maps category fields explicitly', () => {
    const category = Object.assign(new Category(), {
      id: 'category',
      name: 'Транспорт',
      slug: 'transport',
      createdAt: now,
      updatedAt: now,
      internal: 'not-public',
    });
    expect(CategoryResponseDto.fromEntity(category)).toEqual({
      id: 'category',
      name: 'Транспорт',
      slug: 'transport',
      createdAt: now,
      updatedAt: now,
    });
  });
  it('does not leak nested seller details from listing entities', () => {
    const listing = Object.assign(new Listing(), {
      id: 'listing',
      sellerId: user.id,
      seller: user,
      categoryId: 'category',
      title: 'Велосипед',
      description: 'Описание велосипеда',
      priceMinor: 0,
      city: 'Москва',
      status: ListingStatus.DRAFT,
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    const result = ListingResponseDto.fromEntity(listing);
    expect(result.seller).toEqual({ id: 'user', displayName: 'Продавец' });
    expect(result).toMatchObject({
      currency: 'RUB',
      priceMinor: 0,
      status: 'DRAFT',
      publishedAt: null,
    });
    expect(JSON.stringify(result)).not.toMatch(
      /private@example|sensitive|passwordHash|sellerId/,
    );
  });
});
