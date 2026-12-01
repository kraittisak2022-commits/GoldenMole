import {
  calcTotalExpense,
  inferLandProjectZone,
  normalizeMapUrl,
  sumParcelAreas,
  sumParcelTransferFees,
} from '../lib/landDeals';
import { supabase } from '../lib/supabase';
import type {
  FaLandAttachment,
  FaLandDeal,
  FaLandParcel,
  FaLandSaleInfo,
  LandAttachmentCategory,
  LandDealStatus,
} from '../types';
import { newId } from '../types';

export interface SaveLandDealInput {
  id?: string;
  dealDate: string;
  projectZone?: string;
  location: string;
  mapUrl?: string | null;
  parcels: FaLandParcel[];
  purchasePrice: number;
  paymentCash?: number;
  paymentTransfer?: number;
  depositCash?: number;
  depositTransfer?: number;
  paymentDate?: string | null;
  buyerName?: string;
  status: LandDealStatus;
  transferDate?: string | null;
  sale?: FaLandSaleInfo | null;
  attachments?: FaLandAttachment[];
  notes?: string;
  createdBy?: string | null;
}

function normalizeStatus(value: unknown): LandDealStatus {
  if (
    value === 'negotiating' ||
    value === 'deposited' ||
    value === 'transferred' ||
    value === 'cancelled'
  ) {
    return value;
  }
  return 'negotiating';
}

function toSafeNonNegative(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
}

function toLandDealError(message: string): Error {
  const lower = message.toLowerCase();
  if (
    lower.includes('fa_land_deals') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('could not find'))
  ) {
    return new Error(
      'ยังไม่ได้สร้างหรืออัปเดตตาราง fa_land_deals ใน Supabase — กรุณารันไฟล์ sql/fa-land-deals.sql ใน Supabase SQL Editor',
    );
  }
  if (lower.includes('column') && lower.includes('fa_land_deals')) {
    return new Error(
      'คอลัมน์ในตาราง fa_land_deals ยังไม่ครบ — กรุณารันไฟล์ sql/fa-land-deals.sql ใน Supabase SQL Editor เพื่ออัปเดตตาราง',
    );
  }
  return new Error(message);
}

function cleanSaleInfo(raw: any): FaLandSaleInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const soldTo = String(raw.soldTo ?? raw.sold_to ?? '').trim();
  const salePrice = toSafeNonNegative(raw.salePrice ?? raw.sale_price);
  if (!soldTo && salePrice <= 0) return null;
  const saleDate = String(raw.saleDate ?? raw.sale_date ?? '').trim() || null;
  const saleNotes = String(raw.saleNotes ?? raw.sale_notes ?? '').trim();
  return {
    soldTo,
    salePrice,
    saleDate,
    ...(saleNotes ? { saleNotes } : {}),
  };
}

function normalizeAttachmentCategory(raw: unknown): LandAttachmentCategory {
  if (
    raw === 'deed' ||
    raw === 'receipt' ||
    raw === 'contract' ||
    raw === 'photo' ||
    raw === 'other'
  ) {
    return raw;
  }
  return 'other';
}

function cleanAttachment(raw: any): FaLandAttachment | null {
  if (!raw || typeof raw !== 'object') return null;
  const viewUrl = String(raw.viewUrl ?? raw.view_url ?? '').trim();
  const name = String(raw.name ?? '').trim();
  if (!viewUrl || !name) return null;
  const sizeNum = Number(raw.sizeBytes ?? raw.size_bytes);
  return {
    id: String(raw.id || newId('att')),
    category: normalizeAttachmentCategory(raw.category),
    name,
    mimeType: String(raw.mimeType ?? raw.mime_type ?? 'application/octet-stream').trim(),
    ...(Number.isFinite(sizeNum) && sizeNum > 0 ? { sizeBytes: Math.round(sizeNum) } : {}),
    driveFileId: raw.driveFileId ?? raw.drive_file_id ?? null,
    driveFolderId: raw.driveFolderId ?? raw.drive_folder_id ?? null,
    viewUrl,
    previewUrl: raw.previewUrl ?? raw.preview_url ?? null,
    downloadUrl: raw.downloadUrl ?? raw.download_url ?? null,
    thumbUrl: raw.thumbUrl ?? raw.thumb_url ?? null,
    uploadedAt: String(raw.uploadedAt ?? raw.uploaded_at ?? new Date().toISOString()),
    uploadedBy: raw.uploadedBy ?? raw.uploaded_by ?? null,
  };
}

