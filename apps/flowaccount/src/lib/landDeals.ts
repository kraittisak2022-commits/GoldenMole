import type { FaLandDeal, FaLandParcel, LandDealStatus } from '../types';
import { formatMoney, LAND_PROJECT_ZONES } from '../types';

export const UNASSIGNED_PROJECT_ZONE_LABEL = 'ยังไม่ระบุโครงการ';
export const UNASSIGNED_PROJECT_FILTER = '__unassigned__';

export interface LandAreaTotals {
  areaRai: number;
  areaNgan: number;
  areaSqWah: number;
}

export interface LandDealsSummary {
  totalCount: number;
  activeCount: number;
  totalParcelCount: number;
  totalArea: LandAreaTotals;
  countByStatus: Record<LandDealStatus, number>;
  totalPurchasePrice: number;
  totalPaymentCash: number;
  totalPaymentTransfer: number;
  totalDepositCash: number;
  totalDepositTransfer: number;
  totalDepositAmount: number;
  totalTransferFeeTax: number;
  totalExpense: number;
  totalRemainingPending: number;
  soldCount: number;
  totalSalePrice: number;
  totalSaleProfit: number;
  totalAttachmentCount: number;
}

export interface LandProjectSummary {
  zone: string;
  label: string;
  isDefaultZone: boolean;
  summary: LandDealsSummary;
}

export interface LandProjectGroup<T extends { deal: FaLandDeal }> {
  zone: string;
  label: string;
  rows: T[];
  summary: LandDealsSummary;
}

