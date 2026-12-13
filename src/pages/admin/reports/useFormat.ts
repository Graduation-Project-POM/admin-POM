import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/** Locale-aware, Latin-digit formatters (matching the rest of the app). All dates are shown in UTC. */
export const useFormat = () => {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage === "ar" ? "ar" : "en";

  return useMemo(() => {
    const locale = lang === "ar" ? "ar-u-nu-latn" : "en";
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
    const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
    const month = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" });
    const parse = (s: string) => new Date(/^\d{4}-\d{2}$/.test(s) ? `${s}-01T00:00:00Z` : /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : s);

    return {
      lang,
      rtl: lang === "ar",
      number: (n: number) => number.format(n),
      percent: (n: number) => `${number.format(n)}%`,
      dateTime: (s: string) => dateTime.format(parse(s)),
      date: (s: string) => date.format(parse(s)),
      /** x-axis tick for a "yyyy-MM-dd" or "yyyy-MM" bucket key. */
      bucket: (key: string) => (/^\d{4}-\d{2}$/.test(key) ? month.format(parse(key)) : day.format(parse(key))),
      isBucket: (key: string) => /^\d{4}-\d{2}(-\d{2})?$/.test(key),
    };
  }, [lang]);
};
