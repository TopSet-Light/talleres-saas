type BalanceStatus = {
  balance: string | null;
  totalPaid: string;
  credit: string;
};

function financialStatus(item: BalanceStatus) {
  if (item.balance === null)
    return item.totalPaid === '0.00'
      ? ['Sin cobrar', 'neutral']
      : ['Con anticipos', 'advance'];
  if (item.credit !== '0.00') return ['Saldo a favor', 'paid'];
  if (item.balance === '0.00') return ['Saldada', 'paid'];
  return item.totalPaid === '0.00'
    ? ['Pendiente de pago', 'pending']
    : ['Pago parcial', 'partial'];
}

export function FinancialStatus({ item }: Readonly<{ item: BalanceStatus }>) {
  const [label, tone] = financialStatus(item);
  return <span className={'billing-badge billing-' + tone}>{label}</span>;
}
