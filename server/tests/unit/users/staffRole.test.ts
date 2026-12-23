import { describe, expect, it } from 'vitest';
import { staffBlock } from '../../../src/modules/users/staffRole';

describe('staffBlock', () => {
  it('lets sales staff read the admin pages', () => {
    expect(staffBlock('SALES_EXECUTIVE', 'GET', '/api/bookings?page=1')).toBeNull();
    expect(staffBlock('SALES_MANAGER', 'GET', '/api/catalog/rooms')).toBeNull();
  });

  it('lets a Sales Manager edit, but not settings', () => {
    expect(staffBlock('SALES_MANAGER', 'PUT', '/api/catalog/rates')).toBeNull();
    expect(staffBlock('SALES_MANAGER', 'PUT', '/api/settings/gst')).toMatch(/settings/);
  });

  it('keeps users for full admins only', () => {
    expect(staffBlock('SALES_MANAGER', 'GET', '/api/users?page=1')).toMatch(/manage users/);
    expect(staffBlock('SALES_MANAGER', 'POST', '/api/users')).toMatch(/manage users/);
  });

  it('never blocks signing in, the own profile or notifications', () => {
    expect(staffBlock('SALES_EXECUTIVE', 'POST', '/api/auth/logout')).toBeNull();
    expect(staffBlock('SALES_EXECUTIVE', 'POST', '/api/auth/change-password')).toBeNull();
    expect(staffBlock('SALES_EXECUTIVE', 'GET', '/api/users/me')).toBeNull();
    expect(staffBlock('SALES_EXECUTIVE', 'POST', '/api/notifications/read-all')).toBeNull();
  });

  it('gives a Sales Executive everything except users', () => {
    expect(staffBlock('SALES_EXECUTIVE', 'PUT', '/api/catalog/rates')).toBeNull();
    expect(staffBlock('SALES_EXECUTIVE', 'PUT', '/api/settings/gst')).toBeNull();
    expect(staffBlock('SALES_EXECUTIVE', 'GET', '/api/users?page=1')).toMatch(/manage users/);
    expect(staffBlock('SALES_EXECUTIVE', 'DELETE', '/api/users/x')).toMatch(/manage users/);
    expect(staffBlock('SALES_EXECUTIVE', 'GET', '/api/users/me')).toBeNull();
  });
});
