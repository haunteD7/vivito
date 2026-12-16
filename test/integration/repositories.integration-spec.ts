import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { Test } from '@nestjs/testing';
import { databaseOptions } from '../../src/database/data-source';
import { seedCategories } from '../../src/database/seeds/categories';
import { PostgresUsersRepository } from '../../src/modules/users/postgres-users.repository';
import { PostgresCategoriesRepository } from '../../src/modules/categories/postgres-categories.repository';
import { PostgresListingsRepository } from '../../src/modules/listings/postgres-listings.repository';
import { PostgresFavoritesRepository } from '../../src/modules/favorites/postgres-favorites.repository';
import { PostgresSessionsRepository } from '../../src/modules/auth/postgres-sessions.repository';
import { User } from '../../src/modules/users/entities/user.entity';
import { UserRole } from '../../src/modules/users/entities/user-role.enum';
import { Listing } from '../../src/modules/listings/entities/listing.entity';
import { ListingStatus as Status } from '../../src/modules/listings/entities/listing-status.enum';
import { AuthSession } from '../../src/modules/auth/entities/auth-session.entity';
import { Favorite } from '../../src/modules/favorites/entities/favorite.entity';
import { PaginationDto } from '../../src/common/dto/pagination.dto';
import {
  CatalogQueryDto,
  CatalogSort,
} from '../../src/modules/listings/dto/catalog-query.dto';
import { UsersRepository } from '../../src/modules/users/users.repository';
import { CategoriesRepository } from '../../src/modules/categories/categories.repository';
import { ListingsRepository } from '../../src/modules/listings/listings.repository';
import { FavoritesRepository } from '../../src/modules/favorites/favorites.repository';
import { SessionsRepository } from '../../src/modules/auth/sessions.repository';

