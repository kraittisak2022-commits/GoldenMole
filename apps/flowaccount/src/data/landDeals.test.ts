import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteLandDeal,
  listLandDeals,
  saveLandDeal,
  updateLandDealStatus,
} from './landDeals';

const mockFrom = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

describe('data/landDeals', () => {
  beforeEach(() => {
    mockFrom.mockReset();
  });

  it('maps multi-parcel JSONB rows and payment/tax columns accurately', async () => {
    const orderCreated = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'land-deed-4328-26444',
          deal_date: '2026-11-27',
          previous_owner: 'นางสาวพิกุล รัตนอำภา, นายแสวง วงศ์เพื่อมใจ',
          location: '',
          title_deed_no: '4328, 26444',
          area_rai: '2',
          area_ngan: '1',
          area_sq_wah: '93',
          map_url: null,
          purchase_price: '765000',
          payment_cash: '100000',
          payment_transfer: '665000',
          deposit_cash: '20000',
          deposit_transfer: '30000',
          deposit_amount: '50000',
          payment_date: '2026-11-20',
          transfer_fee_tax: '8157',
          total_expense: '773157',
          parcels: [
            {
              titleDeedNo: '4328',
              areaRai: 1,
              areaNgan: 1,
              areaSqWah: 93,
              previousOwner: 'นางสาวพิกุล รัตนอำภา',
              previousOwnerNickname: 'ป้ากุล',
              transferFeeTax: 5997,
            },
            {
              titleDeedNo: '26444',
              areaRai: 1,
              areaNgan: 0,
              areaSqWah: 0,
              previousOwner: 'นายแสวง วงศ์เพื่อมใจ',
              transferFeeTax: 2160,
            },
          ],
          buyer_name: 'บริษัท โกลเด้นโมล จำกัด',
          status: 'transferred',
          transfer_date: '2026-11-20',
          notes: 'ราคาสองเจ้ารวมกัน',
          created_by: 'import',
        },
      ],
      error: null,
    });
    const orderDate = vi.fn().mockReturnValue({ order: orderCreated });
    const select = vi.fn().mockReturnValue({ order: orderDate });
    mockFrom.mockReturnValue({ select });

    const rows = await listLandDeals();

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'land-deed-4328-26444',
      purchasePrice: 765000,
      paymentCash: 100000,
      paymentTransfer: 665000,
      depositCash: 20000,
      depositTransfer: 30000,
      depositAmount: 50000,
      paymentDate: '2026-11-20',
      transferFeeTax: 8157,
      totalExpense: 773157,
      status: 'transferred',
      notes: 'ราคาสองเจ้ารวมกัน',
    });
    expect(rows[0].parcels).toHaveLength(2);
    expect(rows[0].parcels[0].titleDeedNo).toBe('4328');
    expect(rows[0].parcels[0].previousOwnerNickname).toBe('ป้ากุล');
    expect(rows[0].parcels[1].transferFeeTax).toBe(2160);
  });

  it('synthesizes a single parcel fallback for legacy rows without parcels JSONB', async () => {
    const orderCreated = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'land-legacy',
          deal_date: '2026-11-01',
          previous_owner: 'นายพล มาดี',
          location: 'ลำปาง',
          title_deed_no: '4303',
          area_rai: '1',
          area_ngan: '0',
          area_sq_wah: '93',
          map_url: null,
          purchase_price: '345000',
          deposit_amount: '50000',
          buyer_name: 'บริษัท',
          status: 'deposited',
          notes: '',
        },
      ],
      error: null,
    });
    const orderDate = vi.fn().mockReturnValue({ order: orderCreated });
    const select = vi.fn().mockReturnValue({ order: orderDate });
    mockFrom.mockReturnValue({ select });

    const rows = await listLandDeals();
    expect(rows[0].parcels).toEqual([
      {
        titleDeedNo: '4303',
        areaRai: 1,
        areaNgan: 0,
        areaSqWah: 93,
        previousOwner: 'นายพล มาดี',
        transferFeeTax: 0,
      },
    ]);
    expect(rows[0].depositAmount).toBe(50000);
    expect(rows[0].totalExpense).toBe(345000);
  });

  it('throws a helpful migration hint when fa_land_deals table does not exist yet', async () => {
    const orderCreated = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "Could not find the table 'public.fa_land_deals' in the schema cache" },
    });
    const orderDate = vi.fn().mockReturnValue({ order: orderCreated });
    const select = vi.fn().mockReturnValue({ order: orderDate });
    mockFrom.mockReturnValue({ select });

    await expect(listLandDeals()).rejects.toThrow('sql/fa-land-deals.sql');
  });

  it('saves a bundled multi-parcel deal and computes aggregated areas, tax, deposit, and total expense', async () => {
    const single = vi.fn().mockImplementation(async () => ({
      data: {
        id: 'land-bundle',
        deal_date: '2026-11-27',
        previous_owner: 'นางสาวพิกุล รัตนอำภา, นายแสวง วงศ์เพื่อมใจ',
        location: '',
        title_deed_no: '4328, 26444',
        area_rai: 2,
        area_ngan: 1,
        area_sq_wah: 93,
        map_url: 'https://maps.app.goo.gl/pin',
        purchase_price: 765000,
        payment_cash: 265000,
        payment_transfer: 500000,
        deposit_cash: 15000,
        deposit_transfer: 35000,
        deposit_amount: 50000,
        payment_date: '2026-11-25',
        transfer_fee_tax: 8157,
        total_expense: 773157,
        parcels: [
          {
            titleDeedNo: '4328',
            areaRai: 1,
            areaNgan: 1,
            areaSqWah: 93,
            previousOwner: 'นางสาวพิกุล รัตนอำภา',
            projectZone: 'แม่เลียบ',
            sale: { soldTo: 'นายเก่ง', salePrice: 950000, saleDate: '2026-12-10' },
            transferFeeTax: 5997,
          },
          {
            titleDeedNo: '26444',
            areaRai: 1,
            areaNgan: 0,
            areaSqWah: 0,
            previousOwner: 'นายแสวง วงศ์เพื่อมใจ',
            transferFeeTax: 2160,
          },
        ],
        buyer_name: 'บริษัท โกลเด้นโมล จำกัด',
        status: 'transferred',
        transfer_date: '2026-11-25',
        notes: 'ราคาสองเจ้ารวมกัน',
        created_by: 'boss',
      },
      error: null,
    }));
    const select = vi.fn().mockReturnValue({ single });
    const upsert = vi.fn().mockReturnValue({ select });
    mockFrom.mockReturnValue({ upsert });

    const saved = await saveLandDeal({
      id: 'land-bundle',
      dealDate: '2026-11-27',
      projectZone: 'แม่เลียบ',
      location: '',
      mapUrl: 'maps.app.goo.gl/pin',
      parcels: [
        {
          titleDeedNo: ' 4328 ',
          areaRai: 1,
          areaNgan: 1,
          areaSqWah: 93,
          previousOwner: ' นางสาวพิกุล รัตนอำภา ',
          transferFeeTax: 5997,
        },
        {
          titleDeedNo: ' 26444 ',
          areaRai: 1,
          areaNgan: 0,
          areaSqWah: 0,
          previousOwner: ' นายแสวง วงศ์เพื่อมใจ ',
          transferFeeTax: 2160,
        },
      ],
      purchasePrice: 765000,
      paymentCash: 265000,
      paymentTransfer: 500000,
      depositCash: 15000,
      depositTransfer: 35000,
      paymentDate: '2026-11-25',
      buyerName: ' บริษัท โกลเด้นโมล จำกัด ',
      status: 'transferred',
      transferDate: '2026-11-25',
      sale: { soldTo: ' นายเก่ง ', salePrice: 950000, saleDate: '2026-12-10' },
      notes: ' ราคาสองเจ้ารวมกัน ',
      createdBy: 'boss',
    });

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'land-bundle',
        previous_owner: 'นางสาวพิกุล รัตนอำภา, นายแสวง วงศ์เพื่อมใจ',
        title_deed_no: '4328, 26444',
        area_rai: 2,
        area_ngan: 1,
        area_sq_wah: 93,
        purchase_price: 765000,
        payment_cash: 265000,
        payment_transfer: 500000,
        deposit_cash: 15000,
        deposit_transfer: 35000,
        deposit_amount: 50000,
        payment_date: '2026-11-25',
        transfer_fee_tax: 8157,
        total_expense: 773157,
        map_url: 'https://maps.app.goo.gl/pin',
      }),
    );
    expect(saved.totalExpense).toBe(773157);
    expect(saved.projectZone).toBe('แม่เลียบ');
    expect(saved.sale).toEqual({ soldTo: 'นายเก่ง', salePrice: 950000, saleDate: '2026-12-10' });
  });

  it('updates deal status and deletes by id', async () => {
    const single = vi.fn().mockResolvedValue({
      data: {
        id: 'land-1',
        deal_date: '2026-11-10',
        previous_owner: 'นายพล มาดี',
        location: '',
        title_deed_no: '4303',
        area_rai: 1,
        area_ngan: 0,
        area_sq_wah: 93,
        purchase_price: 345000,
        transfer_fee_tax: 2482,
        total_expense: 347482,
        buyer_name: '',
        status: 'transferred',
        notes: '',
      },
      error: null,
    });
    const select = vi.fn().mockReturnValue({ single });
    const eqUpdate = vi.fn().mockReturnValue({ select });
    const update = vi.fn().mockReturnValue({ eq: eqUpdate });
    mockFrom.mockReturnValueOnce({ update });

    const updated = await updateLandDealStatus('land-1', 'transferred');
    expect(updated.status).toBe('transferred');

    const eqDelete = vi.fn().mockResolvedValue({ error: null });
    const del = vi.fn().mockReturnValue({ eq: eqDelete });
    mockFrom.mockReturnValueOnce({ delete: del });

    await deleteLandDeal('land-1');
    expect(eqDelete).toHaveBeenCalledWith('id', 'land-1');
  });
});
