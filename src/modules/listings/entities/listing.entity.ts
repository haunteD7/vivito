import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation, ValueTransformer } from 'typeorm';
import { TimestampedEntity } from '../../../common/entities/timestamped.entity';
import { Category } from '../../categories/entities/category.entity';
import { User } from '../../users/entities/user.entity';
import { ListingStatus } from './listing-status.enum';

// PostgreSQL bigint is returned as a string; the CHECK keeps it safely representable.
export const priceTransformer: ValueTransformer = {
  to: (value: number) => value,
  from: (value: string) => Number(value),
};

@Entity('listings')
@Index('IDX_listings_catalog', ['status', 'createdAt', 'id'])
@Index('IDX_listings_category_catalog', [
  'categoryId',
  'status',
  'createdAt',
  'id',
])
@Index('IDX_listings_seller', ['sellerId', 'createdAt', 'id'])
@Check('CHK_listings_price', 'price_minor BETWEEN 0 AND 100000000000')
@Check('CHK_listings_title', 'length(btrim(title)) BETWEEN 3 AND 120')
@Check(
  'CHK_listings_description',
  'length(btrim(description)) BETWEEN 10 AND 5000',
)
@Check('CHK_listings_city', 'length(btrim(city)) BETWEEN 2 AND 100')
export class Listing extends TimestampedEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'seller_id', type: 'uuid' }) sellerId!: string;
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'seller_id' })
  seller!: Relation<User>;
  @Column({ name: 'category_id', type: 'uuid' }) categoryId!: string;
  @ManyToOne(() => Category, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category!: Relation<Category>;
  @Column({ type: 'varchar', length: 120 }) title!: string;
  @Column({ type: 'text' }) description!: string;
  @Column({
    name: 'price_minor',
    type: 'bigint',
    transformer: priceTransformer,
  })
  priceMinor!: number;
  @Column({ type: 'varchar', length: 100 }) city!: string;
  @Column({
    type: 'enum',
    enum: ListingStatus,
    enumName: 'listing_status',
    default: ListingStatus.DRAFT,
  })
  status!: ListingStatus;
  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;
}
