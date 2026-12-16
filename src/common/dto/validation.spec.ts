import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { ClassConstructor } from 'class-transformer';
import { RegisterDto } from '../../modules/auth/dto/register.dto';
import { LoginDto } from '../../modules/auth/dto/login.dto';
import { RefreshDto } from '../../modules/auth/dto/refresh.dto';
import { DeleteAccountDto } from '../../modules/users/dto/delete-account.dto';
import { UpdateProfileDto } from '../../modules/users/dto/update-profile.dto';
import { CreateCategoryDto } from '../../modules/categories/dto/create-category.dto';
import { UpdateCategoryDto } from '../../modules/categories/dto/update-category.dto';
import { CreateListingDto } from '../../modules/listings/dto/create-listing.dto';
import { UpdateListingDto } from '../../modules/listings/dto/update-listing.dto';
import {
  CatalogQueryDto,
  CatalogSort,
} from '../../modules/listings/dto/catalog-query.dto';
import { ChangeListingStatusDto } from '../../modules/listings/dto/change-listing-status.dto';
import { PaginationDto } from './pagination.dto';

const listing = {
  title: 'Велосипед',
  description: 'Исправный городской велосипед',
  priceMinor: 1500000,
  city: 'Москва',
  categoryId: 'b0cbb2f6-442a-4b54-87a1-c850c65097c0',
};
async function errors<T extends object>(
  cls: ClassConstructor<T>,
  input: object,
) {
  return validate(plainToInstance(cls, input), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

describe('input DTOs', () => {
  it('normalizes email/name but does not trim passwords', async () => {
    const dto = plainToInstance(RegisterDto, {
      email: ' USER@Example.com ',
      displayName: ' Имя ',
      password: ' password12345 ',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto).toMatchObject({
      email: 'user@example.com',
      displayName: 'Имя',
      password: ' password12345 ',
    });
  });
  it.each(['role', 'passwordHash', 'id'])(
    'rejects registration field %s',
    async (field) => {
      expect(
        await errors(RegisterDto, {
          email: 'user@example.com',
          displayName: 'Имя',
          password: 'password12345',
          [field]: 'ADMIN',
        }),
      ).not.toHaveLength(0);
    },
  );
  it.each(['short', 'a'.repeat(129)])(
    'rejects invalid passwords',
    async (password) => {
      expect(
        await errors(LoginDto, { email: 'user@example.com', password }),
      ).not.toHaveLength(0);
      expect(await errors(DeleteAccountDto, { password })).not.toHaveLength(0);
    },
  );
  it('validates opaque refresh tokens and required profile names', async () => {
    expect(
      await errors(RefreshDto, { refreshToken: 'a'.repeat(43) }),
    ).toHaveLength(0);
    expect(
      await errors(RefreshDto, { refreshToken: 'short' }),
    ).not.toHaveLength(0);
    expect(await errors(UpdateProfileDto, {})).not.toHaveLength(0);
    expect(
      await errors(UpdateProfileDto, { displayName: '   ' }),
    ).not.toHaveLength(0);
  });
  it('accepts valid listing content and the maximum price', async () => {
    expect(await errors(CreateListingDto, listing)).toHaveLength(0);
    expect(
      await errors(CreateListingDto, {
        ...listing,
        priceMinor: 100_000_000_000,
      }),
    ).toHaveLength(0);
  });
  it.each([-1, 1.5, 100_000_000_001, '100', null, true])(
    'rejects invalid listing price %s',
    async (priceMinor) => {
      expect(
        await errors(CreateListingDto, { ...listing, priceMinor }),
      ).not.toHaveLength(0);
    },
  );
  it.each(['sellerId', 'status', 'createdAt', 'id'])(
    'rejects listing field %s',
    async (field) => {
      expect(
        await errors(CreateListingDto, { ...listing, [field]: 'injected' }),
      ).not.toHaveLength(0);
    },
  );
  it('rejects blank content and invalid UUID', async () => {
    for (const field of ['title', 'description', 'city', 'categoryId']) {
      expect(
        await errors(CreateListingDto, { ...listing, [field]: '  ' }),
      ).not.toHaveLength(0);
    }
  });
  it('requires nonempty PATCH and rejects null in every listing field', async () => {
    expect(await errors(UpdateListingDto, {})).not.toHaveLength(0);
    for (const field of Object.keys(listing)) {
      expect(
        await errors(UpdateListingDto, { [field]: null }),
      ).not.toHaveLength(0);
      expect(
        await errors(UpdateListingDto, {
          [field]: listing[field as keyof typeof listing],
        }),
      ).toHaveLength(0);
    }
    expect(await errors(UpdateListingDto, { priceMinor: 0 })).toHaveLength(0);
  });
  it('validates category slugs and nonempty category PATCH', async () => {
    expect(
      await errors(CreateCategoryDto, {
        name: 'Транспорт',
        slug: 'transport-1',
      }),
    ).toHaveLength(0);
    expect(
      await errors(CreateCategoryDto, { name: 'Транспорт', slug: '../ALL' }),
    ).not.toHaveLength(0);
    expect(await errors(UpdateCategoryDto, {})).not.toHaveLength(0);
    expect(await errors(UpdateCategoryDto, { name: null })).not.toHaveLength(0);
    expect(await errors(UpdateCategoryDto, { slug: null })).not.toHaveLength(0);
    expect(await errors(UpdateCategoryDto, { slug: 'transport' })).toHaveLength(
      0,
    );
    expect(await errors(UpdateCategoryDto, { name: 'Транспорт' })).toHaveLength(
      0,
    );
  });
  it('accepts only known statuses', async () => {
    expect(
      await errors(ChangeListingStatusDto, { status: 'PUBLISHED' }),
    ).toHaveLength(0);
    expect(
      await errors(ChangeListingStatusDto, { status: 'DELETED' }),
    ).not.toHaveLength(0);
  });
  it('supplies pagination and sort defaults', async () => {
    expect(plainToInstance(CatalogQueryDto, {})).toMatchObject({
      page: 1,
      limit: 20,
      sort: CatalogSort.NEWEST,
    });
    expect(
      await errors(CatalogQueryDto, {
        page: '2',
        limit: '100',
        minPriceMinor: '0',
        maxPriceMinor: '100',
      }),
    ).toHaveLength(0);
  });
  it.each([
    '',
    '0',
    '-1',
    '1.5',
    '1e2',
    'Infinity',
    '9007199254740992',
    true,
    null,
    ['1'],
  ])('rejects invalid page %s', async (page) => {
    expect(await errors(PaginationDto, { page })).not.toHaveLength(0);
  });
  it('rejects bad ranges, unknown sorts and invalid limits', async () => {
    expect(
      await errors(CatalogQueryDto, {
        minPriceMinor: '100',
        maxPriceMinor: '50',
      }),
    ).not.toHaveLength(0);
    expect(
      await errors(CatalogQueryDto, { sort: 'title;DROP TABLE listings' }),
    ).not.toHaveLength(0);
    expect(await errors(CatalogQueryDto, { limit: '101' })).not.toHaveLength(0);
    expect(await errors(CatalogQueryDto, { city: null })).not.toHaveLength(0);
  });
});
