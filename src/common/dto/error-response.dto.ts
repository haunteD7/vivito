export class ErrorDetailDto {
  field!: string;
  message!: string;
}

export class ErrorResponseDto {
  statusCode!: number;
  code!: string;
  message!: string;
  details?: ErrorDetailDto[];
}
