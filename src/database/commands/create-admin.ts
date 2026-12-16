import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { databaseOptions } from '../data-source';
import { PasswordService } from '../../common/security/password.service';
import { RegisterDto } from '../../modules/auth/dto/register.dto';
import { User } from '../../modules/users/entities/user.entity';
import { UserRole } from '../../modules/users/entities/user-role.enum';

async function hiddenQuestion(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  const output = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  const reader = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  try {
    return await reader.question('');
  } finally {
    reader.close();
    process.stdout.write('\n');
  }
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Interactive terminal required');
  const reader = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  let email: string;
  let displayName: string;
  try {
    email = await reader.question('Email: ');
    displayName = await reader.question('Display name: ');
  } finally {
    reader.close();
  }
  const password = await hiddenQuestion('Password (hidden): ');
  const confirm = await hiddenQuestion('Confirm password (hidden): ');
  if (password !== confirm)
    throw new Error('Password confirmation does not match');
  const input = plainToInstance(RegisterDto, { email, displayName, password });
  if (
    (
      await validate(input, {
        validationError: { target: false, value: false },
      })
    ).length
  )
    throw new Error(
      'Invalid email, display name or password (12–128 characters)',
    );
  const passwordHash = await new PasswordService().hash(input.password);
  const db = new DataSource(databaseOptions(process.env.DATABASE_URL ?? ''));
  try {
    await db.initialize();
    const repo = db.getRepository(User);
    await repo.save(
      repo.create({
        email: input.email,
        displayName: input.displayName,
        passwordHash,
        role: UserRole.ADMIN,
      }),
    );
    process.stdout.write(
      'Administrator created. Sign in through /api/v1/auth/login.\n',
    );
  } finally {
    if (db.isInitialized) await db.destroy();
  }
}

void main().catch(() => {
  // Database errors may include passwords/connection URLs: never print them.
  process.stderr.write(
    'Administrator was not created. Check terminal, input, uniqueness of email, database configuration and migrations.\n',
  );
  process.exitCode = 1;
});
