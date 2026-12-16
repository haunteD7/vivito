import { FavoriteViewDto } from './dto/favorite-view.dto';
import { ApiErrors, ApiPageResponse } from '../../common/api-documentation';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiNoContentResponse } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { FavoritesService } from './favorites.service';

@ApiErrors(400, 401, 404, 409, 429)
@ApiTags('Favorites')
@ApiBearerAuth()
@Controller('favorites')
export class FavoritesController {
  constructor(private readonly service: FavoritesService) {}
  @ApiPageResponse(FavoriteViewDto)
  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationDto,
  ) {
    return this.service.findAll(user.id, query);
  }
  @ApiNoContentResponse()
  @Put(':listingId')
  @HttpCode(204)
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUUIDPipe) id: string,
  ) {
    return this.service.add(user.id, id);
  }
  @ApiNoContentResponse()
  @Delete(':listingId')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(user.id, id);
  }
}
