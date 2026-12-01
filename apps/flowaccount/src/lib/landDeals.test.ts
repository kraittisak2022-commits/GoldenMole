import { describe, expect, it } from 'vitest';
import type { FaLandDeal, FaLandParcel } from '../types';
import {
  calcLandSaleProfit,
  calcRemainingBalance,
  calcTotalExpense,
  filterLandDeals,
  formatLandArea,
  formatOwnerDisplay,
  getDealDisplayTitle,
  groupByLandProjectZone,
  inferLandProjectZone,
  normalizeMapUrl,
  summarizeLandDeals,
  summarizeLandDealsByProject,
  sumParcelAreas,
  sumParcelTransferFees,
  UNASSIGNED_PROJECT_FILTER,
  validateLandDealInput,
  validateLandSaleInput,
} from './landDeals';

const parcel = (partial: Partial<FaLandParcel> = {}): FaLandParcel => ({
  titleDeedNo: '12345',
  areaRai: 1,
  areaNgan: 0,
  areaSqWah: 0,
  previousOwner: 'นายสมชาย เดิม',
  transferFeeTax: 0,
  ...partial,
});

const deal = (partial: Partial<FaLandDeal> & Pick<FaLandDeal, 'id'>): FaLandDeal => {
  const parcels = partial.parcels ?? [
    parcel({
      titleDeedNo: partial.titleDeedNo ?? '12345',
      areaRai: partial.areaRai ?? 2,
      areaNgan: partial.areaNgan ?? 1,
      areaSqWah: partial.areaSqWah ?? 50,
      previousOwner: partial.previousOwner ?? 'นายสมชาย เดิม',
      transferFeeTax: partial.transferFeeTax ?? 0,
    }),
  ];
  const purchasePrice = partial.purchasePrice ?? 1500000;
  const transferFeeTax = partial.transferFeeTax ?? sumParcelTransferFees(parcels);
  const depositCash = partial.depositCash ?? 0;
  const depositTransfer = partial.depositTransfer ?? 0;
  const depositAmount = partial.depositAmount ?? depositCash + depositTransfer;

  return {
    dealDate: '2026-11-27',
    projectZone: partial.projectZone ?? '',
    previousOwner: 'นายสมชาย เดิม',
    location: 'ต.บ้านเอื้อม อ.เมืองลำปาง',
    titleDeedNo: '12345',
    areaRai: 2,
    areaNgan: 1,
    areaSqWah: 50,
    mapUrl: null,
    purchasePrice,
    paymentCash: 0,
    paymentTransfer: 0,
    depositCash,
    depositTransfer,
    depositAmount,
    paymentDate: null,
    transferFeeTax,
    totalExpense: partial.totalExpense ?? calcTotalExpense(purchasePrice, transferFeeTax),
    parcels,
    buyerName: 'บริษัท โกลเด้นโมล จำกัด',
    status: 'deposited',
    transferDate: '2026-12-15',
    attachments: [],
    notes: '',
    ...partial,
  };
};

describe('sumParcelAreas', () => {
  it('sums multiple parcels and carries sq wah into ngan and rai', () => {
    expect(
      sumParcelAreas([
        parcel({ areaRai: 1, areaNgan: 1, areaSqWah: 93 }),
        parcel({ areaRai: 1, areaNgan: 0, areaSqWah: 0 }),
      ]),
    ).toEqual({ areaRai: 2, areaNgan: 1, areaSqWah: 93 });

    expect(
      sumParcelAreas([
        parcel({ areaRai: 0, areaNgan: 3, areaSqWah: 50 }),
        parcel({ areaRai: 0, areaNgan: 2, areaSqWah: 75.5 }),
      ]),
    ).toEqual({ areaRai: 1, areaNgan: 2, areaSqWah: 25.5 });
  });
});

describe('calcRemainingBalance & calcTotalExpense', () => {
  it('subtracts deposit and direct payments from purchase price', () => {
    expect(calcRemainingBalance(1500000, 200000)).toBe(1300000);
    expect(calcRemainingBalance(345000, 100000, 245000)).toBe(0);
    expect(calcRemainingBalance(500000, 600000)).toBe(0);
  });

  it('adds purchase price and transfer fee/tax for total expense', () => {
    expect(calcTotalExpense(345000, 2482)).toBe(347482);
    expect(calcTotalExpense(765000, 5997 + 2160)).toBe(773157);
  });
});

describe('formatLandArea', () => {
  it('formats rai, ngan, and sq wah cleanly and returns em dash for zero', () => {
    expect(formatLandArea(1, 0, 93)).toBe('1 ไร่ 93 ตร.ว.');
    expect(formatLandArea(1, 1, 93)).toBe('1 ไร่ 1 งาน 93 ตร.ว.');
    expect(formatLandArea(0, 0, 0)).toBe('—');
  });
});

