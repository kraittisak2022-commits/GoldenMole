import type { FaLandDeal, FaLandParcel, LandDealStatus } from '../types';
import { calcTotalExpense, inferLandProjectZone } from './landDeals';

export const GOLDENMOLE_LAND_ID_PREFIX = 'gm-land-';

export type GoldenMoleLandStatus = 'Deposit' | 'PaidFull' | 'Transferred';
export type LandDealOrigin = 'flowaccount' | 'goldenmole_live' | 'goldenmole_synced';

export interface GoldenMoleLandProjectRow {
  id: string;
  name: string;
  group_name?: string | null;
  seller_name?: string | null;
  title_deed?: string | null;
  rai?: number | string | null;
  ngan?: number | string | null;
  sq_wah?: number | string | null;
  full_price?: number | string | null;
  deposit?: number | string | null;
  purchase_date?: string | null;
  status?: string | null;
  details?: string | null;
  created_at?: string | null;
}

export interface GoldenMoleLandTxRow {
  id: string;
  date?: string | null;
  category?: string | null;
  sub_category?: string | null;
  description?: string | null;
  amount?: number | string | null;
  project_id?: string | null;
}

export interface GoldenMoleLandExtraTx {
  id: string;
  date: string;
  subCategory: string;
  description: string;
  amount: number;
}

export interface GoldenMoleLandItem {
  projectId: string;
  dealId: string;
  deal: FaLandDeal;
  mainWebStatus: GoldenMoleLandStatus;
  groupName: string;
  projectName: string;
  installmentPaid: number;
  extraTransactions: GoldenMoleLandExtraTx[];
}

export interface MergedLandDealRow {
  deal: FaLandDeal;
  origin: LandDealOrigin;
  gmItem: GoldenMoleLandItem | null;
}

function safeNonNegative(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
}

function normalizeDate(raw?: string | null): string {
  const s = String(raw ?? '').trim();
  if (s.length >= 10) return s.slice(0, 10);
  return s || new Date().toISOString().slice(0, 10);
}

function normalizeMainWebStatus(raw?: string | null): GoldenMoleLandStatus {
  if (raw === 'Transferred') return 'Transferred';
  if (raw === 'PaidFull') return 'PaidFull';
  return 'Deposit';
}

function mapStatus(status: GoldenMoleLandStatus, deposit: number): LandDealStatus {
  if (status === 'Transferred') return 'transferred';
  if (status === 'PaidFull') return 'deposited';
  return deposit > 0 ? 'deposited' : 'negotiating';
}

