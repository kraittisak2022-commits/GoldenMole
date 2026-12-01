import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppShell from '../components/AppShell';
import { transformGoldenMoleLandProjects, type GoldenMoleLandItem } from '../lib/goldenMoleLand';
import { calcTotalExpense, sumParcelAreas, sumParcelTransferFees } from '../lib/landDeals';
import type { FaLandDeal, LandDealStatus } from '../types';
import LandDealsPage from './LandDealsPage';

const listLandDeals = vi.fn();
const saveLandDeal = vi.fn();
const updateLandDealStatus = vi.fn();
const deleteLandDeal = vi.fn();
const listGoldenMoleLandItems = vi.fn();
const getGoogleDriveStatus = vi.fn();
const uploadLandAttachmentToDrive = vi.fn();
const trashLandAttachmentOnDrive = vi.fn();
const startServerGoogleDriveConnect = vi.fn();

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: { id: 'admin-1', username: 'boss', displayName: 'Boss', role: 'SuperAdmin' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../data/landDeals', () => ({
  listLandDeals: (...args: unknown[]) => listLandDeals(...args),
  saveLandDeal: (...args: unknown[]) => saveLandDeal(...args),
  updateLandDealStatus: (...args: unknown[]) => updateLandDealStatus(...args),
  deleteLandDeal: (...args: unknown[]) => deleteLandDeal(...args),
}));

vi.mock('../data/goldenMoleLand', () => ({
  listGoldenMoleLandItems: (...args: unknown[]) => listGoldenMoleLandItems(...args),
}));

vi.mock('../data/landDriveUpload', async () => {
  const actual = await vi.importActual<typeof import('../data/landDriveUpload')>(
    '../data/landDriveUpload',
  );
  return {
    ...actual,
    getGoogleDriveStatus: (...args: unknown[]) => getGoogleDriveStatus(...args),
    uploadLandAttachmentToDrive: (...args: unknown[]) => uploadLandAttachmentToDrive(...args),
    trashLandAttachmentOnDrive: (...args: unknown[]) => trashLandAttachmentOnDrive(...args),
    startServerGoogleDriveConnect: (...args: unknown[]) => startServerGoogleDriveConnect(...args),
  };
});