describe('normalizeMapUrl', () => {
  it('accepts valid https links, normalizes bare Google Maps domains, and rejects unsafe schemes', () => {
    expect(normalizeMapUrl(' https://maps.app.goo.gl/abc123 ')).toBe('https://maps.app.goo.gl/abc123');
    expect(normalizeMapUrl('maps.app.goo.gl/xyz')).toBe('https://maps.app.goo.gl/xyz');
    expect(normalizeMapUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeMapUrl('   ')).toBeNull();
  });
});

describe('getDealDisplayTitle', () => {
  it('prefers location and falls back to title deed numbers when location is empty', () => {
    expect(getDealDisplayTitle(deal({ id: '1', location: 'ต.พิชัย', titleDeedNo: '4303' }))).toBe('ต.พิชัย');
    expect(getDealDisplayTitle(deal({ id: '2', location: '', titleDeedNo: '4328, 26444' }))).toBe(
      'โฉนด 4328, 26444',
    );
  });
});

describe('summarizeLandDeals', () => {
  it('matches the real 4-deed spreadsheet totals and excludes cancelled deals', () => {
    const summary = summarizeLandDeals([
      deal({
        id: 'land-deed-4303',
        location: '',
        purchasePrice: 345000,
        transferFeeTax: 2482,
        totalExpense: 347482,
        status: 'transferred',
        parcels: [
          parcel({
            titleDeedNo: '4303',
            areaRai: 1,
            areaNgan: 0,
            areaSqWah: 93,
            previousOwner: 'นายพล มาดี',
            transferFeeTax: 2482,
          }),
        ],
      }),
      deal({
        id: 'land-deed-26443',
        location: '',
        purchasePrice: 345000,
        transferFeeTax: 2160,
        totalExpense: 347160,
        status: 'transferred',
        parcels: [
          parcel({
            titleDeedNo: '26443',
            areaRai: 1,
            areaNgan: 0,
            areaSqWah: 0,
            previousOwner: 'นางโสพิศ ใจชื่น',
            transferFeeTax: 2160,
          }),
        ],
      }),
      deal({
        id: 'land-deed-4328-26444',
        location: '',
        purchasePrice: 765000,
        transferFeeTax: 8157,
        totalExpense: 773157,
        status: 'transferred',
        parcels: [
          parcel({
            titleDeedNo: '4328',
            areaRai: 1,
            areaNgan: 1,
            areaSqWah: 93,
            previousOwner: 'นางสาวพิกุล รัตนอำภา',
            transferFeeTax: 5997,
          }),
          parcel({
            titleDeedNo: '26444',
            areaRai: 1,
            areaNgan: 0,
            areaSqWah: 0,
            previousOwner: 'นายแสวง วงศ์เพื่อมใจ',
            transferFeeTax: 2160,
          }),
        ],
      }),
      deal({
        id: 'cancelled-1',
        status: 'cancelled',
        purchasePrice: 999999,
        depositCash: 50000,
        depositAmount: 50000,
        transferFeeTax: 5000,
        totalExpense: 1004999,
        parcels: [parcel({ titleDeedNo: '9999', areaRai: 5, transferFeeTax: 5000 })],
      }),
    ]);

    expect(summary.totalCount).toBe(4);
    expect(summary.activeCount).toBe(3);
    expect(summary.totalParcelCount).toBe(4);
    expect(summary.totalArea).toEqual({ areaRai: 4, areaNgan: 2, areaSqWah: 86 });
    expect(summary.totalPurchasePrice).toBe(1455000);
    expect(summary.totalTransferFeeTax).toBe(12799);
    expect(summary.totalExpense).toBe(1467799);
    expect(summary.totalRemainingPending).toBe(0);
  });

  it('tracks split cash/transfer payments and pending remaining balance for active deals', () => {
    const summary = summarizeLandDeals([
      deal({
        id: 'd-pending',
        status: 'deposited',
        purchasePrice: 1000000,
        paymentCash: 100000,
        paymentTransfer: 200000,
        depositCash: 50000,
        depositTransfer: 150000,
        depositAmount: 200000,
        transferFeeTax: 10000,
        totalExpense: 1010000,
      }),
    ]);

    expect(summary.totalPaymentCash).toBe(100000);
    expect(summary.totalPaymentTransfer).toBe(200000);
    expect(summary.totalDepositCash).toBe(50000);
    expect(summary.totalDepositTransfer).toBe(150000);
    expect(summary.totalDepositAmount).toBe(200000);
    // 1,000,000 - 200,000 deposit - 300,000 direct payment = 500,000
    expect(summary.totalRemainingPending).toBe(500000);
  });
});

