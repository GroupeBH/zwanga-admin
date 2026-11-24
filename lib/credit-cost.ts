export function prepareCreditCost(priceText: string, feeText: string, countText: string, period: 'week' | 'month') {
  const parse = (value: string) => {
    const text = value.trim().replace(/\s/g, '').replace(',', '.');
    if (!/^\d+(\.\d)?$/.test(text)) return null;
    const amount = Math.round(Number(text) * 100);
    return Number.isSafeInteger(amount) && amount >= 0 && amount <= 1e12 && amount % 10 === 0 ? amount : null;
  };
  const cashPriceMinor = parse(priceText), creditFeeMinor = parse(feeText);
  if (cashPriceMinor === null || creditFeeMinor === null || cashPriceMinor < 100 || cashPriceMinor + creditFeeMinor > 1e12) return null;
  const principalMinor = cashPriceMinor + creditFeeMinor;
  const count = Number(countText);
  if (countText.trim() && (!/^\d+$/.test(countText.trim()) || count < 1 || count > 120 || count > principalMinor / 10)) return null;
  return { principalMinor, cashPriceMinor, creditFeeMinor,
    ...(countText.trim() ? { installmentCount: count, installmentPeriod: period } : {}) };
}

