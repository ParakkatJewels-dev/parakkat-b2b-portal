import { describe, expect, it } from 'vitest';
import { describeEvent } from '../../../src/modules/users/activity';

describe('describeEvent', () => {
  it('words a known event and files it under its category', () => {
    expect(describeEvent('LOGIN_SUCCESS')).toMatchObject({ label: 'Signed in', category: 'SIGN_IN', tone: 'green' });
    expect(describeEvent('SALES_VERIFIED')).toMatchObject({ category: 'REGISTRATIONS' });
    expect(describeEvent('USER_DISABLED')).toMatchObject({ label: 'Marked a user inactive', category: 'USERS' });
  });

  it('words a registration moving between states', () => {
    expect(describeEvent('LIFECYCLE_VERIFICATION_TO_REVIEW')).toMatchObject({ label: 'Registration moved to review', category: 'REGISTRATIONS' });
  });

  it('falls back to readable words and a category from the prefix', () => {
    expect(describeEvent('BOOKING_RESORT_CANCELLED')).toMatchObject({ label: 'Booking resort cancelled', category: 'BOOKINGS' });
    expect(describeEvent('SOMETHING_NEW')).toMatchObject({ label: 'Something new', category: 'SYSTEM' });
  });
});
