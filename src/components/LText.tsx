import type { LText as LTextT } from "@/core/schema";

const RTL_LANGS = new Set(["ar", "he", "fa", "ur"]);

/**
 * Render a label in one or several languages, as the source prints it
 * (e.g. "Date / التاريخ"). Arabic parts get their own right-to-left run.
 */
export function LText({ text, langs, sep = " / " }: { text: LTextT | undefined; langs?: string[]; sep?: string }) {
  if (text === undefined) return null;
  if (typeof text === "string") return <>{text}</>;
  const order = [...(langs ?? []), ...Object.keys(text)].filter((l, i, a) => a.indexOf(l) === i && text[l]);
  return (
    <>
      {order.map((l, i) => (
        <span key={l}>
          {i > 0 && sep}
          <span lang={l} dir={RTL_LANGS.has(l) ? "rtl" : "ltr"}>
            {text[l]}
          </span>
        </span>
      ))}
    </>
  );
}

export function plain(text: LTextT | undefined): string {
  if (text === undefined) return "";
  return typeof text === "string" ? text : Object.values(text).join(" / ");
}
