// Ch 15 — default WhatsApp texts (Tamil + English). Each studio can edit them in Settings → Message templates.
// Words in {braces} are filled by the system.
import type { Business } from "./types.js";

export interface MsgDef { key: string; title: string; to: string; vars: string[]; ta: string; en: string }

export const MESSAGE_DEFAULTS: MsgDef[] = [
  { key: "crew_t5", title: "Crew: T-5 shoot reminder", to: "Crew", vars: ["name", "date", "day", "client", "event", "venue", "call_time", "studio"],
    ta: "வணக்கம் {name}, {date} ({day}) அன்று {client} – {event} ஷூட் உங்களுக்கு இருக்கு.\nஇடம்: {venue} · Call time: {call_time}\nTravel எல்லாம் already plan பண்ணிட்டீங்கன்னு நினைக்கிறோம், இது ஒரு reminder மட்டும்தான்.\nதயவுசெய்து கீழே உள்ள OK button-ஐ அழுத்துங்க. – {studio}",
    en: "Hi {name}, you have the {client} – {event} shoot on {date} ({day}).\nVenue: {venue} · Call time: {call_time}\nWe think you have already planned your travel; this is just a reminder.\nPlease tap OK below to confirm. – {studio}" },
  { key: "crew_followup", title: "Crew: follow-up when there is no OK", to: "Crew", vars: ["name", "date"],
    ta: "வணக்கம் {name}, நீங்க busy-ஆ இருக்கீங்கன்னு நினைக்கிறோம். உங்களுக்கு வசதியான நேரத்தில் reply பண்ணுங்க.\nஆனா {date} ஷூட்டை miss பண்ணிடாதீங்க, இந்த opportunity முக்கியம். OK அழுத்தி confirm பண்ணுங்க.",
    en: "Hi {name}, you may be busy right now; please reply when you are comfortable.\nJust don't miss the {date} shoot, it is an important one. Tap OK to confirm." },
  { key: "crew_t2", title: "Crew: T-2 readiness", to: "Crew", vars: ["name", "date"],
    ta: "வணக்கம் {name}, {date} ஷூட்டுக்கு இன்னும் 2 நாள் தான் இருக்கு. Luggage, gears எல்லாம் pack பண்ணிட்டீங்களா? எல்லாம் ready-னா READY அழுத்துங்க.",
    en: "Hi {name}, 2 days to go for the {date} shoot. Have you packed your luggage and gear? Tap READY when everything is set." },
  { key: "client_final_payment", title: "Client: final payment before printing", to: "Client", vars: ["client", "project", "balance", "digital_list", "hard_list", "pay_link", "studio"],
    ta: "வணக்கம் {client}, உங்கள் {project} வேலைகள் எல்லாம் முடிஞ்சு நீங்க approve பண்ணிட்டீங்க, நன்றி!\nமீதமுள்ள தொகை: ₹{balance}. இதை settle பண்ணதும் printing-க்கு அனுப்புவோம்.\nDigital-ஆ கொடுப்பது: {digital_list}\nHard copy-ஆ கொடுப்பது: {hard_list}\nPayment link: {pay_link} – {studio}",
    en: "Hi {client}, all the work for {project} is complete and approved. Thank you!\nBalance due: ₹{balance}. Once settled, we will send it for printing.\nDigital delivery: {digital_list}\nHard copy delivery: {hard_list}\nPay here: {pay_link} – {studio}" },
];

/** Ch 8.1 / 15: T-1 call checklist (admin). */
export const T1_CHECKLIST = ["Batteries charged", "Memory cards empty and formatted", "Gear tested (bodies, lenses, gimbal, mics, lights, drone)", "Travel and pickup confirmed", "Dress code", "Venue location shared", "Client contact shared"];

export const fillMsg = (tpl: string, vars: Record<string, string | number | undefined>) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === "" ? `{${k}}` : String(vars[k])));

export const templateText = (biz: Pick<Business, "messageTemplates">, key: string, lang: "ta" | "en"): string => {
  const d = MESSAGE_DEFAULTS.find((x) => x.key === key)!;
  return biz.messageTemplates?.[key]?.[lang] ?? d[lang];
};

/** Rendered message in the receiver's language: ta, en, or both (Tamil first). */
export const renderMsg = (biz: Pick<Business, "messageTemplates">, key: string, lang: "ta" | "en" | "both", vars: Record<string, string | number | undefined>) => {
  const ta = fillMsg(templateText(biz, key, "ta"), vars), en = fillMsg(templateText(biz, key, "en"), vars);
  return lang === "ta" ? ta : lang === "both" ? `${ta}\n\n${en}` : en;
};
