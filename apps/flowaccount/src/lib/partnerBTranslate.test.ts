import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatChineseMonthLabel,
  needsRemoteTranslation,
  resolvePartnerBZh,
  translatePersonWithRoleToZh,
  translateThaiToChineseSync,
} from './partnerBTranslate';
import { POST } from '../../api/translate-zh';

describe('partnerBTranslate (Tier 1 synchronous Thai -> Simplified Chinese)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('translates numbered excavators, dump trucks, and vehicle types accurately', () => {
    expect(translateThaiToChineseSync('รถแมคโครคันที่ 1')).toBe('1号挖掘机');
    expect(translateThaiToChineseSync('รถแม็คโครคันที่ 5')).toBe('5号挖掘机');
    expect(translateThaiToChineseSync('รถดั๊มคันที่ 2')).toBe('2号自卸车');
    expect(translateThaiToChineseSync('รถบรรทุกคันที่ 1')).toBe('1号卡车');
    expect(translateThaiToChineseSync('รถหกล้อ')).toBe('六轮自卸车');
    expect(translateThaiToChineseSync('รถสิบล้อ')).toBe('十轮自卸车');
  });

  it('translates payroll positions, periods, and night-guard suffixes without mangling nicknames', () => {
    expect(translateThaiToChineseSync('บริหาร')).toBe('管理层');
    expect(translateThaiToChineseSync('ผู้จัดการ')).toBe('经理');
    expect(translateThaiToChineseSync('หัวหน้าหน้างาน')).toBe('现场主管');
    expect(translateThaiToChineseSync('บัญชี')).toBe('会计');
    expect(translateThaiToChineseSync('พนักงานประจำ')).toBe('正式员工');
    expect(translateThaiToChineseSync('งวด 1 (วันที่ 1–15)')).toBe('第1期 (1–15日)');
    expect(translateThaiToChineseSync('งวด 2 (วันที่ 16–31)')).toBe('第2期 (16–31日)');
    expect(translatePersonWithRoleToZh('ตาเปลี่ยน (คนนอนเฝ้าท่า)')).toBe('夜间值守');
    expect(translatePersonWithRoleToZh('พี่เยม')).toBe('');
  });

  it('translates fuel descriptions, stations, categories, spare parts, and utilities', () => {
    expect(translateThaiToChineseSync('ดีเซล B7')).toBe('B7柴油');
    expect(translateThaiToChineseSync('น้ำมันดีเซล ปตท.')).toBe('柴油 (PTT加油站)');
    expect(translateThaiToChineseSync('ซื้อจากปั๊มน้ำมัน')).toBe('加油站购油');
    expect(translateThaiToChineseSync('รถน้ำมันมาส่ง')).toBe('油罐车送油');
    expect(translateThaiToChineseSync('ค่าอะไหล่')).toBe('配件费');
    expect(translateThaiToChineseSync('ค่าสาธารณูปโภค')).toBe('水电及公用事业费');
    expect(translateThaiToChineseSync('สายไฮดรอลิค')).toBe('液压油管');
    expect(translateThaiToChineseSync('น้ำปะปา')).toBe('自来水费');
    expect(translateThaiToChineseSync('ค่าทิ้งขยะ')).toBe('垃圾处理费');
    expect(translateThaiToChineseSync('ค่าขนส่ง')).toBe('运输费');
    expect(translateThaiToChineseSync('ค่าขนส่ง (ไทวัสดุเชียงใหม่)')).toBe('运输费 (清迈泰瓦萨杜建材)');
  });

  it('flags novel Thai sentences for remote auto-translation and prefers remote cache when available', () => {
    expect(needsRemoteTranslation('สายไฮดรอลิค')).toBe(false);
    expect(needsRemoteTranslation('รถแมคโครคันที่ 3')).toBe(false);
    expect(needsRemoteTranslation('ซ่อมแผงโซล่าเซลล์แคมป์คนงาน')).toBe(true);

    expect(
      resolvePartnerBZh('ซ่อมแผงโซล่าเซลล์แคมป์คนงาน', {
        ซ่อมแผงโซล่าเซลล์แคมป์คนงาน: '维修工人营地太阳能电池板',
      }),
    ).toBe('维修工人营地太阳能电池板');
    expect(formatChineseMonthLabel('2026-12')).toBe('2026年12月');
  });

  it('POST /api/translate-zh translates batched Thai strings into Simplified Chinese via upstream API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([[['维修工人营地太阳能电池板', 'ซ่อมแผงโซล่าเซลล์แคมป์คนงาน', null, null, 10]]]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const req = new Request('http://localhost:5173/api/translate-zh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: ['ซ่อมแผงโซล่าเซลล์แคมป์คนงาน', 'ซ่อมแผงโซล่าเซลล์แคมป์คนงาน', ''],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { translations: Record<string, string> };
    expect(data.translations['ซ่อมแผงโซล่าเซลล์แคมป์คนงาน']).toBe('维修工人营地太阳能电池板');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
