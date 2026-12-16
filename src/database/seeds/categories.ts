import 'reflect-metadata';
import type { DataSource } from 'typeorm';
import source from '../data-source';
import { Category } from '../../modules/categories/entities/category.entity';

export const initialCategories = [
  { name: 'Электроника', slug: 'electronics' },
  { name: 'Транспорт', slug: 'transport' },
  { name: 'Дом и сад', slug: 'home-and-garden' },
  { name: 'Одежда', slug: 'clothing' },
  { name: 'Хобби и отдых', slug: 'hobbies' },
];

export async function seedCategories(db: DataSource): Promise<void> {
  await db
    .getRepository(Category)
    .createQueryBuilder()
    .insert()
    .values(initialCategories)
    .orIgnore()
    .execute();
}

if (require.main === module) {
  void (async () => {
    try {
      await source.initialize();
      await seedCategories(source);
      console.log('Categories seeded. Existing categories preserved.');
    } catch {
      console.error(
        'Category seed failed. Check database configuration and migrations.',
      );
      process.exitCode = 1;
    } finally {
      if (source.isInitialized) await source.destroy();
    }
  })();
}
