import { describe, expect, it } from 'vitest';
import type { FaLandDeal } from '../types';
import {
  GOLDENMOLE_LAND_ID_PREFIX,
  mergeFlowAccountAndGoldenMoleLandDeals,
  transformGoldenMoleLandProjects,
  type GoldenMoleLandProjectRow,
  type GoldenMoleLandTxRow,
} from './goldenMoleLand';

const savedDeal = (partial: Partial<FaLandDeal> & Pick<FaLandDeal, 'id'>): FaLandDeal => ({
  dealDate: '2026-11-27',
  projectZone: '',
  previousOwner: 'นายพล มาดี',
  location: '',
  titleDeedNo: '4303',
  areaRai: 1,
  areaNgan: 0,
  areaSqWah: 93,
  mapUrl: null,
  purchasePrice: 345000,
  paymentCash: 0,
  paymentTransfer: 0,
  depositCash: 0,
  depositTransfer: 0,
  depositAmount: 0,
  paymentDate: null,
  transferFeeTax: 2482,
  totalExpense: 347482,
  parcels: [
    {
      titleDeedNo: '4303',
      areaRai: 1,
      areaNgan: 0,
      areaSqWah: 93,
      previousOwner: 'นายพล มาดี',
      transferFeeTax: 2482,
    },
  ],
  buyerName: '',
  status: 'transferred',
  transferDate: null,
  attachments: [],
  notes: '',
  ...partial,
});

describe('transformGoldenMoleLandProjects', () => {
  it('maps land_projects rows and linked Land expense transactions into FaLandDeal items', () => {
    const projects: GoldenMoleLandProjectRow[] = [
      {
        id: 'P1',
        name: 'แปลง A1',
        group_name: 'โครงการหนองจอก',
        seller_name: 'คุณสมศักดิ์',
        title_deed: '12345',
        rai: 5,
        ngan: 2,
        sq_wah: 50,
        full_price: 2000000,
        deposit: 50000,
        purchase_date: '2026-10-15',
        status: 'Deposit',
        details: 'ติดถนนใหญ่',
      },
      {
        id: 'P2',
        name: 'แปลง B2',
        group_name: 'โครงการลาดกระบัง',
        seller_name: 'นางสมศรี',
        title_deed: '99881',
        rai: 2,
        ngan: 0,
        sq_wah: 0,
        full_price: 900000,
        deposit: 0,
        purchase_date: '2026-11-01',
        status: 'Transferred',
        details: '',
      },
    ];

    const txs: GoldenMoleLandTxRow[] = [
      {
        id: 'tx-1',
        date: '2026-10-20',
        category: 'Land',
        sub_category: 'ค่าโอนที่ดิน',
        description: 'ค่าโอนที่ดิน (แปลง A1)',
        amount: 15000,
        project_id: 'P1',
      },
      {
        id: 'tx-2',
        date: '2026-10-21',
        category: 'Land',
        sub_category: 'ภาษีที่ดิน',
        description: 'ภาษีที่ดิน (แปลง A1)',
        amount: 5000,
        project_id: 'P1',
      },
      {
        id: 'tx-3',
        date: '2026-10-25',
        category: 'Land',
        sub_category: 'Installment',
        description: 'ผ่อนชำระงวด 1',
        amount: 100000,
        project_id: 'P1',
      },
    ];

    const items = transformGoldenMoleLandProjects(projects, txs);
    expect(items).toHaveLength(2);

    const p2 = items.find((i) => i.projectId === 'P2')!;
    expect(p2.dealId).toBe(`${GOLDENMOLE_LAND_ID_PREFIX}P2`);
    expect(p2.deal.status).toBe('transferred');
    expect(p2.deal.location).toBe('แปลง B2 (โครงการลาดกระบัง)');

    const p1 = items.find((i) => i.projectId === 'P1')!;
    expect(p1.deal).toMatchObject({
      id: `${GOLDENMOLE_LAND_ID_PREFIX}P1`,
      dealDate: '2026-10-15',
      location: 'แปลง A1 (โครงการหนองจอก)',
      previousOwner: 'คุณสมศักดิ์',
      titleDeedNo: '12345',
      areaRai: 5,
      areaNgan: 2,
      areaSqWah: 50,
      purchasePrice: 2000000,
      depositAmount: 50000,
      transferFeeTax: 20000,
      totalExpense: 2020000,
      status: 'deposited',
      notes: 'ติดถนนใหญ่',
    });
    expect(p1.installmentPaid).toBe(100000);
    expect(p1.extraTransactions).toHaveLength(2);
  });

  it('maps Deposit with zero deposit to negotiating and PaidFull with note', () => {
    const items = transformGoldenMoleLandProjects(
      [
        {
          id: 'P3',
          name: 'แปลง C',
          full_price: 500000,
          deposit: 0,
          purchase_date: '2026-11-10',
          status: 'Deposit',
        },
        {
          id: 'P4',
          name: 'แปลง D',
          full_price: 800000,
          deposit: 100000,
          purchase_date: '2026-11-12',
          status: 'PaidFull',
        },
      ],
      [],
    );

    expect(items.find((i) => i.projectId === 'P3')!.deal.status).toBe('negotiating');
    const p4 = items.find((i) => i.projectId === 'P4')!;
    expect(p4.deal.status).toBe('deposited');
    expect(p4.deal.notes).toContain('โอนเงินครบ');
  });
});

