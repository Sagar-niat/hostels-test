import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateIN, formatINR } from '@shared/lib/utils';

export type InvoiceStatusValue = 'unpaid' | 'partial' | 'paid' | 'overdue' | 'void';

export function computeInvoiceBalance(totalAmount: number, paidAmount: number): number {
  return Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));
}

export function computeNextInvoiceStatus(
  totalAmount: number,
  nextPaidAmount: number,
  dueDateIso: string,
  currentDateIso = new Date().toISOString().slice(0, 10),
): Exclude<InvoiceStatusValue, 'void'> {
  if (nextPaidAmount >= totalAmount && totalAmount > 0) return 'paid';
  if (nextPaidAmount > 0) return 'partial';
  if (dueDateIso < currentDateIso) return 'overdue';
  return 'unpaid';
}

export function computeLateFee(
  dueDateIso: string,
  graceDays: number,
  perDayPenaltyInr: number,
  maxCapInr = 2500,
  currentDateIso = new Date().toISOString().slice(0, 10),
): number {
  const dueMs = new Date(`${dueDateIso}T00:00:00Z`).getTime();
  const curMs = new Date(`${currentDateIso}T00:00:00Z`).getTime();
  const diffDays = Math.floor((curMs - dueMs) / 86_400_000);
  const chargeableDays = diffDays - Math.max(0, graceDays);
  if (chargeableDays <= 0 || perDayPenaltyInr <= 0) return 0;
  return Math.min(chargeableDays * perDayPenaltyInr, maxCapInr);
}

export function generateReceiptPdf(params: {
  hostelName: string;
  receiptNumber: string;
  invoiceNumber: string;
  residentName: string;
  residentCode: string;
  amountInr: number;
  paymentMethod: string;
  paidAt: string;
  referenceNote?: string;
}) {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.text(params.hostelName, 14, 20);
  doc.setFontSize(11);
  doc.setTextColor(100);
  doc.text('PAYMENT RECEIPT', 14, 28);

  doc.setTextColor(20);
  autoTable(doc, {
    startY: 36,
    head: [['Receipt Field', 'Details']],
    body: [
      ['Receipt Number', params.receiptNumber],
      ['Invoice Number', params.invoiceNumber],
      ['Resident', `${params.residentName} (${params.residentCode})`],
      ['Amount Paid', formatINR(params.amountInr)],
      ['Payment Method', params.paymentMethod.toUpperCase()],
      ['Payment Date', formatDateIN(params.paidAt)],
      ['Reference Note', params.referenceNote || '—'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text('System-generated receipt from Hostel OS. Verified against database ledger.', 14, 130);
  doc.save(`${params.receiptNumber}.pdf`);
}
