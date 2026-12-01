const PAYSLIP_A5_PRINT_CSS = `
@media print {
  @page {
    size: A5 portrait;
    margin: 8mm;
  }
}
`;

export default function PayslipPrintPageStyle() {
  return <style data-payslip-page-size="A5">{PAYSLIP_A5_PRINT_CSS}</style>;
}
