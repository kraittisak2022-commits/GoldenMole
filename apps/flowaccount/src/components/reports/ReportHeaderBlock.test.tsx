import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReportHeaderBlock } from './ReportHeaderBlock';

describe('ReportHeaderBlock', () => {
  it('renders a compact masthead with top-line period pill and inline print metadata instead of a bulky stacked box', () => {
    const { container } = render(
      <ReportHeaderBlock
        docCode="FA-REP-01"
        title="รายงานรวมรายจ่ายทั้งหมดประจำเดือน"
        subtitle="สรุปและแจกแจงรายละเอียดต้นทุนดำเนินงานครบทุกหมวด"
        periodLabel="1 – 31 ธันวาคม 2569"
        printedAtLabel="6 ธ.ค. 2569 15:47"
        printedBy="ADMIN Smile"
      />,
    );

    expect(screen.getByText('FA-REP-01')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'รายงานรวมรายจ่ายทั้งหมดประจำเดือน' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('สรุปและแจกแจงรายละเอียดต้นทุนดำเนินงานครบทุกหมวด'),
    ).toBeInTheDocument();

    // Period badge sits cleanly on the top bar with crisp label and value
    const periodEl = screen.getByTestId('report-header-period');
    expect(periodEl).toHaveTextContent('งวดประจำเดือน');
    expect(periodEl).toHaveTextContent('1 – 31 ธันวาคม 2569');

    // Print timestamp and author share one compact inline row (not stacked in separate <p> rows)
    const metaEl = screen.getByTestId('report-header-meta');
    expect(metaEl).toHaveTextContent('พิมพ์เมื่อ 6 ธ.ค. 2569 15:47');
    expect(metaEl).toHaveTextContent('ผู้จัดพิมพ์ ADMIN Smile');
    expect(metaEl.querySelectorAll('p')).toHaveLength(0);

    // No bulky multi-line rounded slate card box in header
    expect(container.querySelector('header .bg-slate-50.rounded-md')).toBeNull();
  });

  it('omits printedBy cleanly without trailing separator when not provided', () => {
    render(
      <ReportHeaderBlock
        docCode="FA-REP-02"
        title="รายงานรายจ่ายแยกตามทีม"
        subtitle="สรุปยอดรายจ่ายประจำเดือน"
        periodLabel="1 – 30 พฤศจิกายน 2569"
        printedAtLabel="1 ธ.ค. 2569 09:00"
      />,
    );

    const metaEl = screen.getByTestId('report-header-meta');
    expect(metaEl).toHaveTextContent('พิมพ์เมื่อ 1 ธ.ค. 2569 09:00');
    expect(metaEl).not.toHaveTextContent('ผู้จัดพิมพ์');
    expect(metaEl).not.toHaveTextContent('·');
  });

  it('supports compact monochrome variant with high-contrast black ink styling', () => {
    const { container } = render(
      <ReportHeaderBlock
        docCode="FA-REP-01"
        title="รายงานประจำเดือน"
        subtitle="รายละเอียด"
        periodLabel="1 – 31 ธันวาคม 2569"
        printedAtLabel="6 ธ.ค. 2569 15:47"
        printedBy="ADMIN Smile"
        monochrome
      />,
    );

    const header = container.querySelector('header');
    expect(header?.className).toContain('border-black');
    expect(screen.getByTestId('report-header-period')).toHaveTextContent('1 – 31 ธันวาคม 2569');
    expect(screen.getByTestId('report-header-meta')).toHaveTextContent('ADMIN Smile');
  });
});
