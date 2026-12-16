import { ApiProperty } from '@nestjs/swagger';
export class ErrorDetailDto {
  @ApiProperty({ type: () => String })
  field!: string;
  @ApiProperty({ type: () => String })
  message!: string;
}

export class ErrorResponseDto {
  @ApiProperty({ type: () => Number })
  statusCode!: number;
  @ApiProperty({ type: () => String })
  code!: string;
  @ApiProperty({ type: () => String })
  message!: string;
  @ApiProperty({ type: () => [ErrorDetailDto], required: false })
  details?: ErrorDetailDto[];
}
