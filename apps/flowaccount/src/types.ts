export type CategoryKind = 'income' | 'expense' | 'both';
export type EntryType = 'income' | 'expense';
export type LedgerSource = 'manual' | 'reimbursement' | 'payroll' | 'fleet';
export type LedgerPaidBy = 'A' | 'B' | 'AB';
export type PaymentChannel = 'cash' | 'bank';
export type WalletTransferDirection = 'bank_to_cash' | 'cash_to_bank';
export type PayrollPaymentMethod = 'cash' | 'transfer';
export type EmployeeType = 'monthly' | 'daily' | 'daily_driver';
export type SalaryReviewOutcome = 'approved_raise' | 'no_change' | 'deferred';
export type ReimbursementStatus = 'pending' | 'approved' | 'rejected';
export type LandDealStatus = 'negotiating' | 'deposited' | 'transferred' | 'cancelled';

export interface FaCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  archived: boolean;
  sortOrder: number;
}

export interface FaEmployee {
  id: string;
  name: string;
  type: EmployeeType;
  basePay: number;
  inactive: boolean;
  hireDate?: string | null;
  reviewIntervalMonths?: number | null;
  nextReviewDate?: string | null;
}

export interface FaEmployeeSalaryReview {
  id: string;
  employeeId: string;
  reviewDate: string;
  effectiveDate: string;
  outcome: SalaryReviewOutcome;
  previousPay: number;
  newPay: number;
  deltaAmount: number;
  nextReviewDate?: string | null;
  reason: string;
  reviewedBy?: string | null;
  createdAt?: string;
}

export const SALARY_REVIEW_OUTCOME_LABEL: Record<SalaryReviewOutcome, string> = {
  approved_raise: 'อนุมัติขึ้นเงิน',
  no_change: 'คงอัตราเดิม',
  deferred: 'เลื่อนรอบพิจารณา',
};

export interface FaFleetAsset {
  id: string;
  name: string;
  dailyRate: number;
  inactive: boolean;
}

export interface FaLedgerEntry {
  id: string;
  date: string;
  description: string;
  categoryId: string;
  entryType: EntryType;
  quantity: number;
  amount: number;
  paidBy?: LedgerPaidBy | null;
  paymentChannel?: PaymentChannel | null;
  source: LedgerSource;
  sourceId?: string | null;
  createdBy?: string | null;
  createdAt?: string;
}

export interface FaWalletTransfer {
  id: string;
  transferDate: string;
  direction: WalletTransferDirection;
  amount: number;
  description: string;
  note: string;
  createdBy?: string | null;
  createdAt?: string;
}

export interface FaReimbursement {
  id: string;
  date: string;
  payerName: string;
  payerId?: string | null;
  description: string;
  quantity: number;
  amount: number;
  status: ReimbursementStatus;
  approvedCategoryId?: string | null;
  ledgerEntryId?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  receiptUrl?: string | null;
  repaymentProofUrl?: string | null;
  repaidAt?: string | null;
  createdAt?: string;
}

export interface FaReimbPayer {
  id: string;
  name: string;
  shareToken: string;
  inactive: boolean;
  createdAt?: string;
}

export interface PayerReimbSummary {
  payerId: string | null;
  payerName: string;
  totalPaid: number;
  pendingAmount: number;
  approvedAmount: number;
  repaidAmount: number;
  unpaidApprovedAmount: number;
  claimCount: number;
}

export interface FaPayrollSlip {
  id: string;
  payDate: string;
  employeeId: string;
  employeeName: string;
  employeeType: EmployeeType;
  basePay: number;
  workDays: number;
  otAmount: number;
  specialAmount: number;
  total: number;
  ledgerEntryId?: string | null;
  createdAt?: string;
}

export interface FaWorkLog {
  id: string;
  workDate: string;
  employeeId: string;
  workDays: number;
  /** Daily wage amount for that date (Excel day cell). */
  amount: number;
  otAmount: number;
  notes: string;
  createdAt?: string;
}

export interface FaWorkPeriodSummary {
  id: string;
  periodKey: string;
  employeeId: string;
  paid: boolean;
  specialAmount: number;
  advanceAmount: number;
  notes: string;
  createdAt?: string;
}

export interface FaSalaryAdvance {
  id: string;
  advanceDate: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  notes: string;
  paymentChannel?: PaymentChannel | null;
  createdAt?: string;
}

export interface FaFleetLog {
  id: string;
  workDate: string;
  assetId: string;
  driverName: string;
  workDays: number;
  otAmount: number;
  incomeAmount: number;
  totalCost: number;
  dailyRateSnapshot: number;
  assetNameSnapshot: string;
  ledgerEntryId?: string | null;
  createdAt?: string;
}

export const LAND_PROJECT_ZONES = [
  'แม่เลียบ',
  'วังมน',
  'ค่ายวัง',
  'บ้านฮ่าง',
  'แม่สุข',
] as const;

export type LandAttachmentCategory = 'deed' | 'receipt' | 'contract' | 'photo' | 'other';

export const LAND_ATTACHMENT_CATEGORY_LABEL: Record<LandAttachmentCategory, string> = {
  deed: 'โฉนด / เอกสารสิทธิ์',
  receipt: 'ใบเสร็จ / สลิปโอนเงิน',
  contract: 'สัญญาซื้อขาย',
  photo: 'ภาพถ่ายที่ดิน',
  other: 'หลักฐานอื่นๆ',
};