function renderLandPage() {
  return render(
    <MemoryRouter initialEntries={['/land']}>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route path="land" element={<LandDealsPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('LandDealsPage', () => {
  let db: FaLandDeal[];
  let gmDb: GoldenMoleLandItem[];

  beforeEach(() => {
    db = [
      {
        id: 'land-deed-4303',
        dealDate: '2026-11-27',
        projectZone: 'แม่เลียบ',
        previousOwner: 'นายพล มาดี',
        location: '',
        titleDeedNo: '4303',
        areaRai: 1,
        areaNgan: 0,
        areaSqWah: 93,
        mapUrl: 'https://maps.app.goo.gl/lampang1',
        purchasePrice: 345000,
        paymentCash: 0,
        paymentTransfer: 345000,
        depositCash: 0,
        depositTransfer: 0,
        depositAmount: 0,
        paymentDate: '2026-11-20',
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
        buyerName: 'บริษัท โกลเด้นโมล จำกัด',
        status: 'transferred',
        transferDate: null,
        attachments: [],
        notes: '',
        createdBy: 'import',
      },
      {
        id: 'land-deed-4328-26444',
        dealDate: '2026-11-27',
        projectZone: 'วังมน',
        previousOwner: 'นางสาวพิกุล รัตนอำภา, นายแสวง วงศ์เพื่อมใจ',
        location: '',
        titleDeedNo: '4328, 26444',
        areaRai: 2,
        areaNgan: 1,
        areaSqWah: 93,
        mapUrl: null,
        purchasePrice: 765000,
        paymentCash: 0,
        paymentTransfer: 0,
        depositCash: 50000,
        depositTransfer: 100000,
        depositAmount: 150000,
        paymentDate: null,
        transferFeeTax: 8157,
        totalExpense: 773157,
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
        buyerName: '',
        status: 'deposited',
        transferDate: '2026-12-15',
        attachments: [],
        notes: 'ราคาสองเจ้ารวมกัน',
        createdBy: 'import',
      },
    ];

    gmDb = [];

    getGoogleDriveStatus.mockResolvedValue({
      mode: 'server',
      connected: true,
      email: 'land@goldenmole.pro',
      connectedAt: '2026-11-28T10:00:00Z',
      rootFolder: 'GoldenMole Land',
      missingEnv: [],
      hasBrowserClientId: false,
    });
    uploadLandAttachmentToDrive.mockReset();
    trashLandAttachmentOnDrive.mockResolvedValue(undefined);
    startServerGoogleDriveConnect.mockReset();

    listLandDeals.mockImplementation(async () => db.slice());
    listGoldenMoleLandItems.mockImplementation(async () => gmDb.slice());
    saveLandDeal.mockImplementation(async (input: any) => {
      const area = sumParcelAreas(input.parcels);
      const transferFeeTax = sumParcelTransferFees(input.parcels);
      const depositAmount = (Number(input.depositCash) || 0) + (Number(input.depositTransfer) || 0);
      const saved: FaLandDeal = {
        id: input.id || `land-${db.length + 1}`,
        dealDate: input.dealDate,
        projectZone: (input.projectZone || '').trim(),
        previousOwner: input.parcels.map((p: any) => p.previousOwner).join(', '),
        location: (input.location || '').trim(),
        titleDeedNo: input.parcels.map((p: any) => p.titleDeedNo).filter(Boolean).join(', '),
        areaRai: area.areaRai,
        areaNgan: area.areaNgan,
        areaSqWah: area.areaSqWah,
        mapUrl: input.mapUrl?.trim() || null,
        purchasePrice: Number(input.purchasePrice) || 0,
        paymentCash: Number(input.paymentCash) || 0,
        paymentTransfer: Number(input.paymentTransfer) || 0,
        depositCash: Number(input.depositCash) || 0,
        depositTransfer: Number(input.depositTransfer) || 0,
        depositAmount,
        paymentDate: input.paymentDate || null,
        transferFeeTax,
        totalExpense: calcTotalExpense(Number(input.purchasePrice) || 0, transferFeeTax),
        parcels: input.parcels,
        buyerName: (input.buyerName || '').trim(),
        status: input.status,
        transferDate: input.transferDate || null,
        sale: input.sale ?? null,
        attachments: input.attachments ?? [],
        notes: (input.notes || '').trim(),
        createdBy: input.createdBy ?? null,
      };
      const existingIdx = db.findIndex((item) => item.id === saved.id);
      if (existingIdx >= 0) db[existingIdx] = saved;
      else db = [saved, ...db];
      return saved;
    });
    updateLandDealStatus.mockImplementation(async (id: string, status: LandDealStatus) => {
      db = db.map((item) => (item.id === id ? { ...item, status } : item));
      return db.find((item) => item.id === id)!;
    });
    deleteLandDeal.mockImplementation(async (id: string) => {
      db = db.filter((item) => item.id !== id);
    });
  });

  it('displays single and bundled multi-deed deals, taxes, total expenses, and map links', async () => {
    renderLandPage();

    expect(screen.getAllByRole('link', { name: 'ซื้อขายที่ดิน' }).length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
      expect(screen.getByText('โฉนด 4328, 26444')).toBeInTheDocument();
    });

    expect(screen.getByText('รวม 2 โฉนด')).toBeInTheDocument();
    expect(screen.getByText('นางสาวพิกุล รัตนอำภา')).toBeInTheDocument();
    expect(screen.getByText('(ป้ากุล)')).toBeInTheDocument();
    expect(screen.getByText('นายแสวง วงศ์เพื่อมใจ')).toBeInTheDocument();
    expect(screen.getByText('5,997 + 2,160')).toBeInTheDocument();
    expect(screen.getAllByText('773,157').length).toBeGreaterThan(0);
    expect(screen.getAllByText('347,482').length).toBeGreaterThan(0);
    expect(screen.getByText('ราคาสองเจ้ารวมกัน')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /แผนที่/ })).toHaveAttribute(
      'href',
      'https://maps.app.goo.gl/lampang1',
    );
  });

  it('pulls main-web land_projects into the table, deduplicates matching deeds, and supports bulk import', async () => {
    const user = userEvent.setup();
    gmDb = transformGoldenMoleLandProjects(
      [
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
          purchase_date: '2026-11-15',
          status: 'Deposit',
          details: 'จากเมนูที่ดินเว็บหลัก',
        },
        {
          id: 'P-dup-4303',
          name: 'แปลงบ้านเอื้อม',
          group_name: 'ลำปาง',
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
      ],
      [
        {
          id: 'tx-p1-1',
          date: '2026-11-18',
          category: 'Land',
          sub_category: 'ค่าโอนที่ดิน',
          description: 'ค่าโอนที่ดิน (แปลง A1)',
          amount: 15000,
          project_id: 'P1',
        },
      ],
    );

    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('แปลง A1 (โครงการหนองจอก)')).toBeInTheDocument();
    });

    // Duplicate deed 4303 is linked, not duplicated as an extra row
    expect(screen.queryByText('แปลงบ้านเอื้อม (ลำปาง)')).not.toBeInTheDocument();
    expect(screen.getByText('เว็บหลัก: แปลงบ้านเอื้อม (ลำปาง)')).toBeInTheDocument();

    // Live item shows badge + linked extra fee (2,000,000 + 15,000 = 2,015,000)
    expect(screen.getByText('จากเว็บหลัก')).toBeInTheDocument();
    expect(screen.getAllByText('2,015,000').length).toBeGreaterThan(0);

    // Detail modal shows linked main-web extra expenses
    await user.click(screen.getByRole('button', { name: 'แปลง A1 (โครงการหนองจอก)' }));
    const dialog = screen.getByRole('dialog', { name: 'รายละเอียดทรัพย์สินและเอกสารที่ดิน' });
    expect(within(dialog).getByText('ค่าใช้จ่ายเพิ่มเติมจากเว็บหลัก (1 รายการ)')).toBeInTheDocument();
    expect(within(dialog).getByText('ค่าโอนที่ดิน (แปลง A1)')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'ปิด' }));

    // Bulk import saves live item into fa_land_deals
    await user.click(screen.getByRole('button', { name: 'บันทึกทั้งหมดเข้าบัญชี (1)' }));
    await waitFor(() => {
      expect(saveLandDeal).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'gm-land-P1',
          location: 'แปลง A1 (โครงการหนองจอก)',
          purchasePrice: 2000000,
        }),
      );
      expect(screen.queryByRole('button', { name: /บันทึกทั้งหมดเข้าบัญชี/ })).not.toBeInTheDocument();
    });
  });

  it('isolates GoldenMole main-web fetch errors without breaking FlowAccount deals', async () => {
    listGoldenMoleLandItems.mockRejectedValueOnce(new Error('land_projects timeout'));
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('land_projects timeout');
    });
  });

  it('filters by status tab and searches by deed number or owner inside bundled deals', async () => {
    const user = userEvent.setup();
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    });

    const tablist = screen.getByRole('tablist', { name: 'กรองตามสถานะการซื้อขายที่ดิน' });
    await user.click(within(tablist).getByRole('tab', { name: /โอนเสร็จสิ้น/ }));

    expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    expect(screen.queryByText('โฉนด 4328, 26444')).not.toBeInTheDocument();

    await user.click(within(tablist).getByRole('tab', { name: /ทั้งหมด/ }));
    const search = screen.getByLabelText('ค้นหารายการซื้อขายที่ดิน');
    await user.type(search, '26444');

    expect(screen.getByText('โฉนด 4328, 26444')).toBeInTheDocument();
    expect(screen.queryByText('โฉนด 4303')).not.toBeInTheDocument();
  });

  it('creates a bundled multi-parcel deal with split cash/transfer deposit and computes total expense', async () => {
    const user = userEvent.setup();
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'เพิ่มรายการซื้อขายที่ดิน' }));
    const dialog = screen.getByRole('dialog', { name: 'เพิ่มรายการซื้อขายที่ดิน' });

    await user.type(within(dialog).getByLabelText('เลขที่โฉนด'), '9001');
    await user.type(within(dialog).getByLabelText('ชื่อเจ้าของเดิม'), 'นายหนึ่ง');
    await user.type(within(dialog).getByLabelText('ชื่อเล่น'), 'ลุงหนึ่ง');
    await user.type(within(dialog).getByLabelText('ไร่'), '1');
    await user.type(within(dialog).getByLabelText('ภาษี + ค่าธรรมเนียมการโอน (บาท)'), '3000');

    await user.click(within(dialog).getByRole('button', { name: '+ เพิ่มโฉนดรวมราคา' }));
    await user.type(within(dialog).getAllByLabelText('เลขที่โฉนด')[1], '9002');
    await user.type(within(dialog).getAllByLabelText('ชื่อเจ้าของเดิม')[1], 'นายสอง');
    await user.type(within(dialog).getAllByLabelText('ชื่อเล่น')[1], 'พี่สอง');
    await user.type(within(dialog).getAllByLabelText('ไร่')[1], '2');
    await user.type(within(dialog).getAllByLabelText('ภาษี + ค่าธรรมเนียมการโอน (บาท)')[1], '2000');

    await user.type(within(dialog).getByLabelText('ราคาซื้อ-ขายรวม (บาท)'), '500000');
    await user.type(within(dialog).getByLabelText('เงินมัดจำ — เงินสด (บาท)'), '40000');
    await user.type(within(dialog).getByLabelText('เงินมัดจำ — โอน (บาท)'), '60000');

    expect(within(dialog).getByText('505,000 บาท')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => {
      expect(saveLandDeal).toHaveBeenCalledWith(
        expect.objectContaining({
          purchasePrice: 500000,
          depositCash: 40000,
          depositTransfer: 60000,
          parcels: [
            expect.objectContaining({
              titleDeedNo: '9001',
              previousOwner: 'นายหนึ่ง',
              previousOwnerNickname: 'ลุงหนึ่ง',
              transferFeeTax: 3000,
            }),
            expect.objectContaining({
              titleDeedNo: '9002',
              previousOwner: 'นายสอง',
              previousOwnerNickname: 'พี่สอง',
              transferFeeTax: 2000,
            }),
          ],
          createdBy: 'boss',
        }),
      );
      expect(screen.getByText('โฉนด 9001, 9002')).toBeInTheDocument();
    });
  });

  it('opens detail modal showing parcel breakdown table and updates status with one click', async () => {
    const user = userEvent.setup();
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4328, 26444')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'โฉนด 4328, 26444' }));
    const dialog = screen.getByRole('dialog', { name: 'รายละเอียดทรัพย์สินและเอกสารที่ดิน' });

    expect(within(dialog).getByText('รายการโฉนด (2 โฉนด)')).toBeInTheDocument();
    expect(within(dialog).getByText('5,997')).toBeInTheDocument();
    expect(within(dialog).getByText('2,160')).toBeInTheDocument();

    const stageGroup = within(dialog).getByRole('group', { name: 'เลือกสถานะขั้นตอนการซื้อขาย' });
    await user.click(within(stageGroup).getByRole('button', { name: 'โอนเสร็จสิ้น' }));

    await waitFor(() => {
      expect(updateLandDealStatus).toHaveBeenCalledWith('land-deed-4328-26444', 'transferred');
    });
  });

  it('deletes a deal after confirmation and displays empty state when list becomes empty', async () => {
    const user = userEvent.setup();
    db = [db[0]];
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderLandPage();
    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'ลบ' }));

    await waitFor(() => {
      expect(deleteLandDeal).toHaveBeenCalledWith('land-deed-4303');
      expect(screen.getByText('ยังไม่มีรายการซื้อขายที่ดิน')).toBeInTheDocument();
    });

    confirmSpy.mockRestore();
  });

  it('shows error banner when loading fails', async () => {
    listLandDeals.mockRejectedValueOnce(new Error('ยังไม่ได้สร้างตาราง fa_land_deals'));
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('ยังไม่ได้สร้างตาราง fa_land_deals');
    });
  });

  it('displays per-project summary cards for all 5 zones, filters by project, and assigns project in detail modal', async () => {
    const user = userEvent.setup();
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    });

    const projectSection = screen.getByRole('region', { name: 'สรุปแยกตามโครงการ' });
    for (const zone of ['แม่เลียบ', 'วังมน', 'ค่ายวัง', 'บ้านฮ่าง', 'แม่สุข']) {
      expect(within(projectSection).getByRole('button', { name: new RegExp(zone) })).toBeInTheDocument();
    }

    // Check แม่เลียบ summary card shows area & price
    const maeLiapBtn = within(projectSection).getByRole('button', { name: /แม่เลียบ/ });
    expect(maeLiapBtn).toHaveTextContent('1 ไร่ 93 ตร.ว.');
    expect(maeLiapBtn).toHaveTextContent('345,000 บาท');

    // Click วังมน card -> filters list to วังมน only
    await user.click(within(projectSection).getByRole('button', { name: /วังมน/ }));
    expect(screen.getByText('โฉนด 4328, 26444')).toBeInTheDocument();
    expect(screen.queryByText('โฉนด 4303')).not.toBeInTheDocument();

    // Click empty zone ค่ายวัง -> shows empty state with quick create button
    await user.click(within(projectSection).getByRole('button', { name: /ค่ายวัง/ }));
    expect(screen.getByRole('button', { name: 'เพิ่มรายการในโครงการค่ายวัง' })).toBeInTheDocument();

    // Reset filter and reassign โฉนด 4303 to แม่สุข inside DetailModal
    await user.click(screen.getByRole('button', { name: 'แสดงทุกโครงการ' }));
    await user.click(screen.getByRole('button', { name: 'โฉนด 4303' }));
    const dialog = screen.getByRole('dialog', { name: 'รายละเอียดทรัพย์สินและเอกสารที่ดิน' });
    const zoneGroup = within(dialog).getByRole('group', { name: 'เลือกโครงการสถานที่ที่ดิน' });
    await user.click(within(zoneGroup).getByRole('button', { name: 'แม่สุข' }));

    await waitFor(() => {
      expect(saveLandDeal).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'land-deed-4303',
          projectZone: 'แม่สุข',
        }),
      );
    });
  });

  it('records selling a purchased land deal with sale price and buyer, calculates profit, and filters by sold tab', async () => {
    const user = userEvent.setup();
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    });

    // Click "ขายที่ดิน" on first row (โฉนด 4303, cost = 347,482)
    const sellButtons = screen.getAllByRole('button', { name: 'ขายที่ดิน' });
    await user.click(sellButtons[0]);

    const dialog = screen.getByRole('dialog', { name: 'บันทึกการขายที่ดิน' });
    await user.type(within(dialog).getByLabelText('ขายให้ใคร'), 'นายประเสริฐ มั่งมี');
    await user.type(within(dialog).getByLabelText('ราคาขาย (บาท)'), '450000');

    // Live profit preview: 450,000 - 347,482 = +102,518
    expect(within(dialog).getByText('+102,518 บาท')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'ยืนยันขายที่ดิน' }));

    await waitFor(() => {
      expect(saveLandDeal).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'land-deed-4303',
          sale: expect.objectContaining({
            soldTo: 'นายประเสริฐ มั่งมี',
            salePrice: 450000,
          }),
        }),
      );
      expect(screen.getByText('ขายให้: นายประเสริฐ มั่งมี')).toBeInTheDocument();
    });

    // Sold filter tab shows only the sold land deal
    const tablist = screen.getByRole('tablist', { name: 'กรองตามสถานะการซื้อขายที่ดิน' });
    await user.click(within(tablist).getByRole('tab', { name: /ขายแล้ว/ }));
    expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    expect(screen.queryByText('โฉนด 4328, 26444')).not.toBeInTheDocument();
  });

  it('uploads PDF/image files to Google Drive, attaches Drive links, previews documents, and updates table badge', async () => {
    const user = userEvent.setup();
    uploadLandAttachmentToDrive.mockResolvedValueOnce({
      id: 'att-deed-1',
      category: 'deed',
      name: 'โฉนด-4303.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 245760,
      driveFileId: '1DriveFileId4303Pdf',
      driveFolderId: '1DriveFolderMaeLiap4303',
      viewUrl: 'https://drive.google.com/file/d/1DriveFileId4303Pdf/view',
      previewUrl: 'https://drive.google.com/file/d/1DriveFileId4303Pdf/preview',
      downloadUrl: 'https://drive.google.com/uc?export=download&id=1DriveFileId4303Pdf',
      thumbUrl: null,
      uploadedAt: '2026-11-28T11:00:00Z',
      uploadedBy: 'boss',
    });

    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('โฉนด 4303')).toBeInTheDocument();
    });

    // Click inline "แนบไฟล์" button on first deal row
    const attachButtons = screen.getAllByRole('button', { name: 'แนบไฟล์' });
    await user.click(attachButtons[0]);

    const detailDialog = screen.getByRole('dialog', { name: 'รายละเอียดทรัพย์สินและเอกสารที่ดิน' });
    expect(
      within(detailDialog).getByText('เอกสารและหลักฐานบน Google Drive (0)'),
    ).toBeInTheDocument();

    // Upload a PDF deed file
    const fileInput = within(detailDialog).getByLabelText(
      'เลือกไฟล์รูปภาพหรือ PDF เพื่ออัปโหลดขึ้น Google Drive',
    );
    const pdfFile = new File(['%PDF-1.4 sample deed'], 'โฉนด-4303.pdf', {
      type: 'application/pdf',
    });
    await user.upload(fileInput, pdfFile);

    await waitFor(() => {
      expect(uploadLandAttachmentToDrive).toHaveBeenCalledWith(
        expect.objectContaining({
          file: pdfFile,
          category: 'deed',
          deal: expect.objectContaining({
            projectZone: 'แม่เลียบ',
            titleDeedNo: '4303',
          }),
          adminId: 'admin-1',
          uploadedBy: 'boss',
        }),
      );
      expect(
        within(detailDialog).getByText('เอกสารและหลักฐานบน Google Drive (1)'),
      ).toBeInTheDocument();
      expect(within(detailDialog).getByText('โฉนด-4303.pdf')).toBeInTheDocument();
    });

    // Also attach an existing Google Drive receipt link
    const categoryGroup = within(detailDialog).getByRole('group', {
      name: 'เลือกประเภทเอกสารที่ต้องการแนบ',
    });
    await user.click(within(categoryGroup).getByRole('button', { name: 'ใบเสร็จ / สลิปโอนเงิน' }));
    await user.click(within(detailDialog).getByRole('button', { name: 'แนบลิงก์ Drive' }));

    await user.type(
      within(detailDialog).getByLabelText('ลิงก์ไฟล์หรือโฟลเดอร์ Google Drive'),
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz987654/view?usp=sharing',
    );
    await user.type(
      within(detailDialog).getByLabelText('ชื่อเรียกเอกสาร (ไม่บังคับ)'),
      'สลิปโอนเงิน-4303.pdf',
    );
    await user.click(within(detailDialog).getByRole('button', { name: 'บันทึกลิงก์เอกสาร' }));

    await waitFor(() => {
      expect(
        within(detailDialog).getByText('เอกสารและหลักฐานบน Google Drive (2)'),
      ).toBeInTheDocument();
      expect(within(detailDialog).getByText('สลิปโอนเงิน-4303.pdf')).toBeInTheDocument();
    });

    // Open in-app preview modal for the uploaded PDF deed
    await user.click(within(detailDialog).getByRole('button', { name: 'ดูตัวอย่าง โฉนด-4303.pdf' }));
    const previewDialog = screen.getByRole('dialog', { name: 'โฉนด-4303.pdf' });
    expect(within(previewDialog).getByTitle('โฉนด-4303.pdf')).toHaveAttribute(
      'src',
      'https://drive.google.com/file/d/1DriveFileId4303Pdf/preview',
    );
    expect(within(previewDialog).getByRole('link', { name: /เปิดใน Google Drive/ })).toHaveAttribute(
      'href',
      'https://drive.google.com/file/d/1DriveFileId4303Pdf/view',
    );

    // Close preview modal and detail modal, then verify table row badge shows "2 ไฟล์"
    await user.click(within(previewDialog).getByRole('button', { name: 'ปิดหน้าต่าง' }));
    await user.click(within(detailDialog).getByRole('button', { name: 'ปิด' }));

    expect(screen.getByRole('button', { name: '2 ไฟล์' })).toBeInTheDocument();
  });

  it('switches between table and parcel card gallery view and opens Google Drive status modal', async () => {
    const user = userEvent.setup();
    renderLandPage();

    await waitFor(() => {
      expect(screen.getByText('Drive: land@goldenmole.pro')).toBeInTheDocument();
    });

    // Open Google Drive connection status modal from header pill
    await user.click(screen.getByRole('button', { name: /Drive: land@goldenmole\.pro/ }));
    const driveDialog = screen.getByRole('dialog', {
      name: 'การเชื่อมต่อ Google Drive สำหรับเก็บเอกสารที่ดิน',
    });
    expect(
      within(driveDialog).getByText(/พร้อมอัปโหลดไฟล์เข้า Google Drive แล้ว/),
    ).toBeInTheDocument();
    expect(within(driveDialog).getByText(/GoldenMole Land/)).toBeInTheDocument();
    await user.click(within(driveDialog).getByRole('button', { name: 'ปิด' }));

    // Toggle from Table view to Card Gallery view ("การ์ดโฉนด")
    expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
    const viewGroup = screen.getByRole('group', { name: 'รูปแบบการแสดงผล' });
    await user.click(within(viewGroup).getByRole('button', { name: 'การ์ดโฉนด' }));

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText(/นางสาวพิกุล รัตนอำภา \(ป้ากุล\)/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'แนบโฉนด / ใบเสร็จ' }).length).toBe(2);
  });
});
