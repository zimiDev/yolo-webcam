// Class names in model order: the 80 COCO ones in Uzbek, the rest in English.
import { CLASSES } from "./classes.js";

const UZBEK = [
  "odam", "velosiped", "mashina", "mototsikl", "samolyot", "avtobus", "poyezd", "yuk mashinasi",
  "qayiq", "svetofor", "yong‘in gidranti", "stop belgisi", "parkomat", "skameyka", "qush", "mushuk",
  "it", "ot", "qo‘y", "sigir", "fil", "ayiq", "zebra", "jirafa", "ryukzak", "soyabon", "sumka",
  "galstuk", "chamadon", "frisbi", "chang‘i", "snoubord", "to‘p", "varrak", "beysbol tayog‘i",
  "beysbol qo‘lqopi", "skeytbord", "syorf taxtasi", "tennis raketkasi", "shisha idish", "qadah",
  "stakan", "sanchqi", "pichoq", "qoshiq", "kosa", "banan", "olma", "sendvich", "apelsin",
  "brokkoli", "sabzi", "xot-dog", "pitsa", "ponchik", "tort", "stul", "divan", "gul tuvagi",
  "karavot", "stol", "unitaz", "televizor", "noutbuk", "sichqoncha", "pult", "klaviatura",
  "telefon", "mikroto‘lqinli pech", "pech", "toster", "rakovina", "muzlatkich", "kitob", "soat",
  "vaza", "qaychi", "ayiqcha", "fen", "tish cho‘tkasi",
];

export const LABELS = [...UZBEK, ...CLASSES.slice(UZBEK.length)];
