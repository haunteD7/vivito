import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('uses salted Argon2id and preserves whitespace in passwords', async () => {
    const password = '  a long enough password  ';
    const first = await service.hash(password);
    const second = await service.hash(password);
    expect(first).toMatch(/^\$argon2id\$v=19\$/);
    expect(first).not.toBe(second);
    await expect(service.verify(first, password)).resolves.toBe(true);
    await expect(service.verify(first, password.trim())).resolves.toBe(false);
    await expect(service.verify(first, 'wrong password')).resolves.toBe(false);
  });

  it('fails closed on a damaged stored hash', async () => {
    await expect(service.verify('invalid-hash', 'password')).resolves.toBe(
      false,
    );
  });

  it('can perform dummy verification for unknown users', async () => {
    await expect(
      service.verifyDummy('a nonexistent password'),
    ).resolves.toBeUndefined();
    await expect(
      service.verifyDummy('a different password'),
    ).resolves.toBeUndefined();
  });
});
