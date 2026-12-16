import type { UserRole } from '../../modules/users/entities/user-role.enum';

// Populated only by JwtAuthGuard after checking the session and current user in DB.
export interface AuthenticatedUser {
  id: string;
  sessionId: string;
  role: UserRole;
}
