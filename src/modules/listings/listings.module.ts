import { Module } from '@nestjs/common';
import { ListingsRepository } from './listings.repository';
import { PostgresListingsRepository } from './postgres-listings.repository';

import { CategoriesModule } from '../categories/categories.module';
import { ListingsService } from './listings.service';
import {
  ListingsController,
  AdminListingsController,
} from './listings.controller';

@Module({
  imports: [CategoriesModule],
  controllers: [ListingsController, AdminListingsController],
  providers: [
    ListingsService,
    { provide: ListingsRepository, useClass: PostgresListingsRepository },
  ],
  exports: [ListingsRepository],
})
export class ListingsModule {}