export const LAND_ATTACHMENT_CATEGORIES: LandAttachmentCategory[] = [
  'deed',
  'receipt',
  'contract',
  'photo',
  'other',
];

export interface FaLandAttachment {
  id: string;
  category: LandAttachmentCategory;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  driveFileId?: string | null;
  driveFolderId?: string | null;
  viewUrl: string;
  previewUrl?: string | null;
  downloadUrl?: string | null;
  thumbUrl?: string | null;
  uploadedAt: string;
  uploadedBy?: string | null;
}

export interface FaLandSaleInfo {
  soldTo: string;
  salePrice: number;
  saleDate?: string | null;
  saleNotes?: string;
}

export interface FaLandParcel {
  titleDeedNo: string;
  areaRai: number;
  areaNgan: number;
  areaSqWah: number;
  previousOwner: string;
  previousOwnerNickname?: string;
  transferFeeTax: number;
  projectZone?: string;
  sale?: FaLandSaleInfo | null;
  attachments?: FaLandAttachment[];
}

export interface FaLandDeal {
  id: string;
  dealDate: string;
  projectZone: string;
  previousOwner: string;
  location: string;
  titleDeedNo: string;
  areaRai: number;
  areaNgan: number;
  areaSqWah: number;
  mapUrl?: string | null;
  purchasePrice: number;
  paymentCash: number;
  paymentTransfer: number;
  depositCash: number;
  depositTransfer: number;
  depositAmount: number;
  paymentDate?: string | null;
  transferFeeTax: number;
  totalExpense: number;
  parcels: FaLandParcel[];
  buyerName: string;
  status: LandDealStatus;
  transferDate?: string | null;
  sale?: FaLandSaleInfo | null;
  attachments: FaLandAttachment[];
  notes: string;
  createdBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export const LAND_DEAL_STATUS_LABEL: Record<LandDealStatus, string> = {
  negotiating: 'เจรจา',
  deposited: 'มัดจำแล้ว',
  transferred: 'โอนเสร็จสิ้น',
  cancelled: 'ยกเลิก',
};

export const LAND_DEAL_STATUS_ORDER: LandDealStatus[] = [
  'negotiating',
  'deposited',
  'transferred',
  'cancelled',
];

export const CATEGORY_KIND_LABEL: Record<CategoryKind, string> = {
  income: 'รายรับ',
  expense: 'รายจ่าย',
  both: 'รับ/จ่าย',
};

export const EMPLOYEE_TYPE_LABEL: Record<EmployeeType, string> = {
  monthly: 'พนักงานรายเดือน',
  daily: 'พนักงานรายวัน (คนงาน)',
  daily_driver: 'พนักงานรายวัน (คนขับรถ)',
};

export const LEDGER_PAID_BY_LABEL: Record<LedgerPaidBy, string> = {
  A: 'A',
  B: 'B',
  AB: 'A และ B',
};

export const PAYROLL_PAYMENT_METHOD_LABEL: Record<PayrollPaymentMethod, string> = {
  cash: 'เงินสด',
  transfer: 'เงินโอน',
};

export const PAYMENT_CHANNEL_LABEL: Record<PaymentChannel, string> = {
  cash: 'เงินสด',
  bank: 'บัญชีธนาคาร',
};

export const WALLET_TRANSFER_DIRECTION_LABEL: Record<WalletTransferDirection, string> = {
  bank_to_cash: 'เบิก/ถอนเป็นเงินสด',
  cash_to_bank: 'ฝากเงินสดเข้าธนาคาร',
};

export type AuditModule =
  | 'payroll'
  | 'ledger'
  | 'wallet'
  | 'projects'
  | 'land'
  | 'fleet'
  | 'fuel'
  | 'reimbursements'
  | 'categories'
  | 'masters';

export type AuditOperation = 'create' | 'update' | 'delete';

export const AUDIT_MODULE_LABEL: Record<AuditModule, string> = {
  payroll: 'เงินเดือน',
  ledger: 'รายรับ-รายจ่าย',
  wallet: 'เป๋าตัง',
  projects: 'โครงการ',
  land: 'ซื้อขายที่ดิน',
  fleet: 'ต้นทุนรถ',
  fuel: 'ซื้อน้ำมัน',
  reimbursements: 'เบิกสำรองจ่าย',
  categories: 'หมวดหมู่',
  masters: 'ข้อมูลหลัก',
};

export const AUDIT_MODULE_ORDER: AuditModule[] = [
  'payroll',
  'ledger',
  'wallet',
  'projects',
  'land',
  'fleet',
  'fuel',
  'reimbursements',
  'categories',
  'masters',
];

export const AUDIT_OPERATION_LABEL: Record<AuditOperation, string> = {
  create: 'เพิ่มข้อมูล',
  update: 'แก้ไขข้อมูล',
  delete: 'ลบข้อมูล',
};

export interface FaAuditDiffItem {
  field: string;
  before: string;
  after: string;
}

export interface FaAuditLog {
  id: string;
  createdAt: string;
  timestampLabel: string;
  adminId: string;
  adminName: string;
  actorUsername?: string;
  actorRole?: string;
  module: AuditModule;
  operation: AuditOperation;
  entityLabel: string;
  entityId?: string;
  summary?: string;
  changes: FaAuditDiffItem[];
}

export function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function formatMoney(n: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
}
