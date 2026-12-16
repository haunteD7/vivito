import { ConflictException, NotFoundException } from '@nestjs/common';
import { CategoriesService } from './categories.service';
import type { CategoriesRepository } from './categories.repository';
import { Category } from './entities/category.entity';

describe('CategoriesService', () => {
  let repo: jest.Mocked<CategoriesRepository>;
  let service: CategoriesService;
  const category = Object.assign(new Category(), {
    id: 'category',
    name: 'Category',
    slug: 'category',
  });
  beforeEach(() => {
    repo = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    service = new CategoriesService(repo);
  });
  it('reads and maps categories', async () => {
    repo.findAll.mockResolvedValue([category]);
    repo.findById.mockResolvedValue(category);
    expect(await service.findAll()).toMatchObject([{ id: category.id }]);
    expect(await service.findOne(category.id)).toHaveProperty(
      'slug',
      category.slug,
    );
    repo.findById.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('creates and updates categories', async () => {
    repo.create.mockResolvedValue(category);
    repo.update.mockResolvedValue(category);
    expect(
      await service.create({ name: category.name, slug: category.slug }),
    ).toHaveProperty('id', category.id);
    expect(
      await service.update(category.id, { name: category.name }),
    ).toHaveProperty('id', category.id);
    repo.update.mockResolvedValue(null);
    await expect(
      service.update('missing', { name: 'Missing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it.each(['23505', '23503', '23001'])(
    'maps PostgreSQL conflict %s',
    async (code) => {
      const error = { driverError: { code } };
      repo.create.mockRejectedValue(error);
      repo.update.mockRejectedValue(error);
      repo.delete.mockRejectedValue(error);
      await expect(
        service.create({ name: category.name, slug: category.slug }),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.update(category.id, { name: category.name }),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(service.remove(category.id)).rejects.toBeInstanceOf(
        ConflictException,
      );
    },
  );
  it('propagates unexpected errors', async () => {
    const error = new Error('database unavailable');
    repo.create.mockRejectedValue(error);
    await expect(
      service.create({ name: category.name, slug: category.slug }),
    ).rejects.toBe(error);
  });
  it('deletes existing categories only', async () => {
    repo.delete.mockResolvedValue(true);
    await service.remove(category.id);
    repo.delete.mockResolvedValue(false);
    await expect(service.remove(category.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
