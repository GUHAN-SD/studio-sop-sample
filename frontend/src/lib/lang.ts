import * as React from "react";

export type Lang = "en" | "ta";
export const LANG_KEY = "studio_lang";

/** The language used while rendering. Set by <Providers> before the pages render, so format helpers can read it. */
let current: Lang = "en";
export const getLang = (): Lang => current;
export const setCurrentLang = (l: Lang) => { current = l; };
/** Locale tag for Intl date formatting. */
export const localeTag = () => (current === "ta" ? "ta-IN" : "en-IN");

export const readSavedLang = (): Lang => {
  try { return localStorage.getItem(LANG_KEY) === "ta" ? "ta" : "en"; } catch { return "en"; }
};

export const LangContext = React.createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "en", setLang: () => {} });
export const useLang = () => React.useContext(LangContext);
