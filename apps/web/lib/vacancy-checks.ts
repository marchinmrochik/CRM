const constraint =
  /(?:work (?:permit|authorization)|visas?|sponsorship|citizen|residen|based in|located in|relocat|on[- ]?site|remote (?:work )?(?:only|from)|english|language|[abc][12](?!\d)|\d+\+?\s*(?:years?|yrs?|лет|год[а]?|рок[иі]в?)|разрешени|дозвіл|в[иі]з[аыиу]|граждан|громадян|пере[еї]зд|прожива|локац|офис|офіс|англ[иі]|язык|мов[аиу])/iu;
export function vacancyChecks(description: string, explicit = '') {
  const matches = description
    .split(/[\n;]+|(?<=[.!?])\s+/u)
    .map((line) => line.trim())
    .filter((line) => constraint.test(line));
  return Array.from(new Set([explicit.trim(), ...matches].filter(Boolean)));
}
