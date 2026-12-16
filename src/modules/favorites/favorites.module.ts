import { Module } from '@nestjs/common';
import { FavoritesRepository } from './favorites.repository';
import { PostgresFavoritesRepository } from './postgres-favorites.repository';

import { FavoritesService } from './favorites.service';
import { FavoritesController } from './favorites.controller';

@Module({
  controllers: [FavoritesController],
  providers: [
    FavoritesService,
    { provide: FavoritesRepository, useClass: PostgresFavoritesRepository },
  ],
  exports: [FavoritesRepository],
})
export class FavoritesModule {}
