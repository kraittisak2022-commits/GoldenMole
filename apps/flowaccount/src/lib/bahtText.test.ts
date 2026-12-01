import { describe, expect, it } from 'vitest';
import { bahtText } from './bahtText';

describe('bahtText', () => {
  it('matches spreadsheet BAHTTEXT outputs for slips', () => {
    expect(bahtText(33600)).toBe('สามหมื่นสามพันหกร้อยบาทถ้วน');
    expect(bahtText(7800)).toBe('เจ็ดพันแปดร้อยบาทถ้วน');
    expect(bahtText(50000)).toBe('ห้าหมื่นบาทถ้วน');
    expect(bahtText(0)).toBe('ศูนย์บาทถ้วน');
    expect(bahtText(21)).toBe('ยี่สิบเอ็ดบาทถ้วน');
    expect(bahtText(11)).toBe('สิบเอ็ดบาทถ้วน');
    expect(bahtText(173148.58)).toBe('หนึ่งแสนเจ็ดหมื่นสามพันหนึ่งร้อยสี่สิบแปดบาทห้าสิบแปดสตางค์');
  });
});
