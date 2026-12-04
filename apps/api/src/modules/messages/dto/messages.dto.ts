import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Every key the client can send must be decorated: the global ValidationPipe
 * runs with whitelist + forbidNonWhitelisted and rejects unknown properties.
 */
export class SendMessageDto {
  @ApiProperty({
    description: 'The staff member (user id) the message is sent to',
    example: '2b6a4c8e-1f2d-4a5b-9c3d-8e7f6a5b4c3d',
  })
  @IsString()
  @IsNotEmpty()
  recipientId!: string;

  @ApiProperty({
    description: 'The message text',
    example: 'The 4pm family session has moved to Room 2.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  body!: string;
}
