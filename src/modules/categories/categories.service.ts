import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CategoriesRepository } from './categories.repository';
import { CategoryResponseDto } from './dto/category-response.dto';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly categories: CategoriesRepository) {}
  async findAll() {
    return (await this.categories.findAll()).map((category) =>
      CategoryResponseDto.fromEntity(category),
    );
  }
  async findOne(id: string) {
    const category = await this.categories.findById(id);
    if (!category) throw new NotFoundException('Категория не найдена');
    return CategoryResponseDto.fromEntity(category);
  }
  async create(input: CreateCategoryDto) {
    try {
      return CategoryResponseDto.fromEntity(
        await this.categories.create(input),
      );
    } catch (error) {
      this.handleConflict(error);
      throw error;
    }
  }
  async update(id: string, input: UpdateCategoryDto) {
    try {
      const category = await this.categories.update(id, input);
      if (!category) throw new NotFoundException('Категория не найдена');
      return CategoryResponseDto.fromEntity(category);
    } catch (error) {
      this.handleConflict(error);
      throw error;
    }
  }
  async remove(id: string) {
    try {
      if (!(await this.categories.delete(id)))
        throw new NotFoundException('Категория не найдена');
    } catch (error) {
      this.handleConflict(error);
      throw error;
    }
  }
  private handleConflict(error: unknown) {
    const code = (error as { driverError?: { code?: string } })?.driverError
      ?.code;
    if (code === '23505')
      throw new ConflictException('Категория с таким slug уже существует');
    if (code === '23503' || code === '23001')
      throw new ConflictException('Категория используется объявлениями');
  }
}
