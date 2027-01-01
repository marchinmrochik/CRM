const currencies =
  'USD EUR GBP PLN UAH RUB KZT BYN GEL RSD CZK RON BGN CHF SEK NOK CAD AUD ILS AED INR';

/** Common currencies, and any other that AI or an earlier entry has set. */
export function CurrencyOptions({ current }: { current?: string | null }) {
  const list = currencies.split(' ');
  return [...new Set([...list, ...(current ? [current.toUpperCase()] : [])])].map((code) => (
    <option key={code}>{code}</option>
  ));
}
