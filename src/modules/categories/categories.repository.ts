import type { Category } from './entities/category.entity';

export abstract class CategoriesRepository {
  abstract findAll(): Promise<Category[]>;
  abstract findById(id: string): Promise<Category | null>;
  abstract create(input: Pick<Category, 'name' | 'slug'>): Promise<Category>;
  abstract update(
    id: string,
    input: Partial<Pick<Category, 'name' | 'slug'>>,
  ): Promise<Category | null>;
  abstract delete(id: string): Promise<boolean>;
}
