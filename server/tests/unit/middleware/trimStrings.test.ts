import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { trimStrings } from '../../../src/middleware/trimStrings';

function run(body: unknown, url = '/api/agencies') {
  const req = { body, originalUrl: url } as Request;
  const next = vi.fn();
  trimStrings(req, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return req.body;
}

describe('trimStrings middleware', () => {
  it('trims spaces around strings, including nested objects and arrays', () => {
    expect(
      run({ email: ' ops@example.com ', contact: { phone: '9847012345 ' }, tags: [' a ', 'b '], count: 3, ok: true }),
    ).toEqual({ email: 'ops@example.com', contact: { phone: '9847012345' }, tags: ['a', 'b'], count: 3, ok: true });
  });

  it('leaves passwords exactly as typed', () => {
    expect(run({ email: 'a@b.com ', password: ' secret ', newPassword: 'x ' })).toEqual({
      email: 'a@b.com',
      password: ' secret ',
      newPassword: 'x ',
    });
  });

  it('leaves webhook bodies untouched', () => {
    expect(run({ id: ' evt_1 ' }, '/api/webhooks/payments')).toEqual({ id: ' evt_1 ' });
  });
});