export function normalizeDeedKey(raw?: string | null): string {
  return String(raw ?? '')
    .replace(/^(?:เลขที่)?โฉนด(?:เลขที่)?/i, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

export function isGoldenMoleLandDealId(id: string): boolean {
  return id.startsWith(GOLDENMOLE_LAND_ID_PREFIX);
}

function formatProjectLocation(name: string, groupName: string): string {
  const cleanName = name.trim();
  const cleanGroup = groupName.trim();
  if (cleanName && cleanGroup) {
    return cleanName.includes(cleanGroup) ? cleanName : `${cleanName} (${cleanGroup})`;
  }
  return cleanName || cleanGroup;
}

export function transformGoldenMoleLandProjects(
  projects: GoldenMoleLandProjectRow[],
  landTxs: GoldenMoleLandTxRow[] = [],
): GoldenMoleLandItem[] {
  const txsByProject = new Map<string, GoldenMoleLandTxRow[]>();
  for (const tx of landTxs) {
    const pid = String(tx.project_id ?? '').trim();
    if (!pid) continue;
    const list = txsByProject.get(pid) || [];
    list.push(tx);
    txsByProject.set(pid, list);
  }

  const items: GoldenMoleLandItem[] = [];

  for (const row of projects) {
    const projectId = String(row.id ?? '').trim();
    if (!projectId) continue;

    const projectName = String(row.name ?? '').trim();
    const groupName = String(row.group_name ?? '').trim();
    const sellerName = String(row.seller_name ?? '').trim();
    const titleDeedNo = String(row.title_deed ?? '').trim();
    const areaRai = safeNonNegative(row.rai);
    const areaNgan = safeNonNegative(row.ngan);
    const areaSqWah = safeNonNegative(row.sq_wah);
    const purchasePrice = safeNonNegative(row.full_price);
    const depositAmount = safeNonNegative(row.deposit);
    const mainWebStatus = normalizeMainWebStatus(row.status);
    const dealDate = normalizeDate(row.purchase_date);
    const dealId = `${GOLDENMOLE_LAND_ID_PREFIX}${projectId}`;

    let installmentPaid = 0;
    let transferFeeTax = 0;
    const extraTransactions: GoldenMoleLandExtraTx[] = [];

    for (const tx of txsByProject.get(projectId) || []) {
      const amount = safeNonNegative(tx.amount);
      if (amount <= 0) continue;
      const subCategory = String(tx.sub_category ?? '').trim();
      if (subCategory === 'Installment') {
        installmentPaid = Math.round((installmentPaid + amount) * 100) / 100;
      } else {
        transferFeeTax = Math.round((transferFeeTax + amount) * 100) / 100;
        extraTransactions.push({
          id: String(tx.id ?? ''),
          date: normalizeDate(tx.date),
          subCategory: subCategory || 'ค่าใช้จ่ายที่ดิน',
          description: String(tx.description ?? '').trim() || subCategory || 'ค่าใช้จ่ายที่ดิน',
          amount,
        });
      }
    }

    const totalExpense = calcTotalExpense(purchasePrice, transferFeeTax);
    const detailsText = String(row.details ?? '').trim();
    const notes =
      mainWebStatus === 'PaidFull' && !detailsText.includes('โอนเงินครบ')
        ? detailsText
          ? `${detailsText} · โอนเงินครบ (จากเว็บหลัก)`
          : 'โอนเงินครบ (จากเว็บหลัก)'
        : detailsText;

    const projectZone =
      inferLandProjectZone([groupName, projectName, detailsText]) || groupName;

    const parcel: FaLandParcel = {
      titleDeedNo,
      areaRai,
      areaNgan,
      areaSqWah,
      previousOwner: sellerName,
      transferFeeTax,
      ...(projectZone ? { projectZone } : {}),
    };

    const deal: FaLandDeal = {
      id: dealId,
      dealDate,
      projectZone,
      previousOwner: sellerName,
      location: formatProjectLocation(projectName, groupName),
      titleDeedNo,
      areaRai,
      areaNgan,
      areaSqWah,
      mapUrl: null,
      purchasePrice,
      paymentCash: 0,
      paymentTransfer: installmentPaid,
      depositCash: 0,
      depositTransfer: 0,
      depositAmount,
      paymentDate: null,
      transferFeeTax,
      totalExpense,
      parcels: [parcel],
      buyerName: '',
      status: mapStatus(mainWebStatus, depositAmount),
      transferDate: null,
      attachments: [],
      notes,
      createdBy: 'goldenmole',
      createdAt: row.created_at ?? undefined,
    };

    items.push({
      projectId,
      dealId,
      deal,
      mainWebStatus,
      groupName,
      projectName,
      installmentPaid,
      extraTransactions,
    });
  }

  return items.sort(
    (a, b) => b.deal.dealDate.localeCompare(a.deal.dealDate) || a.projectId.localeCompare(b.projectId),
  );
}

export function mergeFlowAccountAndGoldenMoleLandDeals(
  savedDeals: FaLandDeal[],
  gmItems: GoldenMoleLandItem[],
): MergedLandDealRow[] {
  const gmByDealId = new Map(gmItems.map((item) => [item.dealId, item]));
  const gmByDeedKey = new Map<string, GoldenMoleLandItem>();
  for (const item of gmItems) {
    const key = normalizeDeedKey(item.deal.titleDeedNo);
    if (key && !gmByDeedKey.has(key)) {
      gmByDeedKey.set(key, item);
    }
  }

  const matchedGmDealIds = new Set<string>();
  const rows: MergedLandDealRow[] = [];

  for (const deal of savedDeals) {
    const directGm = gmByDealId.get(deal.id) ?? null;
    if (directGm) {
      matchedGmDealIds.add(directGm.dealId);
      rows.push({
        deal,
        origin: 'goldenmole_synced',
        gmItem: directGm,
      });
      continue;
    }

    let linkedGm: GoldenMoleLandItem | null = null;
    const deedCandidates = [
      ...deal.parcels.map((p) => p.titleDeedNo),
      deal.titleDeedNo,
    ];
    for (const deed of deedCandidates) {
      const key = normalizeDeedKey(deed);
      if (!key) continue;
      const hit = gmByDeedKey.get(key);
      if (hit) {
        linkedGm = hit;
        matchedGmDealIds.add(hit.dealId);
        break;
      }
    }

    rows.push({
      deal,
      origin: isGoldenMoleLandDealId(deal.id) ? 'goldenmole_synced' : 'flowaccount',
      gmItem: linkedGm,
    });
  }

  for (const gmItem of gmItems) {
    if (matchedGmDealIds.has(gmItem.dealId)) continue;
    rows.push({
      deal: gmItem.deal,
      origin: 'goldenmole_live',
      gmItem,
    });
  }

  return rows.sort(
    (a, b) => b.deal.dealDate.localeCompare(a.deal.dealDate) || b.deal.id.localeCompare(a.deal.id),
  );
}
