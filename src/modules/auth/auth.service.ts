import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { PasswordService } from '../../common/security/password.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user-role.enum';
import { UsersRepository } from '../users/users.repository';
import type { AuthResponseDto } from './dto/auth-response.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { SessionResponseDto } from './dto/session-response.dto';
import { AuthSession } from './entities/auth-session.entity';
import { SessionsRepository } from './sessions.repository';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly db: DataSource,
  ) {}

  async register(input: RegisterDto): Promise<AuthResponseDto> {
    const passwordHash = await this.passwords.hash(input.password);
    const refreshToken = this.newRefreshToken();
    try {
      // Keep user creation, session creation and signing in one transaction.
      // Explicit allowlists ensure registration can never set role or IDs.
      return await this.db.transaction(async (manager) => {
        const user = await manager.getRepository(User).save(
          manager.getRepository(User).create({
            email: input.email.trim().toLowerCase(),
            displayName: input.displayName,
            passwordHash,
            role: UserRole.USER,
          }),
        );
        const session = await manager.getRepository(AuthSession).save(
          manager.getRepository(AuthSession).create({
            userId: user.id,
            refreshTokenHash: this.hashRefreshToken(refreshToken),
            expiresAt: this.sessionExpiry(),
            revokedAt: null,
          }),
        );
        return this.response(user, session, refreshToken);
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'driverError' in error &&
        typeof error.driverError === 'object' &&
        error.driverError !== null &&
        'code' in error.driverError &&
        error.driverError.code === '23505' &&
        'constraint' in error.driverError &&
        error.driverError.constraint === 'UQ_users_email'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async login(input: LoginDto): Promise<AuthResponseDto> {
    const user = await this.users.findByEmailWithPassword(input.email);
    if (!user) {
      await this.passwords.verifyDummy(input.password);
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const refreshToken = this.newRefreshToken();
    const session = await this.sessions.create({
      userId: user.id,
      refreshTokenHash: this.hashRefreshToken(refreshToken),
      expiresAt: this.sessionExpiry(),
    });
    return this.response(user, session, refreshToken);
  }

  async refresh(token: string): Promise<AuthResponseDto> {
    // Tokens generated here encode exactly 32 random bytes without padding.
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const refreshToken = this.newRefreshToken();
    const session = await this.sessions.rotateToken(
      this.hashRefreshToken(token),
      this.hashRefreshToken(refreshToken),
      new Date(),
    );
    if (!session) throw new UnauthorizedException('Invalid refresh token');
    const user = await this.users.findById(session.userId);
    if (!user) throw new UnauthorizedException('Invalid refresh token');
    return this.response(user, session, refreshToken);
  }

  async logout(user: AuthenticatedUser): Promise<void> {
    await this.sessions.revoke(user.sessionId, user.id, new Date());
  }

  async listSessions(userId: string): Promise<SessionResponseDto[]> {
    return (await this.sessions.findActiveByUser(userId, new Date())).map(
      (session) => SessionResponseDto.fromEntity(session),
    );
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const now = new Date();
    if (
      !(await this.sessions.findActiveById(sessionId, userId, now)) ||
      !(await this.sessions.revoke(sessionId, userId, now))
    ) {
      throw new NotFoundException('Session not found');
    }
  }

  private newRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  private hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private sessionExpiry(): Date {
    return new Date(
      Date.now() +
        this.config.getOrThrow<number>('auth.refreshTtlSeconds') * 1000,
    );
  }

  private async response(
    user: User,
    session: AuthSession,
    refreshToken: string,
  ): Promise<AuthResponseDto> {
    const expiresIn = this.config.getOrThrow<number>('auth.accessTtlSeconds');
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, sid: session.id },
      { algorithm: 'HS256', expiresIn },
    );
    return {
      user: UserResponseDto.fromEntity(user),
      accessToken,
      refreshToken,
      expiresIn,
    };
  }
}