describe('PostgreSQL repositories (real migrations)', () => {
  let container: StartedPostgreSqlContainer | undefined;
  let db: DataSource;
  let users: PostgresUsersRepository;
  let categories: PostgresCategoriesRepository;
  let listings: PostgresListingsRepository;
  let favorites: PostgresFavoritesRepository;
  let sessions: PostgresSessionsRepository;
  const page = () => new PaginationDto();
  const now = new Date('2030-01-01T00:00:00Z');
  const user = (email = `${randomUUID()}@example.test`) =>
    users.createUser({
      email,
      passwordHash: 'test-hash-not-a-real-password',
      displayName: 'Test user',
    });
  const category = (slug = `category-${randomUUID()}`) =>
    categories.create({ name: 'Category', slug });
  async function draft(priceMinor = 100) {
    const seller = await user();
    const cat = await category();
    return listings.createDraft(seller.id, {
      title: 'Test listing',
      description: 'Detailed test description',
      city: 'Москва',
      categoryId: cat.id,
      priceMinor,
    });
  }
  async function published(priceMinor = 100) {
    const item = await draft(priceMinor);
    return (await listings.transitionStatus(
      item.id,
      Status.DRAFT,
      Status.PUBLISHED,
      now,
    ))!;
  }

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.4-bookworm')
      .withDatabase('vivito_test')
      .start();
    db = new DataSource(databaseOptions(container.getConnectionUri()));
    await db.initialize();
    await db.runMigrations();
    users = new PostgresUsersRepository(db);
    categories = new PostgresCategoriesRepository(db);
    listings = new PostgresListingsRepository(db);
    favorites = new PostgresFavoritesRepository(db);
    sessions = new PostgresSessionsRepository(db);
  });
  beforeEach(async () => {
    // This suite NEVER accepts a user-supplied connection URL for destructive cleanup.
    const identity = await db.query<{ name: string }[]>(
      'SELECT current_database() AS name',
    );
    if (
      !container ||
      identity[0]?.name !== 'vivito_test' ||
      process.env.NODE_ENV !== 'test'
    )
      throw new Error('Unsafe test cleanup');
    await db.query(
      'TRUNCATE auth_sessions, favorites, listings, categories, users CASCADE',
    );
  });
  afterAll(async () => {
    try {
      if (db?.isInitialized) await db.destroy();
    } finally {
      await container?.stop();
    }
  });

  it('applies, reverts and reapplies the initial migration on an empty database', async () => {
    expect(await db.showMigrations()).toBe(false);
    await db.undoLastMigration();
    expect(await db.showMigrations()).toBe(true);
    await db.runMigrations();
    expect(await users.findPage(page())).toMatchObject({
      items: [],
      meta: { total: 0 },
    });
  });

  it('boots the real Nest module and resolves every repository', async () => {
    const previous = { ...process.env };
    process.env.DATABASE_URL = container!.getConnectionUri();
    process.env.JWT_SECRET = 'integration-secret-with-at-least-32-characters';
    const { AppModule } = await import('../../src/app.module');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    try {
      await module.init();
      for (const token of [
        UsersRepository,
        CategoriesRepository,
        ListingsRepository,
        FavoritesRepository,
        SessionsRepository,
      ])
        expect(module.get(token)).toBeDefined();
      expect(await module.get(CategoriesRepository).findAll()).toEqual([]);
    } finally {
      await module.close();
      process.env = previous;
    }
  });

  it('normalizes email, forces USER and hides secrets on ordinary reads', async () => {
    const created = await users.createUser({
      email: ' Mixed@Example.Test ',
      passwordHash: 'hash',
      displayName: 'Mixed',
      role: UserRole.ADMIN,
    } as Parameters<typeof users.createUser>[0]);
    expect(created).toMatchObject({
      email: 'mixed@example.test',
      role: UserRole.USER,
    });
    expect(created.passwordHash).toBeUndefined();
    expect(
      (await users.findByEmailWithPassword(' MIXED@example.test '))
        ?.passwordHash,
    ).toBe('hash');
    expect((await users.findById(created.id))?.passwordHash).toBeUndefined();
    expect(
      (await users.updateDisplayName(created.id, 'Changed'))?.displayName,
    ).toBe('Changed');
    expect(await users.updateDisplayName(randomUUID(), 'Absent')).toBeNull();
    expect(await users.findById(randomUUID())).toBeNull();
    expect(
      await users.findByEmailWithPassword('absent@example.test'),
    ).toBeNull();
    expect((await users.findPage(page())).meta.total).toBe(1);
  });

  it('enforces email uniqueness under concurrent registration', async () => {
    const results = await Promise.allSettled([
      user('same@example.test'),
      user(' SAME@example.test '),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { driverError: { code: '23505' } },
    });
  });

  it('supports category CRUD, unique slug and idempotent seed preserving edits', async () => {
    await seedCategories(db);
    await seedCategories(db);
    expect(await categories.findAll()).toHaveLength(5);
    const cat = (await categories.findAll())[0]!;
    expect(await categories.findById(cat.id)).toMatchObject({ id: cat.id });
    await expect(
      categories.create({ name: 'Duplicate', slug: cat.slug }),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
    expect(await categories.update(cat.id, { name: 'Edited' })).toMatchObject({
      name: 'Edited',
    });
    await seedCategories(db);
    expect((await categories.findById(cat.id))?.name).toBe('Edited');
    expect(
      await categories.update(randomUUID(), { name: 'Missing' }),
    ).toBeNull();
    expect(await categories.delete(cat.id)).toBe(true);
    expect(await categories.delete(cat.id)).toBe(false);
  });

  it('enforces checks, NOT NULL, enums, foreign keys and RESTRICT', async () => {
    const item = await draft();
    await expect(categories.delete(item.categoryId)).rejects.toMatchObject({
      driverError: { code: '23001' },
    });
    await expect(
      db.getRepository(User).delete(item.sellerId),
    ).rejects.toMatchObject({ driverError: { code: '23001' } });
    for (const patch of [
      { priceMinor: -1 },
      { priceMinor: 100000000001 },
      { title: '  ' },
      { description: 'short' },
      { city: ' ' },
    ]) {
      await expect(
        db.getRepository(Listing).update(item.id, patch),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
    }
    await expect(
      db.query('UPDATE users SET email = $1 WHERE id = $2', [
        'Upper@example.test',
        item.sellerId,
      ]),
    ).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(
      db.query('UPDATE users SET display_name = NULL WHERE id = $1', [
        item.sellerId,
      ]),
    ).rejects.toMatchObject({ driverError: { code: '23502' } });
    await expect(
      db.query('UPDATE listings SET status = $1 WHERE id = $2', [
        'INVALID',
        item.id,
      ]),
    ).rejects.toMatchObject({ driverError: { code: '22P02' } });
    await expect(
      listings.updateContent(item.id, { categoryId: randomUUID() }),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    await expect(
      categories.create({ name: 'Valid', slug: 'INVALID SLUG' }),
    ).rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it('stores exact bigint prices including zero and maximum; whitelists updates', async () => {
    const item = await draft(100000000000);
    expect(item.priceMinor).toBe(100000000000);
    expect(item.status).toBe(Status.DRAFT);
    const updated = await listings.updateContent(item.id, {
      priceMinor: 0,
      title: 'Updated',
      status: Status.PUBLISHED,
      sellerId: randomUUID(),
    } as Parameters<typeof listings.updateContent>[1]);
    expect(updated).toMatchObject({
      priceMinor: 0,
      title: 'Updated',
      status: Status.DRAFT,
      sellerId: item.sellerId,
    });
    expect(updated?.seller.passwordHash).toBeUndefined();
    expect(
      await listings.updateContent(randomUUID(), { title: 'Missing' }),
    ).toBeNull();
    expect(await listings.findByIdWithSeller(randomUUID())).toBeNull();
    expect(await listings.delete(item.id)).toBe(true);
    expect(await listings.delete(item.id)).toBe(false);
  });

  it('filters catalog, escapes search wildcards and prevents SQL injection', async () => {
    const one = await published(0);
    await listings.updateContent(one.id, {
      title: 'Phone 100%_sale',
      city: 'Казань',
    });
    await published(200);
    await draft(50);
    const query = Object.assign(new CatalogQueryDto(), {
      search: '100%_',
      city: 'казань',
      categoryId: one.categoryId,
      minPriceMinor: 0,
      maxPriceMinor: 0,
    });
    expect(
      (await listings.findPublished(query)).items.map((x) => x.id),
    ).toEqual([one.id]);
    expect(
      (
        await listings.findPublished(
          Object.assign(new CatalogQueryDto(), { search: "' OR 1=1 --" }),
        )
      ).meta.total,
    ).toBe(0);
    expect(
      (await listings.findPublished(new CatalogQueryDto())).meta.total,
    ).toBe(2);
    expect(
      (await listings.findBySeller(one.sellerId, page())).items,
    ).toHaveLength(1);
    expect((await listings.findAll(page(), Status.DRAFT)).meta.total).toBe(1);
    expect((await listings.findAll(page())).meta.total).toBe(3);
  });

  it.each([CatalogSort.NEWEST, CatalogSort.PRICE_ASC, CatalogSort.PRICE_DESC])(
    'paginates tied keys stably: %s',
    async (sort) => {
      const items = await Promise.all([
        published(100),
        published(100),
        published(100),
      ]);
      await db.query('UPDATE listings SET created_at = $1', [now]);
      const query = Object.assign(new CatalogQueryDto(), { sort, limit: 1 });
      const ids: string[] = [];
      for (let i = 1; i <= 3; i++) {
        query.page = i;
        const result = await listings.findPublished(query);
        ids.push(result.items[0]!.id);
        expect(result.meta).toMatchObject({ total: 3, totalPages: 3 });
      }
      expect(ids).toEqual(
        items
          .map((x) => x.id)
          .sort()
          .reverse(),
      );
      query.page = Number.MAX_SAFE_INTEGER;
      query.limit = 100;
      expect((await listings.findPublished(query)).items).toEqual([]);
    },
  );

  it('sorts unequal prices in both directions', async () => {
    await published(300);
    await published(100);
    await published(200);
    for (const [sort, expected] of [
      [CatalogSort.PRICE_ASC, [100, 200, 300]],
      [CatalogSort.PRICE_DESC, [300, 200, 100]],
    ] as const) {
      expect(
        (
          await listings.findPublished(
            Object.assign(new CatalogQueryDto(), { sort }),
          )
        ).items.map((x) => x.priceMinor),
      ).toEqual(expected);
    }
  });

  it('atomically transitions statuses and preserves first publication time', async () => {
    const item = await draft();
    expect(
      await listings.transitionStatus(
        item.id,
        Status.DRAFT,
        Status.CLOSED,
        now,
      ),
    ).toBeNull();
    const results = await Promise.all([
      listings.transitionStatus(item.id, Status.DRAFT, Status.PUBLISHED, now),
      listings.transitionStatus(item.id, Status.DRAFT, Status.PUBLISHED, now),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const later = new Date(now.getTime() + 1000);
    await listings.transitionStatus(
      item.id,
      Status.PUBLISHED,
      Status.CLOSED,
      later,
    );
    const reopened = await listings.transitionStatus(
      item.id,
      Status.CLOSED,
      Status.PUBLISHED,
      later,
    );
    expect(reopened?.publishedAt).toEqual(now);
    expect(
      (
        await listings.transitionStatus(
          item.id,
          Status.PUBLISHED,
          Status.PUBLISHED,
          later,
        )
      )?.publishedAt,
    ).toEqual(now);
    expect(
      await listings.transitionStatus(
        randomUUID(),
        Status.DRAFT,
        Status.PUBLISHED,
        now,
      ),
    ).toBeNull();
  });

  it('adds favorites concurrently and idempotently; hides unavailable content', async () => {
    const item = await published();
    const reader = await user();
    expect(await favorites.addIfPublished(item.sellerId, item.id)).toBe(
      'own_listing',
    );
    expect(await favorites.addIfPublished(reader.id, randomUUID())).toBe(
      'unavailable',
    );
    const results = await Promise.all([
      favorites.addIfPublished(reader.id, item.id),
      favorites.addIfPublished(reader.id, item.id),
    ]);
    expect(results.sort()).toEqual(['added', 'exists']);
    const found = await favorites.findByUserWithListing(reader.id, page());
    expect(found.items[0]?.listing.id).toBe(item.id);
    expect(
      (await favorites.findByUserWithListing(item.sellerId, page())).meta.total,
    ).toBe(0);
    await listings.transitionStatus(
      item.id,
      Status.PUBLISHED,
      Status.CLOSED,
      now,
    );
    const unavailable = (
      await favorites.findByUserWithListing(reader.id, page())
    ).items[0]!;
    expect(unavailable.listingId).toBe(item.id);
    expect(unavailable.listing).toBeNull();
    expect(await favorites.addIfPublished(reader.id, item.id)).toBe(
      'unavailable',
    );
    await favorites.remove(reader.id, item.id);
    await favorites.remove(reader.id, item.id);
    expect(
      (await favorites.findByUserWithListing(reader.id, page())).meta.total,
    ).toBe(0);
  });

  it('cascades favorites when a listing is deleted', async () => {
    const item = await published();
    const reader = await user();
    await favorites.addIfPublished(reader.id, item.id);
    await listings.delete(item.id);
    expect(await db.getRepository(Favorite).count()).toBe(0);
  });

  it('rotates refresh atomically without extending expiry; checks owner, expiry and revocation', async () => {
    const owner = await user();
    const expiresAt = new Date(now.getTime() + 10000);
    const session = await sessions.create({
      userId: owner.id,
      refreshTokenHash: 'a'.repeat(64),
      expiresAt,
    });
    expect(session.refreshTokenHash).toBeUndefined();
    expect(
      await sessions.findActiveById(session.id, randomUUID(), now),
    ).toBeNull();
    expect(
      await sessions.findActiveById(session.id, owner.id, expiresAt),
    ).toBeNull();
    const results = await Promise.all([
      sessions.rotateToken('a'.repeat(64), 'b'.repeat(64), now),
      sessions.rotateToken('a'.repeat(64), 'c'.repeat(64), now),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)?.expiresAt).toEqual(expiresAt);
    expect(results.find(Boolean)?.lastUsedAt).toEqual(now);
    expect(results.find(Boolean)?.refreshTokenHash).toBeUndefined();
    expect(
      await sessions.rotateToken('a'.repeat(64), 'd'.repeat(64), now),
    ).toBeNull();
    expect(await sessions.findActiveByUser(owner.id, now)).toHaveLength(1);
    expect(await sessions.revoke(session.id, randomUUID(), now)).toBe(false);
    expect(await sessions.revoke(session.id, owner.id, now)).toBe(true);
    expect(await sessions.revoke(session.id, owner.id, now)).toBe(false);
    expect(await sessions.findActiveById(session.id, owner.id, now)).toBeNull();
    expect(await sessions.findActiveByUser(owner.id, now)).toHaveLength(0);
    expect(
      await sessions.rotateToken('b'.repeat(64), 'e'.repeat(64), now),
    ).toBeNull();
    expect(
      await sessions.rotateToken('c'.repeat(64), 'e'.repeat(64), now),
    ).toBeNull();
    expect(await sessions.deleteExpired(expiresAt)).toBe(1);
    expect(await sessions.deleteExpired(expiresAt)).toBe(0);
  });

  it('rejects duplicate refresh hashes and expired rotation', async () => {
    const owner = await user();
    const input = {
      userId: owner.id,
      refreshTokenHash: 'f'.repeat(64),
      expiresAt: now,
    };
    await sessions.create(input);
    await expect(sessions.create(input)).rejects.toMatchObject({
      driverError: { code: '23505' },
    });
    expect(
      await sessions.rotateToken(input.refreshTokenHash, 'a'.repeat(64), now),
    ).toBeNull();
  });

  it('deletes account and dependents transactionally', async () => {
    const item = await published();
    const other = await published();
    await favorites.addIfPublished(item.sellerId, other.id);
    await favorites.addIfPublished(other.sellerId, item.id);
    await sessions.create({
      userId: item.sellerId,
      refreshTokenHash: 'a'.repeat(64),
      expiresAt: now,
    });
    expect(await users.deleteAccountAtomically(item.sellerId)).toBe('deleted');
    expect(await users.deleteAccountAtomically(item.sellerId)).toBe(
      'not_found',
    );
    expect(await listings.findByIdWithSeller(item.id)).toBeNull();
    expect(await db.getRepository(Favorite).count()).toBe(0);
    expect(await db.getRepository(AuthSession).count()).toBe(0);
    expect(await users.findById(other.sellerId)).not.toBeNull();
  });

  it('rolls back listing deletion if account deletion fails', async () => {
    const item = await published();
    await db.query(
      `CREATE FUNCTION reject_user_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END $$`,
    );
    await db.query(
      'CREATE TRIGGER reject_user_delete BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION reject_user_delete()',
    );
    try {
      await expect(
        users.deleteAccountAtomically(item.sellerId),
      ).rejects.toThrow('test rollback');
      expect(await users.findById(item.sellerId)).not.toBeNull();
      expect(await listings.findByIdWithSeller(item.id)).not.toBeNull();
    } finally {
      await db.query(
        'DROP TRIGGER reject_user_delete ON users; DROP FUNCTION reject_user_delete()',
      );
    }
  });

  it('protects last administrator under concurrent account deletions', async () => {
    const admins = await Promise.all([user(), user()]);
    for (const admin of admins)
      await db.getRepository(User).update(admin.id, { role: UserRole.ADMIN });
    const results = await Promise.all(
      admins.map((admin) => users.deleteAccountAtomically(admin.id)),
    );
    expect(results.sort()).toEqual(['deleted', 'last_admin']);
    expect(await db.getRepository(User).countBy({ role: UserRole.ADMIN })).toBe(
      1,
    );
  });
});
