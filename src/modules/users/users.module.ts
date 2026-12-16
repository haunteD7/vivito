import { Module } from '@nestjs/common';
import { SecurityModule } from '../../common/security/security.module';
import { PostgresUsersRepository } from './postgres-users.repository';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  imports: [SecurityModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    { provide: UsersRepository, useClass: PostgresUsersRepository },
  ],
  exports: [UsersService, UsersRepository],
})
export class UsersModule {}
