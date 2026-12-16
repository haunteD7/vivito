import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CategoriesRepository } from './categories.repository';
import { Category } from './entities/category.entity';

@Injectable()
export class PostgresCategoriesRepository extends CategoriesRepository {
  constructor(private readonly db: DataSource) {
    super();
  }
  findAll() {
    return this.db
      .getRepository(Category)
      .find({ order: { name: 'ASC', id: 'ASC' } });
  }
  findById(id: string) {
    return this.db.getRepository(Category).findOneBy({ id });
  }
  create(input: Pick<Category, 'name' | 'slug'>) {
    const repo = this.db.getRepository(Category);
    return repo.save(repo.create({ name: input.name, slug: input.slug }));
  }
  async update(id: string, input: Partial<Pick<Category, 'name' | 'slug'>>) {
    const patch: Partial<Category> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.slug !== undefined) patch.slug = input.slug;
    if (Object.keys(patch).length)
      await this.db.getRepository(Category).update({ id }, patch);
    return this.findById(id);
  }
  async delete(id: string) {
    return (
      (await this.db.getRepository(Category).delete({ id })).affected === 1
    );
  }
}
