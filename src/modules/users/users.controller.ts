import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersPageResponseDto } from './dto/users-page-response.dto';
import { UserRole } from './entities/user-role.enum';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'Invalid request data' })
@ApiUnauthorizedResponse({
  description:
    'Valid access token (and current password for deletion) required',
})
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  // Keep static /me routes before /:id.
  @Get('me')
  @ApiOperation({ summary: 'Get your profile' })
  @ApiOkResponse({ type: UserResponseDto })
  me(@CurrentUser() user: AuthenticatedUser): Promise<UserResponseDto> {
    return this.users.findById(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update your display name' })
  @ApiBody({ type: UpdateProfileDto })
  @ApiOkResponse({ type: UserResponseDto })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return this.users.updateProfile(user.id, input.displayName);
  }

  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete your account and dependent data after password confirmation',
  })
  @ApiBody({ type: DeleteAccountDto })
  @ApiNoContentResponse({ description: 'Account and dependent data deleted' })
  @ApiConflictResponse({
    description: 'The last administrator cannot be deleted',
  })
  deleteMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DeleteAccountDto,
  ): Promise<void> {
    return this.users.deleteAccount(user.id, input.password);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List users (ADMIN only)' })
  @ApiOkResponse({ type: UsersPageResponseDto })
  @ApiForbiddenResponse({ description: 'Administrator role required' })
  list(@Query() query: PaginationDto): Promise<UsersPageResponseDto> {
    return this.users.findPage(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get a user without secrets (ADMIN only)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiForbiddenResponse({ description: 'Administrator role required' })
  @ApiNotFoundResponse({ description: 'User not found' })
  findById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<UserResponseDto> {
    return this.users.findById(id);
  }
}
