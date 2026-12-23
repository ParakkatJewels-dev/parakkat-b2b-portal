import { describe, expect, it } from 'vitest';
import {
  draftInputSchema,
  gstinSchema,
  panSchema,
  ifscSchema,
  mobileSchema,
  panSchema,
  submitApplicationSchema,
} from '../../../src/modules/onboarding/onboarding.schema';

describe('onboarding field validators', () => {
  it('accepts a well-formed GSTIN and rejects malformed ones', () => {
    expect(gstinSchema.safeParse('27AABCU9603R1ZN').success).toBe(true);
    expect(gstinSchema.safeParse('not-a-gstin').success).toBe(false);
    expect(gstinSchema.safeParse('27AAPFU0939F1ZV').success).toBe(true); // a real GSTIN
    expect(gstinSchema.safeParse('27AAPFU0939F1ZW').success).toBe(false); // wrong check character
    expect(gstinSchema.safeParse('99AAPFU0939F1ZV').success).toBe(false); // no such state
    expect(panSchema.safeParse('AAPFU0939F').success).toBe(true);
    expect(panSchema.safeParse('AAPXU0939F').success).toBe(false); // X is not a holder type
    expect(gstinSchema.safeParse('27AABCU9603R1Z').success).toBe(false); // too short
  });

  it('accepts a well-formed PAN and rejects malformed ones', () => {
    expect(panSchema.safeParse('AABCU9603R').success).toBe(true);
    expect(panSchema.safeParse('AABC9603R').success).toBe(false);
  });

  it('accepts a well-formed IFSC and rejects malformed ones', () => {
    expect(ifscSchema.safeParse('HDFC0001234').success).toBe(true);
    expect(ifscSchema.safeParse('HDFC1001234').success).toBe(false); // 5th char must be 0
  });

  it('accepts Indian mobiles as 10 digits and others with their calling code', () => {
    expect(mobileSchema.safeParse('9876543210').success).toBe(true);
    expect(mobileSchema.safeParse('+971501234567').success).toBe(true);
    expect(mobileSchema.safeParse('1234567890').success).toBe(false);
    expect(mobileSchema.safeParse('971501234567').success).toBe(false); // no +
    expect(mobileSchema.safeParse('+919876543210').success).toBe(false); // Indian numbers are stored without the code
  });
});

describe('draftInputSchema (partial)', () => {
  it('accepts an empty object (draft can be blank)', () => {
    expect(draftInputSchema.safeParse({}).success).toBe(true);
  });

  it('accepts a partial draft', () => {
    expect(draftInputSchema.safeParse({ legalName: 'Acme Travels' }).success).toBe(true);
  });

  it('still validates the shape of provided fields', () => {
    expect(draftInputSchema.safeParse({ gstin: 'bad' }).success).toBe(false);
  });

  it('treats null fields from a resumed draft as not filled in', () => {
    const result = draftInputSchema.safeParse({ legalName: 'Meera Menon', addressLine2: null, repName: null, ifsc: null });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).not.toHaveProperty('addressLine2');
  });

  it('trims spaces that autofill or copy-paste leave around values', () => {
    const result = draftInputSchema.safeParse({
      businessContactEmail: 'ops@example.com ',
      postalCode: ' 689695',
      businessContactPhone: '7560844748 ',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.businessContactEmail).toBe('ops@example.com');
      expect(result.data.postalCode).toBe('689695');
    }
  });

  it('treats blank fields as not filled in (independent agents send an empty GSTIN)', () => {
    const result = draftInputSchema.safeParse({
      legalName: 'Jithin P M',
      pan: 'IOBPM5081L',
      gstin: '',
      addressLine1: '   ',
      isIndependent: true,
      repDesignation: 'Independent Agent',
      country: 'India',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty('gstin');
      expect(result.data).not.toHaveProperty('addressLine1');
      expect(result.data.pan).toBe('IOBPM5081L');
    }
  });
});

describe('submitApplicationSchema (full)', () => {
  const complete = {
    legalName: 'Acme Travels Pvt Ltd',
    tradeName: 'Acme Travels',
    whatsappNumber: '9876543210',
    businessType: 'COMPANY',
    privacyAccepted: true,
    gstin: '27AABCU9603R1ZN',
    pan: 'AABCU9603R',
    addressLine1: '1 MG Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'India',
    businessContactEmail: 'ops@acmetravels.example',
    businessContactPhone: '9876543210',
    repName: 'Priya Sharma',
    repDesignation: 'Director',
    repEmail: 'priya@acmetravels.example',
    repMobile: '9876543211',
    repAadhaarRef: 'aadhaar-ref-token-123',
    bankAccount: '000123456789',
    ifsc: 'HDFC0001234',
    accountHolder: 'Acme Travels Pvt Ltd',
  };

  it('accepts a complete application (addressLine2 optional)', () => {
    expect(submitApplicationSchema.safeParse(complete).success).toBe(true);
  });

  it('holds only Indian addresses to a 6-digit PIN code', () => {
    const { postalCode: _omit, ...noPostalCode } = complete;
    void _omit;
    const ok = (fields: object) => submitApplicationSchema.safeParse({ ...noPostalCode, ...fields }).success;
    expect(ok({})).toBe(false);
    expect(ok({ postalCode: 'SW1A 1AA' })).toBe(false);
    expect(ok({ country: 'United Kingdom', postalCode: 'SW1A 1AA' })).toBe(true);
    expect(ok({ country: 'United Arab Emirates' })).toBe(true); // has no postal codes
    expect(draftInputSchema.safeParse({ country: 'India', postalCode: 'SW1A 1AA' }).success).toBe(false);
  });

  it('rejects a submission missing required fields', () => {
    const { businessType: _omit, ...missingType } = complete;
    void _omit;
    expect(submitApplicationSchema.safeParse(missingType).success).toBe(false);
    expect(submitApplicationSchema.safeParse({ ...complete, privacyAccepted: false }).success).toBe(false);
  });

  it('needs the GSTIN and PAN, but no Aadhaar or bank details', () => {
    const quick = {
      legalName: 'Hill Trails',
      tradeName: 'Hill Trails',
      whatsappNumber: '9876543210',
      businessType: 'PROPRIETOR',
      repName: 'Anu Joseph',
      repMobile: '9876543210',
      businessContactEmail: 'anu@example.com',
      addressLine1: 'Main Road',
      city: 'Kochi',
      state: 'Kerala',
      postalCode: '682001',
      country: 'India',
      privacyAccepted: true,
    };
    expect(submitApplicationSchema.safeParse(quick).success).toBe(false);
    expect(submitApplicationSchema.safeParse({ ...quick, gstin: '27AABCU9603R1ZN' }).success).toBe(false);
    expect(submitApplicationSchema.safeParse({ ...quick, gstin: '27AABCU9603R1ZN', pan: 'AABCU9603R' }).success).toBe(true);
  });

  it('takes the booking estimate and rejects unknown segments', () => {
    const potential = { monthlyBookings: 12, segments: ['FAMILY', 'GROUPS'], marketType: 'DOMESTIC' };
    expect(draftInputSchema.safeParse({ potential }).success).toBe(true);
    expect(draftInputSchema.safeParse({ potential: { segments: ['SPACE'] } }).success).toBe(false);
  });
});
