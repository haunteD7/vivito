import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

// No dependencies and no token/body logging: runs both on Node and in Compose.
const base = new URL(process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:3000');
if (
  !['http:', 'https:'].includes(base.protocol) ||
  base.username ||
  base.password
)
  throw new Error(
    'DEMO_BASE_URL must be an HTTP(S) origin without credentials',
  );
const prefix = '/api/v1';
const nonce = randomBytes(10).toString('hex');
const password = randomBytes(24).toString('hex');
const accounts = [];

async function call(method, path, status, token, body) {
  const response = await fetch(new URL(`${prefix}${path}`, base), {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  assert.equal(response.status, status, `${method} ${path}: unexpected status`);
  return status === 204 ? undefined : response.json();
}

async function run() {
  await call('GET', '/health', 200);
  console.log('OK: API and database are ready');
  const categories = await call('GET', '/categories', 200);
  assert.ok(
    Array.isArray(categories) && categories.length,
    'Run category seed first',
  );

  for (const name of ['seller', 'buyer']) {
    const email = `demo-${name}-${nonce}@example.test`;
    const auth = await call('POST', '/auth/register', 201, undefined, {
      email,
      password,
      displayName: `Demo ${name}`,
    });
    accounts.push({
      email,
      token: auth.accessToken,
      refresh: auth.refreshToken,
    });
  }
  const [seller, buyer] = accounts;
  console.log('OK: two independent USER accounts registered');

  const listing = await call('POST', '/listings', 201, seller.token, {
    title: `Demo bicycle ${nonce}`,
    description: 'Temporary listing for the reproducible API demonstration',
    priceMinor: 1500000,
    categoryId: categories[0].id,
    city: 'Москва',
  });
  assert.equal(listing.status, 'DRAFT');
  await call('GET', `/listings/${listing.id}`, 404, buyer.token);
  const published = await call(
    'PATCH',
    `/listings/${listing.id}/status`,
    200,
    seller.token,
    { status: 'PUBLISHED' },
  );
  assert.equal(published.status, 'PUBLISHED');
  const catalog = await call(
    'GET',
    `/listings?search=${nonce}&sort=priceAsc`,
    200,
  );
  assert.ok(
    catalog.items.some((item) => item.id === listing.id),
    'Published listing must appear in search',
  );
  console.log('OK: DRAFT is hidden; publication and catalog search work');

  await call('PUT', `/favorites/${listing.id}`, 204, buyer.token);
  await call('PUT', `/favorites/${listing.id}`, 204, buyer.token);
  const favorites = await call('GET', '/favorites', 200, buyer.token);
  assert.ok(
    favorites.items.some(
      (item) => item.listingId === listing.id && item.available,
    ),
    'Buyer must see the favorite',
  );
  await call('PATCH', `/listings/${listing.id}`, 403, buyer.token, {
    title: 'Forbidden edit',
  });
  const unchanged = await call('GET', `/listings/${listing.id}`, 200);
  assert.equal(unchanged.title, listing.title);
  console.log(
    'OK: favorites are idempotent; editing another user’s listing is forbidden',
  );

  const sessionsBefore = await call('GET', '/auth/sessions', 200, seller.token);
  assert.equal(sessionsBefore.length, 1);
  const sessionId = sessionsBefore[0].id;
  const second = await call('POST', '/auth/login', 200, undefined, {
    email: seller.email,
    password,
  });
  // Keep a second session to revoke the first and to clean up afterward.
  const originalAccess = seller.token;
  seller.token = second.accessToken;
  const oldRefresh = seller.refresh;
  const rotated = await call('POST', '/auth/refresh', 200, undefined, {
    refreshToken: oldRefresh,
  });
  assert.notEqual(rotated.refreshToken, oldRefresh);
  await call('POST', '/auth/refresh', 401, undefined, {
    refreshToken: oldRefresh,
  });
  await call('GET', '/users/me', 200, rotated.accessToken);
  await call('DELETE', `/auth/sessions/${sessionId}`, 204, second.accessToken);
  await call('GET', '/users/me', 401, originalAccess);
  await call('GET', '/users/me', 401, rotated.accessToken);
  await call('POST', '/auth/refresh', 401, undefined, {
    refreshToken: rotated.refreshToken,
  });
  await call('GET', '/users/me', 200, second.accessToken);
  console.log(
    'OK: refresh rotates once; session revocation immediately blocks access and refresh',
  );
}

try {
  await run();
} catch {
  // Never print an HTTP response, assertion operands, password or token.
  console.error(
    'DEMO FAILED: check API readiness, seeded categories and rate limits. No credentials logged.',
  );
  process.exitCode = 1;
} finally {
  for (const account of accounts.reverse()) {
    try {
      await call('DELETE', '/users/me', 204, account.token, { password });
    } catch {
      console.error(
        'DEMO CLEANUP FAILED: a temporary demo account may remain; use a disposable database.',
      );
      process.exitCode = 1;
    }
  }
  if (!process.exitCode)
    console.log(
      'DEMO PASSED: temporary accounts, sessions, listing and favorites removed',
    );
}
