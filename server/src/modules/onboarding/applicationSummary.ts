import type { AgencyApplication } from '@prisma/client';
import { renderPdf, drawHeader, drawFooter, dateStr, INK, MUTED, LINE } from '../../lib/pdf/pdf';
import { getCompanyProfile } from '../../config/company';
import { maskPan } from '../../utils/mask';

/** The short number shown to the applicant and quoted on the phone: PKT- and the first 8 characters of the id. */
export const applicationNumber = (id: string): string => `PKT-${id.slice(0, 8).toUpperCase()}`;

const BUSINESS_TYPE: Record<string, string> = {
  PROPRIETOR: 'Proprietor',
  PARTNERSHIP: 'Partnership',
  COMPANY: 'Company',
  FREELANCER: 'Independent agent',
  OTHER: 'Other',
};
const CHANNEL: Record<string, string> = { WHATSAPP: 'WhatsApp', PHONE: 'Phone call', EMAIL: 'Email' };

/** A one-page copy of what the agency submitted, for their own records. */
export function renderApplicationSummary(app: AgencyApplication, documents: { docType: string; fileName: string | null }[]): Promise<Buffer> {
  const number = applicationNumber(app.id);
  const address = [app.addressLine1, app.addressLine2, app.city, app.state, app.postalCode, app.country].filter(Boolean).join(', ');
  const sections: [string, [string, string | null | undefined][]][] = [
    [
      'Application',
      [
        ['Application number', number],
        ['Submitted on', app.submittedAt ? dateStr(app.submittedAt) : null],
        ['Registering as', app.isIndependent ? 'Independent agent' : 'Agency'],
      ],
    ],
    [
      'Agency & contact',
      [
        ['Legal business name', app.legalName],
        ['Trade name', app.tradeName],
        ['Business type', app.businessType ? BUSINESS_TYPE[app.businessType] ?? app.businessType : null],
        ['Owner / contact', [app.repName, app.repDesignation].filter(Boolean).join(', ')],
        ['Mobile', app.repMobile],
        ['WhatsApp', app.whatsappNumber],
        ['Email', app.businessContactEmail ?? app.repEmail],
      ],
    ],
    [
      'Address & profile',
      [
        ['Address', address],
        ['Year established', app.yearEstablished ? String(app.yearEstablished) : null],
        ['Website', app.website],
        ['Social media', app.socialProfile],
        ['Branches', app.branches],
      ],
    ],
    [
      'Proofs & preferences',
      [
        ['GSTIN', app.gstin],
        ['Business PAN', app.pan ? maskPan(app.pan) : null],
        ['Heard about us from', app.referralSource],
        ['Preferred language', app.preferredLanguage],
        ['Best way to reach', app.preferredChannel ? CHANNEL[app.preferredChannel] ?? app.preferredChannel : null],
        ['Documents', documents.map((d) => `${d.fileName ?? 'File'} (${d.docType.replace(/_/g, ' ').toLowerCase()})`).join('\n') || 'None'],
      ],
    ],
  ];

  return renderPdf((doc) => {
    drawHeader(doc, getCompanyProfile(), 'Partner registration', 'A copy of your application');
    for (const [title, rows] of sections) {
      const shown = rows.filter(([, v]) => v && v.trim());
      if (shown.length === 0) continue;
      if (doc.y > 720) doc.addPage();
      doc.fillColor(INK).fontSize(12).font('Helvetica-Bold').text(title, 48, doc.y + 8);
      doc.moveTo(48, doc.y + 4).lineTo(547, doc.y + 4).strokeColor(LINE).lineWidth(1).stroke();
      doc.y += 10;
      for (const [label, value] of shown) {
        const y = doc.y;
        doc.fillColor(MUTED).fontSize(9).font('Helvetica').text(label, 48, y, { width: 150 });
        // The application number stands out: it is what the applicant quotes on the phone.
        const key = label === 'Application number';
        doc.fillColor(INK).fontSize(key ? 13 : 10).font(key ? 'Helvetica-Bold' : 'Helvetica').text(value!, 210, key ? y - 2 : y, { width: 337 });
        doc.y = Math.max(doc.y, y + 14) + 6;
      }
    }
    drawFooter(doc, `Application number ${number}. Keep this copy and quote the number when our team contacts you.`);
  });
}
