import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AuditLogList from '../AuditLogList';
import LandDealDetailModal from '../LandDealDetailModal';
import ReceiptGalleryModal from '../ReceiptGalleryModal';
import DataTable from './DataTable';
import Input from './Input';
import Modal from './Modal';
import MoneyInput from './MoneyInput';
import Select from './Select';

describe('Mobile-safe shared UI primitives', () => {
  it('uses 16px text-base on mobile and 14px sm:text-sm on desktop for Input, Select, and MoneyInput by default', () => {
    render(
      <div>
        <Input aria-label="ชื่อ" />
        <Select aria-label="หมวดหมู่">
          <option value="a">A</option>
        </Select>
        <MoneyInput aria-label="ราคา" value="" onValueChange={vi.fn()} />
        <Input aria-label="กำหนดเอง" className="text-base" />
      </div>,
    );

    for (const label of ['ชื่อ', 'หมวดหมู่', 'ราคา']) {
      const el = screen.getByLabelText(label);
      expect(el.className).toContain('text-base');
      expect(el.className).toContain('sm:text-sm');
      expect(el.className).not.toMatch(/(^|\s)text-sm(\s|$)/);
    }

    const custom = screen.getByLabelText('กำหนดเอง');
    expect(custom.className).toContain('text-base');
    expect(custom.className).not.toContain('sm:text-sm');
  });

  it('wraps Modal footer actions on narrow mobile screens and respects safe-area-inset-bottom', () => {
    render(
      <Modal
        open
        title="รายละเอียดทรัพย์สินและเอกสารที่ดินที่มีชื่อยาวมาก"
        onClose={vi.fn()}
        footer={
          <>
            <button type="button">ปิด</button>
            <button type="button">ขายที่ดิน</button>
            <button type="button">บันทึกเข้าบัญชี / แก้ไขข้อมูล</button>
          </>
        }
      >
        <p>เนื้อหา</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    const footerBtn = within(dialog).getByRole('button', { name: 'ปิด' });
    const footerEl = footerBtn.parentElement;
    expect(footerEl?.className).toContain('flex-wrap');
    expect(footerEl?.className).toContain('safe-area-inset-bottom');

    const titleEl = within(dialog).getByRole('heading', { level: 2 });
    expect(titleEl.className).toContain('min-w-0');
  });

  it('uses compact mobile cell padding inside an overflow-x-auto DataTable', () => {
    render(
      <DataTable
        columns={[{ key: 'name', header: 'รายการ', render: (r: { id: string; name: string }) => r.name }]}
        rows={[{ id: '1', name: 'ค่าน้ำมัน' }]}
        rowKey={(r) => r.id}
      />,
    );

    const th = screen.getByRole('columnheader', { name: 'รายการ' });
    const td = screen.getByRole('cell', { name: 'ค่าน้ำมัน' });
    expect(th.className).toContain('px-3');
    expect(th.className).toContain('sm:px-4');
    expect(td.className).toContain('px-3');
    expect(td.className).toContain('sm:px-4');
  });

  it('gives ReceiptGalleryModal navigation and footer buttons at least 44px touch targets', () => {
    render(
      <ReceiptGalleryModal
        open
        title="ใบเสร็จ"
        receipts={[
          { url: 'https://example.com/1.jpg', name: '1.jpg', mimeType: 'image/jpeg' },
          { url: 'https://example.com/2.jpg', name: '2.jpg', mimeType: 'image/jpeg' },
        ]}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'รูปก่อนหน้า' }).className).toContain('h-11');
    expect(screen.getByRole('button', { name: 'รูปถัดไป' }).className).toContain('h-11');
    expect(screen.getByRole('button', { name: 'ปิด' }).className).toContain('min-h-11');
    expect(screen.getByRole('link', { name: /เปิดไฟล์เต็ม/ }).className).toContain('min-h-11');
  });

  it('omits conflicting default width, min-height, and padding classes when Input/MoneyInput callers override them', () => {
    render(
      <div>
        <Input aria-label="วันที่ลงนาม" className="min-h-10 w-40 px-2 py-1" />
        <MoneyInput aria-label="ไร่" value="" onValueChange={vi.fn()} className="min-w-0 px-2 sm:px-3" />
      </div>,
    );

    const dateEl = screen.getByLabelText('วันที่ลงนาม');
    expect(dateEl.className).not.toMatch(/(^|\s)w-full(\s|$)/);
    expect(dateEl.className).not.toMatch(/(^|\s)min-h-11(\s|$)/);
    expect(dateEl.className).not.toMatch(/(^|\s)px-3(\s|$)/);
    expect(dateEl.className).not.toMatch(/(^|\s)py-2\.5(\s|$)/);

    const raiEl = screen.getByLabelText('ไร่');
    expect(raiEl.className).toContain('px-2');
    expect(raiEl.className).not.toMatch(/(^|\s)px-3(\s|$)/);
  });

  it('keeps AuditLogList filter inputs at 16px on mobile (text-base sm:text-sm) to prevent iOS Safari zoom', () => {
    render(<AuditLogList entries={[]} loading={false} />);

    for (const label of [
      'ค้นหาประวัติการแก้ไข',
      'กรองตามหมวดเมนู',
      'กรองตามประเภทการกระทำ',
      'กรองตามเดือนที่แก้ไข',
    ]) {
      const el = screen.getByLabelText(label);
      expect(el.className).toContain('text-base');
      expect(el.className).toContain('sm:text-sm');
      expect(el.className).not.toMatch(/(^|\s)text-sm(\s|$)/);
    }
  });

  it('applies min-w-0 to both LandDealDetailModal columns so long filenames cannot overflow mobile modals', () => {
    render(
      <LandDealDetailModal
        deal={{
          id: 'deal-1',
          dealDate: '2026-10-01',
          projectZone: 'แม่เลียบ',
          previousOwner: 'สมชาย',
          location: 'ต.แม่เลียบ',
          titleDeedNo: '4303',
          areaRai: 1,
          areaNgan: 0,
          areaSqWah: 0,
          purchasePrice: 100000,
          paymentCash: 100000,
          paymentTransfer: 0,
          depositCash: 0,
          depositTransfer: 0,
          depositAmount: 0,
          transferFeeTax: 0,
          totalExpense: 100000,
          parcels: [],
          buyerName: 'GoldenMole',
          status: 'negotiating',
          attachments: [],
          notes: '',
        }}
        origin="local"
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onStatusChange={vi.fn()}
        onProjectZoneChange={vi.fn()}
        onAttachmentsChange={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    const twoColGrid = Array.from(dialog.querySelectorAll('div')).find((el) =>
      el.className.includes('lg:grid-cols-[1.15fr_1fr]'),
    );
    expect(twoColGrid).toBeTruthy();
    const children = Array.from(twoColGrid!.children);
    expect(children).toHaveLength(2);
    for (const child of children) {
      expect(child.className).toContain('min-w-0');
    }
  });
});
