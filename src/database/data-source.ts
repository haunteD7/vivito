import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';
import { User } from '../modules/users/entities/user.entity';
import { Category } from '../modules/categories/entities/category.entity';
import { Listing } from '../modules/listings/entities/listing.entity';
import { Favorite } from '../modules/favorites/entities/favorite.entity';
import { AuthSession } from '../modules/auth/entities/auth-session.entity';
import { InitialSchema1797465600000 } from './migrations/1797465600000-initial-schema';

export function databaseOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [User, Category, Listing, Favorite, AuthSession],
    migrations: [InitialSchema1797465600000],
    synchronize: false,
    migrationsRun: false,
    logging: false,
  };
}

// CLI deliberately uses the environment, not an implicit local .env file.
export default new DataSource(databaseOptions(process.env.DATABASE_URL ?? ''));