function safeNonNegative(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sumParcelAreas(
  parcels: ReadonlyArray<Pick<FaLandParcel, 'areaRai' | 'areaNgan' | 'areaSqWah'>>,
): LandAreaTotals {
  const totalSqWah = round2(
    parcels.reduce(
      (sum, p) =>
        sum +
        safeNonNegative(p.areaRai) * 400 +
        safeNonNegative(p.areaNgan) * 100 +
        safeNonNegative(p.areaSqWah),
      0,
    ),
  );

  const areaRai = Math.floor(totalSqWah / 400);
  const remAfterRai = round2(totalSqWah - areaRai * 400);
  const areaNgan = Math.floor(remAfterRai / 100);
  const areaSqWah = round2(remAfterRai - areaNgan * 100);

  return { areaRai, areaNgan, areaSqWah };
}

export function sumParcelTransferFees(
  parcels: ReadonlyArray<Pick<FaLandParcel, 'transferFeeTax'>>,
): number {
  return round2(parcels.reduce((sum, p) => sum + safeNonNegative(p.transferFeeTax), 0));
}

export function calcTotalExpense(purchasePrice: number, transferFeeTax: number): number {
  return round2(safeNonNegative(purchasePrice) + safeNonNegative(transferFeeTax));
}

export function calcLandSaleProfit(
  deal: Pick<FaLandDeal, 'sale' | 'totalExpense' | 'purchasePrice' | 'transferFeeTax'>,
): number | null {
  if (!deal.sale) return null;
  const costBasis =
    deal.totalExpense > 0
      ? safeNonNegative(deal.totalExpense)
      : calcTotalExpense(deal.purchasePrice, deal.transferFeeTax);
  return round2(safeNonNegative(deal.sale.salePrice) - costBasis);
}

export function validateLandSaleInput(input: {
  soldTo: string;
  salePrice: number;
}): string | null {
  if (!input.soldTo.trim()) return 'กรุณาระบุชื่อผู้ซื้อ (ขายให้ใคร)';
  if (!Number.isFinite(input.salePrice) || input.salePrice <= 0) {
    return 'กรุณาระบุราคาขายที่มากกว่า 0';
  }
  return null;
}

export function calcRemainingBalance(
  purchasePrice: number,
  depositAmount: number,
  paymentPaid = 0,
): number {
  const remaining =
    safeNonNegative(purchasePrice) - safeNonNegative(depositAmount) - safeNonNegative(paymentPaid);
  return Math.max(0, round2(remaining));
}

export function formatLandArea(rai: number, ngan: number, sqWah: number): string {
  const parts: string[] = [];
  if (Number.isFinite(rai) && rai > 0) parts.push(`${formatMoney(rai)} ไร่`);
  if (Number.isFinite(ngan) && ngan > 0) parts.push(`${formatMoney(ngan)} งาน`);
  if (Number.isFinite(sqWah) && sqWah > 0) parts.push(`${formatMoney(sqWah)} ตร.ว.`);
  return parts.length > 0 ? parts.join(' ') : '—';
}

const BARE_MAP_HOST_RE = /^(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.|(www\.)?google\.com\/maps)/i;

export function normalizeMapUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidate = BARE_MAP_HOST_RE.test(trimmed) ? `https://${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function formatOwnerDisplay(name?: string | null, nickname?: string | null): string {
  const cleanName = String(name ?? '').trim();
  const cleanNick = String(nickname ?? '').trim();
  if (cleanName && cleanNick) return `${cleanName} (${cleanNick})`;
  return cleanName || cleanNick || '—';
}

export function getDealDisplayTitle(
  deal: Pick<FaLandDeal, 'location' | 'titleDeedNo' | 'previousOwner'>,
): string {
  if (deal.location.trim()) return deal.location.trim();
  if (deal.titleDeedNo.trim()) return `โฉนด ${deal.titleDeedNo.trim()}`;
  if (deal.previousOwner.trim()) return deal.previousOwner.trim();
  return 'ยังไม่ระบุตำแหน่ง';
}

export function summarizeLandDeals(deals: FaLandDeal[]): LandDealsSummary {
  const countByStatus: Record<LandDealStatus, number> = {
    negotiating: 0,
    deposited: 0,
    transferred: 0,
    cancelled: 0,
  };

  let activeCount = 0;
  let totalParcelCount = 0;
  let totalPurchasePrice = 0;
  let totalPaymentCash = 0;
  let totalPaymentTransfer = 0;
  let totalDepositCash = 0;
  let totalDepositTransfer = 0;
  let totalDepositAmount = 0;
  let totalTransferFeeTax = 0;
  let totalExpense = 0;
  let totalRemainingPending = 0;
  let soldCount = 0;
  let totalSalePrice = 0;
  let totalSaleProfit = 0;
  let totalAttachmentCount = 0;
  const activeParcels: Array<Pick<FaLandParcel, 'areaRai' | 'areaNgan' | 'areaSqWah'>> = [];

  for (const deal of deals) {
    countByStatus[deal.status] = (countByStatus[deal.status] || 0) + 1;
    if (deal.status === 'cancelled') continue;

    activeCount += 1;
    const parcels =
      deal.parcels.length > 0
        ? deal.parcels
        : [
            {
              areaRai: deal.areaRai,
              areaNgan: deal.areaNgan,
              areaSqWah: deal.areaSqWah,
            },
          ];
    totalParcelCount += parcels.length;
    activeParcels.push(...parcels);

    const price = safeNonNegative(deal.purchasePrice);
    const payCash = safeNonNegative(deal.paymentCash);
    const payTransfer = safeNonNegative(deal.paymentTransfer);
    const depCash = safeNonNegative(deal.depositCash);
    const depTransfer = safeNonNegative(deal.depositTransfer);
    const depTotal = safeNonNegative(deal.depositAmount || depCash + depTransfer);
    const tax = safeNonNegative(deal.transferFeeTax);
    const expense =
      deal.totalExpense > 0 ? safeNonNegative(deal.totalExpense) : calcTotalExpense(price, tax);

    totalPurchasePrice += price;
    totalPaymentCash += payCash;
    totalPaymentTransfer += payTransfer;
    totalDepositCash += depCash;
    totalDepositTransfer += depTransfer;
    totalDepositAmount += depTotal;
    totalTransferFeeTax += tax;
    totalExpense += expense;

    if (deal.status === 'negotiating' || deal.status === 'deposited') {
      totalRemainingPending += calcRemainingBalance(price, depTotal, payCash + payTransfer);
    }

    if (deal.sale) {
      soldCount += 1;
      const salePrice = safeNonNegative(deal.sale.salePrice);
      totalSalePrice += salePrice;
      totalSaleProfit += salePrice - expense;
    }

    if (Array.isArray(deal.attachments)) {
      totalAttachmentCount += deal.attachments.length;
    }
  }

  return {
    totalCount: deals.length,
    activeCount,
    totalParcelCount,
    totalArea: sumParcelAreas(activeParcels),
    countByStatus,
    totalPurchasePrice: round2(totalPurchasePrice),
    totalPaymentCash: round2(totalPaymentCash),
    totalPaymentTransfer: round2(totalPaymentTransfer),
    totalDepositCash: round2(totalDepositCash),
    totalDepositTransfer: round2(totalDepositTransfer),
    totalDepositAmount: round2(totalDepositAmount),
    totalTransferFeeTax: round2(totalTransferFeeTax),
    totalExpense: round2(totalExpense),
    totalRemainingPending: round2(totalRemainingPending),
    soldCount,
    totalSalePrice: round2(totalSalePrice),
    totalSaleProfit: round2(totalSaleProfit),
    totalAttachmentCount,
  };
}

export function inferLandProjectZone(parts: Array<string | null | undefined>): string {
  const joined = parts
    .map((p) => String(p ?? '').trim())
    .filter(Boolean)
    .join(' ');
  if (!joined) return '';
  for (const zone of LAND_PROJECT_ZONES) {
    if (joined.includes(zone)) return zone;
  }
  return '';
}

export function resolveLandDealProjectZone(
  deal: Pick<FaLandDeal, 'projectZone' | 'location' | 'notes'>,
): string {
  const explicit = String(deal.projectZone ?? '').trim();
  if (explicit) return explicit;
  return inferLandProjectZone([deal.location, deal.notes]);
}

export function summarizeLandDealsByProject(deals: FaLandDeal[]): LandProjectSummary[] {
  const defaultSet = new Set<string>(LAND_PROJECT_ZONES);
  const buckets = new Map<string, FaLandDeal[]>();

  for (const deal of deals) {
    const zone = resolveLandDealProjectZone(deal);
    const list = buckets.get(zone) || [];
    list.push(deal);
    buckets.set(zone, list);
  }

  const result: LandProjectSummary[] = LAND_PROJECT_ZONES.map((zone) => ({
    zone,
    label: zone,
    isDefaultZone: true,
    summary: summarizeLandDeals(buckets.get(zone) || []),
  }));

  const customZones = [...buckets.keys()]
    .filter((z) => z !== '' && !defaultSet.has(z))
    .sort((a, b) => a.localeCompare(b, 'th'));

  for (const zone of customZones) {
    result.push({
      zone,
      label: zone,
      isDefaultZone: false,
      summary: summarizeLandDeals(buckets.get(zone) || []),
    });
  }

  const unassigned = buckets.get('') || [];
  if (unassigned.length > 0) {
    result.push({
      zone: '',
      label: UNASSIGNED_PROJECT_ZONE_LABEL,
      isDefaultZone: false,
      summary: summarizeLandDeals(unassigned),
    });
  }

  return result;
}

export function groupByLandProjectZone<T extends { deal: FaLandDeal }>(
  rows: T[],
): Array<LandProjectGroup<T>> {
  const defaultSet = new Set<string>(LAND_PROJECT_ZONES);
  const buckets = new Map<string, T[]>();

  for (const row of rows) {
    const zone = resolveLandDealProjectZone(row.deal);
    const list = buckets.get(zone) || [];
    list.push(row);
    buckets.set(zone, list);
  }

  const orderedZones: string[] = [
    ...LAND_PROJECT_ZONES,
    ...[...buckets.keys()]
      .filter((z) => z !== '' && !defaultSet.has(z))
      .sort((a, b) => a.localeCompare(b, 'th')),
    '',
  ];

  const groups: Array<LandProjectGroup<T>> = [];
  for (const zone of orderedZones) {
    const list = buckets.get(zone);
    if (!list || list.length === 0) continue;
    groups.push({
      zone,
      label: zone || UNASSIGNED_PROJECT_ZONE_LABEL,
      rows: list,
      summary: summarizeLandDeals(list.map((item) => item.deal)),
    });
  }

  return groups;
}

export function filterLandDeals(
  deals: FaLandDeal[],
  opts: { status?: LandDealStatus | 'sold' | 'all'; projectZone?: string | 'all'; query?: string },
): FaLandDeal[] {
  const status = opts.status ?? 'all';
  const projectZone = opts.projectZone ?? 'all';
  const query = (opts.query ?? '').trim().toLowerCase();

  return deals.filter((deal) => {
    if (status === 'sold') {
      if (!deal.sale || deal.status === 'cancelled') return false;
    } else if (status !== 'all' && deal.status !== status) {
      return false;
    }
    const resolvedZone = resolveLandDealProjectZone(deal);
    if (projectZone === UNASSIGNED_PROJECT_FILTER) {
      if (resolvedZone !== '') return false;
    } else if (projectZone !== 'all' && resolvedZone !== projectZone) {
      return false;
    }
    if (!query) return true;
    const parcelText = deal.parcels
      .flatMap((p) => [p.titleDeedNo, p.previousOwner, p.previousOwnerNickname ?? ''])
      .join(' ');
    const haystack = [
      resolvedZone,
      deal.previousOwner,
      deal.location,
      deal.buyerName,
      deal.titleDeedNo,
      deal.notes,
      deal.sale?.soldTo ?? '',
      deal.sale?.saleNotes ?? '',
      parcelText,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function validateLandDealInput(input: {
  projectZone?: string;
  location: string;
  parcels: ReadonlyArray<Pick<FaLandParcel, 'previousOwner' | 'titleDeedNo'>>;
  purchasePrice: number;
  depositAmount: number;
  mapUrl?: string | null;
}): string | null {
  if (!input.parcels.length || input.parcels.some((p) => !p.previousOwner.trim())) {
    return 'กรุณาระบุชื่อเจ้าของเดิมให้ครบทุกโฉนด';
  }
  const hasProject = Boolean(input.projectZone?.trim());
  const hasLocation = Boolean(input.location.trim());
  const hasAnyDeed = input.parcels.some((p) => Boolean(p.titleDeedNo.trim()));
  if (!hasProject && !hasLocation && !hasAnyDeed) {
    return 'กรุณาระบุตำแหน่งที่ดิน หรือเลขที่โฉนดอย่างน้อย 1 รายการ';
  }
  if (input.purchasePrice < 0) return 'ราคาซื้อขายต้องไม่ติดลบ';
  if (input.depositAmount < 0) return 'ราคามัดจำต้องไม่ติดลบ';
  if (input.purchasePrice > 0 && input.depositAmount > input.purchasePrice) {
    return 'ราคามัดจำต้องไม่เกินราคาซื้อขาย';
  }
  if (input.mapUrl && input.mapUrl.trim() && !normalizeMapUrl(input.mapUrl)) {
    return 'ลิงก์แผนที่ต้องขึ้นต้นด้วย https:// หรือ http://';
  }
  return null;
}
