import type { UserRole } from '../../modules/users/entities/user-role.enum';

// Populated only by the future JWT guard after checking the session and user in DB.
export interface AuthenticatedUser {
  id: string;
  sessionId: string;
  role: UserRole;
}
