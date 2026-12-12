// The Website price list's first fill (Aryan, 13 Dec: "every price from the CRM; start the
// Website list with what the website sells at today, so nothing changes for a customer"). What
// 2mginc.com sold each medicine for on 13 Dec 2026: the website's id of the medicine in the CRM
// (medicine.web_id) when it has one, its name there, the price of one pack in centavos, and the
// pieces in that pack. Run once as a data step, only where that website is connected; a medicine
// that already has a Website price keeps it. From then on the list is set in Inventory with the
// other prices, and the stock link sends it to the website.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";

const WEBSITE_PRICES_2026_12_13: [webId: string | null, name: string, packCentavos: number, packUnits: number][] = [
  ["cea6f9d5-9d30-4bb0-9b1b-c1ca814325db", "AbiraGet 250 mg", 3233817, 120],
  [null, "AlisLergy 10 mg", 120000, 100],
  [null, "AmiGet 250 mg/ml (500 mg/2 ml)", 12000, 1],
  [null, "AmioGet 50 mg/ml (150 mg/3 ml)", 327000, 10],
  [null, "AmloGet 10 mg", 12000, 30],
  [null, "AmloGet 5 mg", 9000, 30],
  [null, "Anagaling 1 mg", 1056250, 100],
  ["3d0b7596-9158-4bdf-a526-15e27115d3cc", "AnnaGet 1 mg", 165000, 10],
  [null, "AtraGet 10 mg", 265625, 5],
  [null, "AztreoGet 1g", 125000, 1],
  ["3bd7a360-6232-4f54-a396-f3280671c2ee", "Beltro 25 mg", 891800, 14],
  ["ccdaed62-880e-4d84-98d5-a0ca82faf92b", "Beltro 50 mg", 1782200, 14],
  ["73d3e95c-d044-4e75-be67-b64d05e438e8", "BendaGet 100 mg", 1562500, 1],
  ["7f51c476-77c9-4015-86f0-fd736794f9ac", "BleoGet", 341000, 1],
  ["95a79fc5-6869-4f91-b719-f5c3e337ba96", "BorteGet 3.5 mg", 850000, 1],
  [null, "Brevixel 6 mg/ml (30 mg/5 ml)", 110000, 1],
  [null, "Bupidex 5mg/mL (0.5% w/v)", 147500, 5],
  ["c56348ef-ce68-424e-ad15-40dae6281635", "CapeGet 500 mg", 835000, 100],
  ["531d250f-f2b8-4f51-86ba-96ce35c4b159", "CapeSaya 500 mg", 835000, 100],
  [null, "CarboGet 150 mg/15 ml", 237084, 1],
  [null, "CarboGet 450 mg/45 ml", 722817, 1],
  [null, "CefazoGet 1g", 33125, 1],
  [null, "CefeGet 1g", 592000, 10],
  [null, "CefoxiGet 1g", 36875, 1],
  [null, "CetriGet 10 mg", 4000, 10],
  [null, "CisGet 2 mg/ml (10 mg/5 ml)", 410000, 5],
  [null, "CisplaGet 50 mg/50 ml", 120000, 1],
  [null, "Cizigla 10 mg/10 ml", 40900, 1],
  [null, "Cizigla 50 mg/50 ml", 120000, 1],
  ["11e2714d-dba4-4c89-b39f-1e9e088fd49b", "CytaGet 100 mg", 23500, 1],
  ["a012b115-bc89-47f2-b7f0-5760089ef1df", "CytaGet 500 mg", 83000, 1],
  ["19e4cf9a-195d-4b81-9d75-1a5be7373ac2", "Danajoy 200 mg", 320000, 10],
  [null, "DeciGet 50 mg", 1050000, 1],
  [null, "DexmidoGet 100 mcg/1 ml", 800000, 10],
  [null, "DexmidoGet 200 mcg/2 ml", 240000, 1],
  [null, "DoseGet 120 mg/3 ml", 1050833, 1],
  [null, "DoseGet 20 mg/0.5 ml", 360000, 1],
  [null, "DoseGet 80 mg/2 ml", 1080000, 1],
  [null, "DoseGet RTU 20 mg", 450000, 1],
  [null, "DoseGet RTU 80 mg", 750000, 1],
  [null, "DoxGet 50 mg", 78000, 1],
  ["4b943bda-188b-48e3-b4f4-2aac0ffc1651", "Elacestrant 345 mg", 8050000, 30],
  [null, "EnzaGet 40 mg", 1451408, 28],
  [null, "EpiGet 10 mg", 165000, 1],
  [null, "EpriGet 25,000 IU/5 ml", 42000, 1],
  [null, "EpriGet 5,000 IU/5 ml", 18500, 1],
  [null, "ErpoGet 4000 IU/ml", 620000, 10],
  ["e4e2226b-4253-4a80-b7e8-e7ecff9b62a5", "Etrobax 120 mg", 55500, 30],
  ["b919c686-c8eb-4587-bde1-e7170640d17d", "Etrobax 60 mg", 37500, 30],
  ["b776d746-e612-4ced-a860-70ee4f1f54a5", "Etrobax 90 mg", 46500, 30],
  [null, "Finaget 5 mg", 250000, 100],
  [null, "Finmod 500 mcg", 900000, 30],
  ["7d9e6a11-3d53-48e2-9087-fc15d1af5ebf", "FluoroGet 500 mg/10 ml", 21000, 1],
  [null, "FoliGet 5 mg", 50000, 100],
  ["73e0b05f-ceb1-450f-b684-7bf60a337048", "GeMalaya 1 g", 664615, 1],
  ["55d6df5f-df97-4ef2-a2c7-68aaef876be5", "GemGet 1 g", 664615, 1],
  ["19084f31-5b55-4fab-b4be-39dd17f527a8", "GemGet 200 mg", 216000, 1],
  [null, "Geotek Bone Marrow Biopsy Needle", 145200, 1],
  ["16ccc247-18fb-4ed6-8bf2-07c18a95e1ab", "GetFil 300 mcg/0.5 ml", 375000, 1],
  [null, "Getmeds Blood Transfusion Set", 3200, 1],
  [null, "Getmeds IV Cannula Set G20 / G22", 245000, 100],
  [null, "Getmeds IV Cannula Set G24", 245000, 100],
  [null, "Getmeds IV Cannula Set G26", 245000, 100],
  [null, "Getmeds IV Infusion Set with Air Vent and 0.2-micron Filter", 50000, 1],
  [null, "Getmeds Single Blood Bag 450 mL", 575000, 5],
  [null, "Goab 10 mg", 162000, 30],
  ["1bdd3866-2afc-4009-a5ec-d10dff0bd09d", "Goab 5 mg", 144000, 30],
  ["9de4901d-69a9-4a58-a2c4-f0b40ff0f0bf", "HydroxyGet 500 mg", 400000, 100],
  [null, "IdaGet 5 mg", 815000, 1],
  ["9e632168-51c6-44ef-ae5b-015acab58857", "IfosfaGet 1 g", 200000, 1],
  ["de39732f-ceb3-41b0-aed8-34d7616d797b", "Imonib 100 mg", 835000, 100],
  ["b9a9ea7f-2f1d-409d-b1e5-40f83d2010d6", "IohexiGet 350 mg", 11400000, 30],
  [null, "Irose 200 mg (equiv. to 65 mg Fe)", 50000, 100],
  [null, "Kalmafol 200 mg/20 ml", 350000, 10],
  [null, "Kalmafol 500 mg/50 ml", 492000, 6],
  [null, "Kontra 100 mg/ml (200 mg/2 ml)", 575000, 1],
  [null, "L-AspiGet 10,000 IU", 250000, 1],
  ["1e441262-94af-410a-ac4a-684bfb540f18", "Lapanib 250 mg", 1425000, 30],
  ["b83482f6-a832-4f78-81c9-614b78778962", "LetroGet 2.5 mg", 1002000, 100],
  ["6e09c8bf-6a0b-4e97-bed1-30e81cb417cd", "LetroLakas 2.5 mg", 1002000, 100],
  ["50eb01c7-675e-438d-befc-a784a9940d22", "LunaZol 4 mg", 538560, 1],
  [null, "MethoGet 500 mg/5 ml", 145000, 1],
  [null, "MyxiGet 10ml", 275000, 1],
  ["f63ee8fb-f412-428b-8738-b8cf1044c90e", "OndaGet 8 mg", 345600, 30],
  ["fea507b7-7b6b-49b2-a7fe-452c1c357593", "Ondenget 8 mg/4 ml", 270000, 5],
  ["ae56d0a7-ff1d-4114-9dfb-5e4b63789c03", "OxaliGet 100 mg/50 ml", 724456, 1],
  ["d903b598-b9fe-4bfd-b061-fdf387bd049d", "OxaliGet 50 mg/25 ml", 452785, 1],
  [null, "PacliGet 100 mg/16.7 ml", 557846, 1],
  [null, "PacliGet 260 mg/43.4 ml", 697308, 1],
  [null, "PacliGet 300 mg/50 ml", 1434462, 1],
  ["c48ea62f-ec5c-4b2a-a1f8-f5e365533858", "PaloGet 250 mcg/5 ml", 360000, 1],
  ["61b5a661-ff09-4ca4-9730-fc9dfabc8351", "PazoGet 200 mg", 1671000, 30],
  ["dba3fea2-7770-4142-a025-4e7e336afb36", "PazoGet 400 mg", 3339000, 30],
  [null, "PemiGet 100 mg", 395000, 1],
  ["80c987aa-85d8-452c-b361-fd7fd5710a36", "PemiGet 500 mg", 1675000, 1],
  [null, "Qprofol 10 mg/ml (200 mg/20 ml)", 450000, 10],
  [null, "RocuGet 10mg/ml (50 mg/5 ml)", 57500, 1],
  [null, "SevelaGet 800 mg", 112500, 30],
  ["ef068396-95bd-4435-b370-a4ef1f360ea2", "Sondelbay 20 mcg/80 mcL (600 mcg/2.4 ml)", 2564500, 1],
  ["697afb98-a468-4f1d-aeb1-b8c617dd0f45", "Soraget 200 mg", 1650000, 60],
  [null, "SugamaGet 200 mg/2 ml", 575000, 1],
  [null, "SuperFlora GG", 45000, 10],
  [null, "SuperFlora GG Stick", 39900, 1],
  [null, "SuperFlora W11", 85000, 10],
  [null, "SykloGet 500 mg", 36000, 1],
  [null, "Tadafil 10 mg", 504000, 30],
  [null, "Tadafil 20 mg", 677793, 30],
  [null, "TeicoGet 400 mg", 95000, 1],
  ["a2bfae17-fba0-4082-a9a0-61c1886b7ab2", "TemoGet 100 mg", 961607, 5],
  [null, "TemoGet 20 mg", 585000, 5],
  ["bedbf699-8ac3-4411-a32e-3a60352ef9ae", "Troynoxa 60 mg/0.6 ml", 53500, 1],
  [null, "VancoGet 1 g", 47500, 1],
  [null, "VancoGet 500 mg", 28500, 1],
  ["b0d1794c-c0a6-4b35-bf8e-dc648508b1b8", "VincriGet 1 mg/ml", 58000, 1],
  [null, "ZoloGet 4 mg", 538560, 1],
];

