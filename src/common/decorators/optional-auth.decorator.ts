import { SetMetadata } from '@nestjs/common';

export const IS_OPTIONAL_AUTH_KEY = 'auth:optional';
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
