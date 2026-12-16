import { CategoryResponseDto } from './dto/category-response.dto';
import { ApiErrors } from '../../common/api-documentation';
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
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user-role.enum';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiErrors(400, 401, 403, 404, 409, 429)
@ApiTags('Categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}
  @ApiOkResponse({ type: CategoryResponseDto, isArray: true })
  @Public()
  @Get()
  @ApiOperation({ summary: 'Список категорий', security: [] })
  findAll() {
    return this.service.findAll();
  }
  @ApiOkResponse({ type: CategoryResponseDto })
  @Public()
  @ApiOperation({ summary: 'Категория', security: [] })
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }
  @ApiCreatedResponse({ type: CategoryResponseDto })
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Создание категории — ADMIN' })
  @Post()
  create(@Body() dto: CreateCategoryDto) {
    return this.service.create(dto);
  }
  @ApiOkResponse({ type: CategoryResponseDto })
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Изменение категории — ADMIN' })
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.service.update(id, dto);
  }
  @ApiNoContentResponse()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Удаление неиспользуемой категории — ADMIN' })
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
