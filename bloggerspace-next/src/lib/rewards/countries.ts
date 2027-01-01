// Every country and territory, named by the browser. Only used in the two places with a country list.
const CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";

export function countryName(code: string) {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
}
let all: { code: string; name: string }[] | undefined;
export const allCountries = () => (all ??= CODES.split(" ").map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)));

/** A first guess from the browser's own settings. The member always confirms it. */
export function suggestedCountry(): string {
  try {
    if (/^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return "IN";
    for (const tag of navigator.languages ?? [navigator.language]) {
      const region = new Intl.Locale(tag).region;
      // "en-US" is the setting browsers arrive with, so it says nothing about the country.
      if (region && tag !== "en-US" && CODES.split(" ").includes(region)) return region;
    }
  } catch { /* an old browser: no suggestion */ }
  return "";
}
/** "India", "the United States": how a country reads after "in". */
export const inCountry = (name: string) => (/^(United|Netherlands|Philippines|Maldives|Bahamas|Gambia|Comoros)|Islands$/.test(name) ? `the ${name}` : name);
