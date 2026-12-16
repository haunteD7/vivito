import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1797465600000 implements MigrationInterface {
  name = 'InitialSchema1797465600000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TYPE user_role AS ENUM ('USER', 'ADMIN');
      CREATE TYPE listing_status AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED');
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(254) NOT NULL,
        password_hash varchar(255) NOT NULL,
        display_name varchar(100) NOT NULL,
        role user_role NOT NULL DEFAULT 'USER',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_users_email_normalized" CHECK (email = lower(btrim(email)) AND length(email) > 0),
        CONSTRAINT "CHK_users_display_name" CHECK (length(btrim(display_name)) BETWEEN 2 AND 100)
      );
      CREATE UNIQUE INDEX "UQ_users_email" ON users(email);
      CREATE TABLE categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        slug varchar(100) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_categories_name" CHECK (length(btrim(name)) BETWEEN 2 AND 100),
        CONSTRAINT "CHK_categories_slug" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
      );
      CREATE UNIQUE INDEX "UQ_categories_slug" ON categories(slug);
      CREATE TABLE listings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        category_id uuid NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        title varchar(120) NOT NULL,
        description text NOT NULL,
        price_minor bigint NOT NULL,
        city varchar(100) NOT NULL,
        status listing_status NOT NULL DEFAULT 'DRAFT',
        published_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_listings_price" CHECK (price_minor BETWEEN 0 AND 100000000000),
        CONSTRAINT "CHK_listings_title" CHECK (length(btrim(title)) BETWEEN 3 AND 120),
        CONSTRAINT "CHK_listings_description" CHECK (length(btrim(description)) BETWEEN 10 AND 5000),
        CONSTRAINT "CHK_listings_city" CHECK (length(btrim(city)) BETWEEN 2 AND 100)
      );
      CREATE INDEX "IDX_listings_catalog" ON listings(status, created_at, id);
      CREATE INDEX "IDX_listings_category_catalog" ON listings(category_id, status, created_at, id);
      CREATE INDEX "IDX_listings_seller" ON listings(seller_id, created_at, id);
      CREATE TABLE favorites (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, listing_id)
      );
      CREATE INDEX "IDX_favorites_listing" ON favorites(listing_id);
      CREATE TABLE auth_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        refresh_token_hash varchar(64) NOT NULL,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "UQ_auth_sessions_refresh_hash" ON auth_sessions(refresh_token_hash);
      CREATE INDEX "IDX_auth_sessions_user" ON auth_sessions(user_id);
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP TABLE auth_sessions, favorites, listings, categories, users;
      DROP TYPE listing_status;
      DROP TYPE user_role;
    `);
  }
}