describe('mergeFlowAccountAndGoldenMoleLandDeals', () => {
  it('merges live GoldenMole items while deduplicating synced IDs and matching deed numbers', () => {
    const gmItems = transformGoldenMoleLandProjects(
      [
        {
          id: 'P-synced',
          name: 'แปลงซิงก์แล้ว',
          seller_name: 'นาย ก',
          title_deed: '7777',
          full_price: 500000,
          deposit: 50000,
          purchase_date: '2026-11-10',
          status: 'Deposit',
        },
        {
          id: 'P-same-deed',
          name: 'แปลงบ้านเอื้อม',
          group_name: 'โซนลำปาง',
          seller_name: 'นายพล มาดี',
          title_deed: '4303',
          rai: 1,
          ngan: 0,
          sq_wah: 93,
          full_price: 345000,
          deposit: 0,
          purchase_date: '2026-11-27',
          status: 'Transferred',
        },
        {
          id: 'P-live',
          name: 'แปลง A1',
          group_name: 'โครงการหนองจอก',
          seller_name: 'คุณสมศักดิ์',
          title_deed: '12345',
          rai: 5,
          ngan: 2,
          sq_wah: 50,
          full_price: 2000000,
          deposit: 50000,
          purchase_date: '2026-11-20',
          status: 'Deposit',
        },
      ],
      [],
    );

    const saved: FaLandDeal[] = [
      savedDeal({ id: 'land-deed-4303', titleDeedNo: '4303', location: '' }),
      savedDeal({
        id: `${GOLDENMOLE_LAND_ID_PREFIX}P-synced`,
        titleDeedNo: '7777',
        location: 'แปลงซิงก์แล้ว (แก้ไขแล้ว)',
        buyerName: 'บริษัท โกลเด้นโมล จำกัด',
      }),
    ];

    const merged = mergeFlowAccountAndGoldenMoleLandDeals(saved, gmItems);

    // 2 saved + 1 live = 3 total (no duplicate for P-synced or deed 4303)
    expect(merged).toHaveLength(3);

    const deed4303 = merged.find((m) => m.deal.id === 'land-deed-4303')!;
    expect(deed4303.origin).toBe('flowaccount');
    // Enriched with main-web project info without overwriting saved deal!
    expect(deed4303.gmItem?.projectId).toBe('P-same-deed');

    const synced = merged.find((m) => m.deal.id === `${GOLDENMOLE_LAND_ID_PREFIX}P-synced`)!;
    expect(synced.origin).toBe('goldenmole_synced');
    expect(synced.deal.buyerName).toBe('บริษัท โกลเด้นโมล จำกัด');

    const live = merged.find((m) => m.deal.id === `${GOLDENMOLE_LAND_ID_PREFIX}P-live`)!;
    expect(live.origin).toBe('goldenmole_live');
    expect(live.deal.location).toBe('แปลง A1 (โครงการหนองจอก)');
  });
});
