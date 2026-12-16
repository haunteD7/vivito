import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { TimestampedEntity } from '../../../common/entities/timestamped.entity';

@Entity('categories')
@Check('CHK_categories_name', 'length(btrim(name)) BETWEEN 2 AND 100')
@Check('CHK_categories_slug', "slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'")
export class Category extends TimestampedEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'varchar', length: 100 }) name!: string;
  @Index('UQ_categories_slug', { unique: true })
  @Column({ type: 'varchar', length: 100 })
  slug!: string;
}
