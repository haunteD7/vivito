import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from '../decorators/roles.decorator';
import type { AuthenticatedUser } from '../types/authenticated-user';
import { UserRole } from '../../modules/users/entities/user-role.enum';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  function context(handler: () => void, role?: UserRole, target = class {}) {
    const request: { user?: AuthenticatedUser } = role
      ? { user: { id: 'user', sessionId: 'session', role } }
      : {};
    return {
      getHandler: () => handler,
      getClass: () => target,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  it('allows routes with no role restriction', () => {
    expect(guard.canActivate(context(() => undefined))).toBe(true);
  });

  it('rejects missing identities and non-admin users on admin routes', () => {
    const handler = () => undefined;
    Roles(UserRole.ADMIN)(handler);
    expect(() => guard.canActivate(context(handler))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(context(handler, UserRole.USER))).toThrow(
      ForbiddenException,
    );
    expect(guard.canActivate(context(handler, UserRole.ADMIN))).toBe(true);
  });

  it('uses handler-level metadata before controller-level metadata', () => {
    class Target {}
    Roles(UserRole.ADMIN)(Target);
    const handler = () => undefined;
    Roles(UserRole.USER, UserRole.ADMIN)(handler);
    expect(guard.canActivate(context(handler, UserRole.USER, Target))).toBe(
      true,
    );
    expect(() =>
      guard.canActivate(context(() => undefined, UserRole.USER, Target)),
    ).toThrow(ForbiddenException);
  });
});
