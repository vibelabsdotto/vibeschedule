import 'reflect-metadata';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { ThrottlerBehindProxyGuard } from '@vibeschedule/nestjs-libraries/throttler/throttler.provider';
import {
  THROTTLE,
  throttlerOptions,
} from '@vibeschedule/nestjs-libraries/throttler/throttle.limits';
import { AuthController } from '@vibeschedule/backend/api/routes/auth.controller';
import { ClippingController } from '@vibeschedule/backend/api/routes/clipping.controller';
import { PublicIntegrationsController } from '@vibeschedule/backend/public-api/routes/v1/public.integrations.controller';

// the guard as AppModule sets it up, on the real controllers' metadata
const storage = new ThrottlerStorageService();
after(() => storage.onApplicationShutdown());

const setup = async () => {
  const guard = new ThrottlerBehindProxyGuard(
    throttlerOptions,
    storage,
    new Reflector()
  );
  await guard.onModuleInit();
  return guard;
};

type Route = { prototype: object; name: string };
const call = (classRef: Route, handler: string, req: Record<string, unknown>) =>
  ({
    getClass: () => classRef,
    getHandler: () => (classRef.prototype as Record<string, unknown>)[handler],
    switchToHttp: () => ({
      getRequest: () => ({ method: 'POST', headers: {}, ...req }),
      getResponse: () => ({ header: () => {} }),
    }),
  } as unknown as ExecutionContext);

// requests in a row that get through before the first 429
const allowed = async (
  guard: ThrottlerBehindProxyGuard,
  context: ExecutionContext
) => {
  for (let i = 0; i < 2000; i++) {
    try {
      await guard.canActivate(context);
    } catch (e) {
      if (e instanceof ThrottlerException) return i;
      throw e;
    }
  }
  return Infinity;
};

const createPost = (org: string) =>
  call(PublicIntegrationsController, 'createPost', {
    url: '/public/v1/posts',
    org: { id: org },
  });

test('a workspace creates 1000 posts an hour through the public API, each workspace on its own', async () => {
  const guard = await setup();
  assert.equal(THROTTLE.posts.limit, 1000);
  assert.equal(await allowed(guard, createPost('org-a')), 1000);
  assert.equal(await allowed(guard, createPost('org-b')), 1000);
});

test('login has its own lower limit per IP', async () => {
  const guard = await setup();
  const login = (ip: string) =>
    call(AuthController, 'login', {
      url: '/auth/login',
      headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` },
      ip: '10.0.0.1',
    });
  assert.ok(THROTTLE.login.limit < THROTTLE.posts.limit);
  assert.equal(await allowed(guard, login('1.1.1.1')), THROTTLE.login.limit);
  assert.equal(await allowed(guard, login('2.2.2.2')), THROTTLE.login.limit);
});

test('the clipper application keeps its own limit per IP', async () => {
  const guard = await setup();
  const apply = call(ClippingController, 'apply', {
    url: '/clipping/apply',
    headers: { 'x-forwarded-for': '3.3.3.3' },
  });
  assert.equal(await allowed(guard, apply), THROTTLE.application.limit);
});