describe('filterLandDeals', () => {
  const rows = [
    deal({
      id: 'd1',
      location: '',
      previousOwner: 'นางสาวพิกุล รัตนอำภา, นายแสวง วงศ์เพื่อมใจ',
      titleDeedNo: '4328, 26444',
      status: 'transferred',
      notes: 'ราคาสองเจ้ารวมกัน',
      parcels: [
        parcel({ titleDeedNo: '4328', previousOwner: 'นางสาวพิกุล รัตนอำภา', previousOwnerNickname: 'ป้ากุล' }),
        parcel({ titleDeedNo: '26444', previousOwner: 'นายแสวง วงศ์เพื่อมใจ', previousOwnerNickname: 'ลุงแสวง' }),
      ],
    }),
    deal({
      id: 'd2',
      location: 'ต.พิชัย จ.ลำปาง',
      previousOwner: 'นายพล มาดี',
      titleDeedNo: '4303',
      status: 'negotiating',
    }),
  ];

  it('matches individual parcel deeds, owners, and nicknames inside bundled deals', () => {
    expect(filterLandDeals(rows, { query: '26444' }).map((r) => r.id)).toEqual(['d1']);
    expect(filterLandDeals(rows, { query: 'แสวง' }).map((r) => r.id)).toEqual(['d1']);
    expect(filterLandDeals(rows, { query: 'ป้ากุล' }).map((r) => r.id)).toEqual(['d1']);
    expect(filterLandDeals(rows, { status: 'negotiating' }).map((r) => r.id)).toEqual(['d2']);
    expect(formatOwnerDisplay('นางสาวพิกุล รัตนอำภา', 'ป้ากุล')).toBe('นางสาวพิกุล รัตนอำภา (ป้ากุล)');
    expect(formatOwnerDisplay('นายพล มาดี', '')).toBe('นายพล มาดี');
  });
});

describe('validateLandDealInput', () => {
  it('requires previous owner on every parcel and allows empty location when deed number is set', () => {
    expect(
      validateLandDealInput({
        location: '',
        parcels: [parcel({ titleDeedNo: '4303', previousOwner: 'นายพล มาดี' })],
        purchasePrice: 345000,
        depositAmount: 0,
      }),
    ).toBeNull();

    expect(
      validateLandDealInput({
        location: '',
        parcels: [parcel({ titleDeedNo: '', previousOwner: 'นายพล มาดี' })],
        purchasePrice: 345000,
        depositAmount: 0,
      }),
    ).toBe('กรุณาระบุตำแหน่งที่ดิน หรือเลขที่โฉนดอย่างน้อย 1 รายการ');

    expect(
      validateLandDealInput({
        location: 'ลำปาง',
        parcels: [parcel({ previousOwner: '   ' })],
        purchasePrice: 345000,
        depositAmount: 0,
      }),
    ).toBe('กรุณาระบุชื่อเจ้าของเดิมให้ครบทุกโฉนด');

    expect(
      validateLandDealInput({
        location: 'ลำปาง',
        parcels: [parcel({ previousOwner: 'สมชาย' })],
        purchasePrice: 100000,
        depositAmount: 150000,
      }),
    ).toBe('ราคามัดจำต้องไม่เกินราคาซื้อขาย');
  });
});

