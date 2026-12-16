import { Module } from '@nestjs/common';
import { CategoriesRepository } from './categories.repository';
import { PostgresCategoriesRepository } from './postgres-categories.repository';

import { CategoriesService } from './categories.service';
import { CategoriesController } from './categories.controller';

@Module({
  controllers: [CategoriesController],
  providers: [
    CategoriesService,
    { provide: CategoriesRepository, useClass: PostgresCategoriesRepository },
  ],
  exports: [CategoriesRepository],
})
export class CategoriesModule {}