export async function fillWebsitePrices(db: Database, say: (line: string) => void): Promise<void> {
  const [site] = await rows<{ id: number }>(
    db,
    sql`select id::int as id from channel_account where kind = 'website' and active and key like '%2mginc.com' limit 1`,
  );
  if (!site) return say("2mginc.com isn't connected here: nothing filled");
  let filled = 0;
  for (const [webId, name, packCentavos, packUnits] of WEBSITE_PRICES_2026_12_13) {
    const [medicine] = await rows<{ id: number; packSize: number; has: boolean }>(
      db,
      sql`select m.id::int as id, m.pack_size::int as "packSize",
          exists (select 1 from medicine_price p where p.medicine_id = m.id and p.buyer_type = 'website') as has
        from medicine m
        where m.active and (m.web_id::text = ${webId ?? ""} or lower(m.name || coalesce(' ' || m.strength, '')) = lower(${name}))
        order by (m.web_id::text = ${webId ?? ""}) desc, m.id limit 1`,
    );
    if (!medicine) {
      say(`${name}: not in this CRM's medicines, so its price stays the website's own until it is added and linked`);
      continue;
    }
    if (medicine.has) continue;
    // The website sells the pack: a pack counted differently here is left for a person to set.
    if (Math.max(1, medicine.packSize) !== packUnits) {
      say(`${name}: the website's pack holds ${packUnits}, the CRM's ${medicine.packSize}: Website price not filled, set it by hand`);
      continue;
    }
    await db.execute(
      sql`insert into medicine_price (medicine_id, buyer_type, amount, pack_amount)
        values (${medicine.id}, 'website', ${Math.round(packCentavos / packUnits)}, ${packCentavos})
        on conflict (medicine_id, buyer_type) do nothing`,
    );
    filled += 1;
  }
  say(`${filled} medicines given their Website price from 2mginc.com's prices of 13 Dec 2026`);
}
