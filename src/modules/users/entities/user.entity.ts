import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { TimestampedEntity } from '../../../common/entities/timestamped.entity';
import { UserRole } from './user-role.enum';

@Entity('users')
@Check(
  'CHK_users_email_normalized',
  'email = lower(btrim(email)) AND length(email) > 0',
)
@Check(
  'CHK_users_display_name',
  'length(btrim(display_name)) BETWEEN 2 AND 100',
)
export class User extends TimestampedEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index('UQ_users_email', { unique: true })
  @Column({ type: 'varchar', length: 254 })
  email!: string;
  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    select: false,
  })
  passwordHash!: string;
  @Column({ name: 'display_name', type: 'varchar', length: 100 })
  displayName!: string;
  @Column({
    type: 'enum',
    enum: UserRole,
    enumName: 'user_role',
    default: UserRole.USER,
  })
  role!: UserRole;
}