describe('project zone inference, per-project summary, and grouping', () => {
  it('infers standard project zones from location or notes', () => {
    expect(inferLandProjectZone(['บ้านแม่เลียบ อ.เมือง'])).toBe('แม่เลียบ');
    expect(inferLandProjectZone(['โซนค่ายวัง'])).toBe('ค่ายวัง');
    expect(inferLandProjectZone(['ต.วังมน'])).toBe('วังมน');
    expect(inferLandProjectZone(['บ้านฮ่าง'])).toBe('บ้านฮ่าง');
    expect(inferLandProjectZone(['แม่สุข 2 ไร่'])).toBe('แม่สุข');
    expect(inferLandProjectZone(['ต.พิชัย'])).toBe('');
  });

  it('summarizes rai and prices for all 5 default zones plus unassigned deals', () => {
    const deals: FaLandDeal[] = [
      deal({
        id: 'd1',
        projectZone: 'แม่เลียบ',
        purchasePrice: 345000,
        transferFeeTax: 2482,
        totalExpense: 347482,
        status: 'transferred',
        parcels: [parcel({ titleDeedNo: '4303', areaRai: 1, areaNgan: 0, areaSqWah: 93, transferFeeTax: 2482 })],
      }),
      deal({
        id: 'd2',
        projectZone: 'แม่เลียบ',
        purchasePrice: 765000,
        transferFeeTax: 8157,
        totalExpense: 773157,
        status: 'transferred',
        parcels: [
          parcel({ titleDeedNo: '4328', areaRai: 1, areaNgan: 1, areaSqWah: 93, transferFeeTax: 5997 }),
          parcel({ titleDeedNo: '26444', areaRai: 1, areaNgan: 0, areaSqWah: 0, transferFeeTax: 2160 }),
        ],
      }),
      deal({
        id: 'd3',
        projectZone: 'วังมน',
        purchasePrice: 500000,
        transferFeeTax: 3000,
        totalExpense: 503000,
        status: 'deposited',
        parcels: [parcel({ titleDeedNo: '9001', areaRai: 2, areaNgan: 2, areaSqWah: 0, transferFeeTax: 3000 })],
      }),
      deal({
        id: 'd4',
        projectZone: '',
        location: '',
        purchasePrice: 345000,
        transferFeeTax: 2160,
        totalExpense: 347160,
        status: 'transferred',
        parcels: [parcel({ titleDeedNo: '26443', areaRai: 1, areaNgan: 0, areaSqWah: 0, transferFeeTax: 2160 })],
      }),
    ];

    const summaries = summarizeLandDealsByProject(deals);
    expect(summaries.map((s) => s.label)).toEqual([
      'แม่เลียบ',
      'วังมน',
      'ค่ายวัง',
      'บ้านฮ่าง',
      'แม่สุข',
      'ยังไม่ระบุโครงการ',
    ]);

    const maeLiap = summaries.find((s) => s.zone === 'แม่เลียบ')!;
    expect(maeLiap.summary.activeCount).toBe(2);
    expect(maeLiap.summary.totalParcelCount).toBe(3);
    // 1-0-93 (493) + 1-1-93 (593) + 1-0-0 (400) = 1486 sqWah = 3 rai 2 ngan 86 sqWah
    expect(maeLiap.summary.totalArea).toEqual({ areaRai: 3, areaNgan: 2, areaSqWah: 86 });
    expect(maeLiap.summary.totalPurchasePrice).toBe(1110000);
    expect(maeLiap.summary.totalExpense).toBe(1120639);

    const wangMon = summaries.find((s) => s.zone === 'วังมน')!;
    expect(wangMon.summary.totalArea).toEqual({ areaRai: 2, areaNgan: 2, areaSqWah: 0 });
    expect(wangMon.summary.totalPurchasePrice).toBe(500000);

    const khaiWang = summaries.find((s) => s.zone === 'ค่ายวัง')!;
    expect(khaiWang.summary.activeCount).toBe(0);
    expect(khaiWang.summary.totalPurchasePrice).toBe(0);

    expect(filterLandDeals(deals, { projectZone: 'วังมน' }).map((d) => d.id)).toEqual(['d3']);
    expect(filterLandDeals(deals, { projectZone: UNASSIGNED_PROJECT_FILTER }).map((d) => d.id)).toEqual(['d4']);

    const groups = groupByLandProjectZone(deals.map((d) => ({ deal: d })));
    expect(groups.map((g) => g.label)).toEqual(['แม่เลียบ', 'วังมน', 'ยังไม่ระบุโครงการ']);
    expect(groups[0].rows).toHaveLength(2);
  });
});

describe('land sale profit, validation, summary, and filtering', () => {
  it('validates buyer name and positive sale price', () => {
    expect(validateLandSaleInput({ soldTo: '  ', salePrice: 500000 })).toBe(
      'กรุณาระบุชื่อผู้ซื้อ (ขายให้ใคร)',
    );
    expect(validateLandSaleInput({ soldTo: 'นายเก่ง', salePrice: 0 })).toBe(
      'กรุณาระบุราคาขายที่มากกว่า 0',
    );
    expect(validateLandSaleInput({ soldTo: 'นายเก่ง', salePrice: 500000 })).toBeNull();
  });

  it('computes net sale profit against total expense and aggregates sold totals', () => {
    const soldProfit = deal({
      id: 'sold-1',
      status: 'transferred',
      purchasePrice: 345000,
      transferFeeTax: 2482,
      totalExpense: 347482,
      sale: { soldTo: 'นายประเสริฐ', salePrice: 450000, saleDate: '2026-12-01' },
    });
    const unsold = deal({
      id: 'unsold-1',
      status: 'transferred',
      purchasePrice: 345000,
      transferFeeTax: 2160,
      totalExpense: 347160,
      sale: null,
    });

    expect(calcLandSaleProfit(soldProfit)).toBe(102518);
    expect(calcLandSaleProfit(unsold)).toBeNull();

    const summary = summarizeLandDeals([soldProfit, unsold]);
    expect(summary.soldCount).toBe(1);
    expect(summary.totalSalePrice).toBe(450000);
    expect(summary.totalSaleProfit).toBe(102518);

    expect(filterLandDeals([soldProfit, unsold], { status: 'sold' }).map((d) => d.id)).toEqual([
      'sold-1',
    ]);
    expect(filterLandDeals([soldProfit, unsold], { query: 'ประเสริฐ' }).map((d) => d.id)).toEqual([
      'sold-1',
    ]);
  });
});
