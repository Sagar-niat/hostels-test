import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export type ReportKind =
  | 'residents'
  | 'occupancy'
  | 'fee_collection'
  | 'outstanding'
  | 'attendance'
  | 'leaves'
  | 'food_requirements'
  | 'complaints'
  | 'staff_activity'
  | 'inventory'
  | 'income_expense';

export interface ReportDefinition {
  id: ReportKind;
  title: string;
  description: string;
}

export const REPORT_CATALOG: ReportDefinition[] = [
  { id: 'residents', title: 'Resident Directory Report', description: 'Active, inactive, and checked-out residents with allocations' },
  { id: 'occupancy', title: 'Room Occupancy Report', description: 'Room capacity, occupied beds, and vacancy breakdown' },
  { id: 'fee_collection', title: 'Fee Collection Report', description: 'Verified payments received within selected date range' },
  { id: 'outstanding', title: 'Outstanding Payment Report', description: 'Unpaid, partial, and overdue resident invoice balances' },
  { id: 'attendance', title: 'Daily Attendance Report', description: 'Staff and QR verified check-in/check-out events' },
  { id: 'leaves', title: 'Leave & Outpass Report', description: 'Approved, pending, and rejected leave declarations' },
  { id: 'food_requirements', title: 'Food Requirement & Waste Report', description: 'Confirmed meal intentions vs actual plates consumed' },
  { id: 'complaints', title: 'Complaint Resolution Report', description: 'Ticket categories, priority, status, and timestamps' },
  { id: 'staff_activity', title: 'Staff & Audit Activity Report', description: 'Audited operational actions performed by hostel staff' },
  { id: 'inventory', title: 'Inventory Stock Report', description: 'Current stock levels, units, and low-stock thresholds' },
  { id: 'income_expense', title: 'Income & Expense Report', description: 'Verified fee revenue vs operational hostel expenses' },
];

export interface TabularReport {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

export function exportReportToPdf(report: TabularReport, hostelName: string, dateRangeLabel: string) {
  const doc = new jsPDF({ orientation: report.columns.length > 5 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.text(`${hostelName} — ${report.title}`, 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(`Period: ${dateRangeLabel} | Generated: ${new Date().toLocaleString('en-IN')}`, 14, 25);

  autoTable(doc, {
    startY: 32,
    head: [report.columns],
    body: report.rows.map((r) => r.map((cell) => String(cell))),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8 },
  });

  const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`${slug}.pdf`);
}

export function exportReportToExcel(report: TabularReport) {
  const sheetRows = report.rows.map((row) => {
    const obj: Record<string, string | number> = {};
    report.columns.forEach((col, idx) => {
      obj[col] = row[idx] ?? '';
    });
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, report.title.slice(0, 31));
  const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  XLSX.writeFile(wb, `${slug}.xlsx`);
}