function cleanAttachmentsList(raw: unknown): FaLandAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(cleanAttachment).filter((item): item is FaLandAttachment => item !== null);
}

function cleanParcel(raw: Partial<FaLandParcel>): FaLandParcel {
  const nickname = String(raw.previousOwnerNickname ?? '').trim();
  const projectZone = String(raw.projectZone ?? '').trim();
  const sale = cleanSaleInfo(raw.sale);
  const attachments = cleanAttachmentsList(raw.attachments);
  return {
    titleDeedNo: String(raw.titleDeedNo ?? '').trim(),
    areaRai: toSafeNonNegative(raw.areaRai),
    areaNgan: toSafeNonNegative(raw.areaNgan),
    areaSqWah: toSafeNonNegative(raw.areaSqWah),
    previousOwner: String(raw.previousOwner ?? '').trim(),
    ...(nickname ? { previousOwnerNickname: nickname } : {}),
    ...(projectZone ? { projectZone } : {}),
    ...(sale ? { sale } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
    transferFeeTax: toSafeNonNegative(raw.transferFeeTax),
  };
}

function parseRowParcels(row: any): FaLandParcel[] {
  if (Array.isArray(row.parcels) && row.parcels.length > 0) {
    return row.parcels.map((item: any) =>
      cleanParcel({
        titleDeedNo: item.titleDeedNo ?? item.title_deed_no,
        areaRai: item.areaRai ?? item.area_rai,
        areaNgan: item.areaNgan ?? item.area_ngan,
        areaSqWah: item.areaSqWah ?? item.area_sq_wah,
        previousOwner: item.previousOwner ?? item.previous_owner,
        previousOwnerNickname: item.previousOwnerNickname ?? item.previous_owner_nickname,
        projectZone: item.projectZone ?? item.project_zone,
        sale: item.sale,
        attachments: item.attachments,
        transferFeeTax: item.transferFeeTax ?? item.transfer_fee_tax,
      }),
    );
  }

  return [
    cleanParcel({
      titleDeedNo: row.title_deed_no,
      areaRai: row.area_rai,
      areaNgan: row.area_ngan,
      areaSqWah: row.area_sq_wah,
      previousOwner: row.previous_owner,
      transferFeeTax: row.transfer_fee_tax,
    }),
  ];
}

const map = (row: any): FaLandDeal => {
  const parcels = parseRowParcels(row);
  const purchasePrice = toSafeNonNegative(row.purchase_price);
  const paymentCash = toSafeNonNegative(row.payment_cash);
  const paymentTransfer = toSafeNonNegative(row.payment_transfer);
  const depositCash = toSafeNonNegative(row.deposit_cash);
  const depositTransfer = toSafeNonNegative(row.deposit_transfer);
  const depositSplitSum = Math.round((depositCash + depositTransfer) * 100) / 100;
  const depositAmount =
    depositSplitSum > 0 ? depositSplitSum : toSafeNonNegative(row.deposit_amount);
  const transferFeeTax =
    row.transfer_fee_tax != null
      ? toSafeNonNegative(row.transfer_fee_tax)
      : sumParcelTransferFees(parcels);
  const totalExpense =
    row.total_expense != null && Number(row.total_expense) > 0
      ? toSafeNonNegative(row.total_expense)
      : calcTotalExpense(purchasePrice, transferFeeTax);

  const area = sumParcelAreas(parcels);
  const ownerSummary =
    (row.previous_owner || '').trim() ||
    parcels
      .map((p) => p.previousOwner)
      .filter(Boolean)
      .join(', ');
  const deedSummary =
    (row.title_deed_no || '').trim() ||
    parcels
      .map((p) => p.titleDeedNo)
      .filter(Boolean)
      .join(', ');

  const explicitZone =
    String(row.project_zone ?? '').trim() ||
    parcels.find((p) => Boolean(p.projectZone))?.projectZone ||
    '';
  const projectZone = explicitZone || inferLandProjectZone([row.location, row.notes]);
  const sale = cleanSaleInfo(row.sale) || parcels.find((p) => Boolean(p.sale))?.sale || null;
  const rowAttachments = cleanAttachmentsList(row.attachments);
  const parcelAttachments = parcels.flatMap((p) => p.attachments ?? []);
  const attachments = rowAttachments.length > 0 ? rowAttachments : parcelAttachments;

  return {
    id: row.id,
    dealDate: row.deal_date,
    projectZone,
    previousOwner: ownerSummary,
    location: row.location || '',
    titleDeedNo: deedSummary,
    areaRai: area.areaRai,
    areaNgan: area.areaNgan,
    areaSqWah: area.areaSqWah,
    mapUrl: row.map_url || null,
    purchasePrice,
    paymentCash,
    paymentTransfer,
    depositCash,
    depositTransfer,
    depositAmount,
    paymentDate: row.payment_date || null,
    transferFeeTax,
    totalExpense,
    parcels,
    buyerName: row.buyer_name || '',
    status: normalizeStatus(row.status),
    transferDate: row.transfer_date || null,
    sale,
    attachments,
    notes: row.notes || '',
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export async function listLandDeals(): Promise<FaLandDeal[]> {
  const { data, error } = await supabase
    .from('fa_land_deals')
    .select('*')
    .order('deal_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw toLandDealError(error.message);
  return (data || []).map(map);
}

export async function saveLandDeal(input: SaveLandDealInput): Promise<FaLandDeal> {
  const id = input.id || newId('land');
  const projectZone = (input.projectZone || '').trim();
  const sale = cleanSaleInfo(input.sale);
  const attachments =
    input.attachments !== undefined
      ? cleanAttachmentsList(input.attachments)
      : cleanAttachmentsList(input.parcels.flatMap((p) => p.attachments ?? []));
  const parcels = input.parcels.map((raw, idx) => {
    const cleaned = cleanParcel({
      ...raw,
      projectZone: undefined,
      sale: undefined,
      attachments: undefined,
    });
    if (idx === 0) {
      return {
        ...cleaned,
        ...(projectZone ? { projectZone } : {}),
        ...(sale ? { sale } : {}),
        ...(attachments.length > 0 ? { attachments } : {}),
      };
    }
    return cleaned;
  });
  const area = sumParcelAreas(parcels);
  const purchasePrice = toSafeNonNegative(input.purchasePrice);
  const paymentCash = toSafeNonNegative(input.paymentCash);
  const paymentTransfer = toSafeNonNegative(input.paymentTransfer);
  const depositCash = toSafeNonNegative(input.depositCash);
  const depositTransfer = toSafeNonNegative(input.depositTransfer);
  const depositAmount = Math.round((depositCash + depositTransfer) * 100) / 100;
  const transferFeeTax = sumParcelTransferFees(parcels);
  const totalExpense = calcTotalExpense(purchasePrice, transferFeeTax);

  const uniqueOwners = Array.from(new Set(parcels.map((p) => p.previousOwner).filter(Boolean)));
  const deedNumbers = parcels.map((p) => p.titleDeedNo).filter(Boolean);

  const row = {
    id,
    deal_date: input.dealDate,
    previous_owner: uniqueOwners.join(', '),
    location: input.location.trim(),
    title_deed_no: deedNumbers.join(', '),
    area_rai: area.areaRai,
    area_ngan: area.areaNgan,
    area_sq_wah: area.areaSqWah,
    map_url: normalizeMapUrl(input.mapUrl),
    purchase_price: purchasePrice,
    payment_cash: paymentCash,
    payment_transfer: paymentTransfer,
    deposit_cash: depositCash,
    deposit_transfer: depositTransfer,
    deposit_amount: depositAmount,
    payment_date: input.paymentDate?.trim() || null,
    transfer_fee_tax: transferFeeTax,
    total_expense: totalExpense,
    parcels,
    buyer_name: (input.buyerName || '').trim(),
    status: normalizeStatus(input.status),
    transfer_date: input.transferDate?.trim() || null,
    notes: (input.notes || '').trim(),
    created_by: input.createdBy ?? null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('fa_land_deals')
    .upsert(row)
    .select('*')
    .single();
  if (error) throw toLandDealError(error.message);
  return map(data);
}

export async function updateLandDealStatus(
  id: string,
  status: LandDealStatus,
): Promise<FaLandDeal> {
  const { data, error } = await supabase
    .from('fa_land_deals')
    .update({
      status: normalizeStatus(status),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw toLandDealError(error.message);
  return map(data);
}

export async function deleteLandDeal(id: string): Promise<void> {
  const { error } = await supabase.from('fa_land_deals').delete().eq('id', id);
  if (error) throw toLandDealError(error.message);
}
