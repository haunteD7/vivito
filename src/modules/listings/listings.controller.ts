import { ListingResponseDto } from './dto/listing-response.dto';
import { ApiErrors, ApiPageResponse } from '../../common/api-documentation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiBearerAuth,
  ApiTags,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { OptionalAuth } from '../../common/decorators/optional-auth.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { UserRole } from '../users/entities/user-role.enum';
import { ListingsService } from './listings.service';
import { CatalogQueryDto } from './dto/catalog-query.dto';
import { AdminListingsQueryDto } from './dto/admin-listings-query.dto';
import { CreateListingDto } from './dto/create-listing.dto';
import { UpdateListingDto } from './dto/update-listing.dto';
import { ChangeListingStatusDto } from './dto/change-listing-status.dto';

@ApiErrors(400, 401, 403, 404, 409, 429)
@ApiTags('Listings')
@ApiBearerAuth()
@Controller('listings')
export class ListingsController {
  constructor(private readonly service: ListingsService) {}
  @ApiPageResponse(ListingResponseDto)
  @Public()
  @ApiOperation({ summary: 'Опубликованный каталог', security: [] })
  @Get()
  catalog(@Query() query: CatalogQueryDto) {
    return this.service.catalog(query);
  }
  @ApiPageResponse(ListingResponseDto)
  @Get('mine')
  mine(@CurrentUser() user: AuthenticatedUser, @Query() query: PaginationDto) {
    return this.service.mine(user, query);
  }
  @ApiOkResponse({ type: ListingResponseDto })
  @ApiOperation({
    summary: 'Карточка с учётом видимости',
    security: [{}, { bearer: [] }],
  })
  @OptionalAuth()
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.service.findOne(id, user);
  }
  @ApiCreatedResponse({ type: ListingResponseDto })
  @ApiOperation({ summary: 'Создание собственного черновика' })
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateListingDto,
  ) {
    return this.service.create(user, dto);
  }
  @ApiOkResponse({ type: ListingResponseDto })
  @ApiOperation({ summary: 'Изменение содержимого — владелец или ADMIN' })
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateListingDto,
  ) {
    return this.service.update(id, user, dto);
  }
  @ApiOkResponse({ type: ListingResponseDto })
  @ApiOperation({ summary: 'Переход статуса — владелец или ADMIN' })
  @Patch(':id/status')
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeListingStatusDto,
  ) {
    return this.service.changeStatus(id, user, dto.status);
  }
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Удаление — владелец или ADMIN' })
  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.remove(id, user);
  }
}

@ApiErrors(400, 401, 403, 429)
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/listings')
export class AdminListingsController {
  constructor(private readonly service: ListingsService) {}
  @ApiPageResponse(ListingResponseDto)
  @Get()
  all(@Query() query: AdminListingsQueryDto) {
    return this.service.all(query, query.status);
  }
}
