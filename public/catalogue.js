const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const money = (paise) => formatter.format(paise / 100);
export function sortVehicles(vehicles, mode) {
    const result = [...vehicles];
    if (mode === 'price')
        result.sort((a, b) => a.quote.daily_paise - b.quote.daily_paise);
    if (mode === 'seats')
        result.sort((a, b) => b.seats - a.seats);
    return result;
}
export function toggleSelection(selected, id) {
    const next = new Set(selected);
    if (next.has(id))
        next.delete(id);
    else if (next.size < 3)
        next.add(id);
    else
        return null;
    return next;
}
export function comparisonRows() {
    return [
        ['City', v => v.city], ['Powertrain', v => v.powertrain], ['Seats', v => v.seats],
        ['Daily rate', v => money(v.quote.daily_paise)], ['Rental total', v => money(v.quote.total_paise)],
        ['Refundable deposit', v => money(v.quote.deposit_paise)],
        ['Due at simulated checkout', v => money(v.quote.total_paise + v.quote.deposit_paise)]
    ];
}
