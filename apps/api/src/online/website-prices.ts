// The Website price list's first fill (Aryan, 13 Dec: "every price from the CRM; start the
// Website list with what the website sells at today, so nothing changes for a customer"). What
// 2mginc.com sold each medicine for on 13 Dec 2026: the website's id of the medicine in the CRM
// (medicine.web_id) when it has one, its name there, the price of one pack in centavos, and the
// pieces in that pack. Run once as a data step, only where that website is connected; a medicine
// that already has a Website price keeps it. From then on the list is set in Inventory with the
// other prices, and the stock link sends it to the website.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";

type WebsitePrice = [webId: string | null, name: string, packCentavos: number, packUnits: number];

const WEBSITE_PRICES_2026_12_13: WebsitePrice[] = [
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

// The same day, after the stock link was switched on: the website's medicines by the id this CRM
// sends them under (medicine.web_id), so one whose name is spaced differently here ("AnnaGet 1mg")
// is found too. Only a medicine with no Website price yet is given one.
const WEBSITE_PRICES_JOINED_2026_12_13: WebsitePrice[] = [
  ["1c4ccf02-0faa-4c49-b9db-fa101bfd49e9", "AbiraGet 250 mg", 3233817, 120],
  ["36538be3-6e77-425a-ad6b-15dd76e86887", "AlisLergy 10 mg", 120000, 100],
  ["67f528c8-7d7b-4672-90b9-5dd3b7d93c4b", "AmiGet 250 mg/ml (500 mg/2 ml)", 12000, 1],
  ["0510ccdd-2a27-4f7e-b1ad-cbce650cc3e2", "AmioGet 50 mg/ml (150 mg/3 ml)", 327000, 10],
  ["984c814d-1379-4908-99e3-4afb455f92b6", "AmloGet 10 mg", 12000, 30],
  ["b8a2827e-068e-40a7-af6c-5a468ccff73b", "AmloGet 5 mg", 9000, 30],
  ["449d4eae-5b3a-4cc8-a8b1-9cefefb55b33", "Anagaling 1 mg", 1056250, 100],
  ["1899b209-949c-43d8-8f02-374605fb6133", "AnnaGet 1 mg", 165000, 10],
  ["64229e90-c69c-4ffb-a879-f6d697a2dfb1", "AtraGet 10 mg", 265625, 5],
  ["1dbcc8f0-0586-4e8c-922f-b4460d462bad", "AztreoGet 1g", 125000, 1],
  ["8ff3741a-13d2-4924-aab5-2e9c5a1e6e1f", "Beltro 25 mg", 891800, 14],
  ["5baacd71-af62-4faa-8299-a77d5812e188", "Beltro 50 mg", 1782200, 14],
  ["73859897-74a2-4a43-8aaf-8edd0b8c6633", "BendaGet 100 mg", 1562500, 1],
  ["7a7477ff-14e2-42aa-a42f-e3eebfcccb1b", "BleoGet", 341000, 1],
  ["c9142118-74a1-48fd-b2a4-b065c789853a", "BorteGet 3.5 mg", 850000, 1],
  ["4949e84d-fa5e-479d-bcab-cbc6a8ff3046", "Brevixel 6 mg/ml (30 mg/5 ml)", 110000, 1],
  ["d25edaed-2a2f-425a-a8e5-f5d8ad791b32", "Bupidex 5mg/mL (0.5% w/v)", 147500, 5],
  ["03657747-706a-423a-8e45-b5649efc10b7", "CapeGet 500 mg", 835000, 100],
  ["b5702c2f-4008-46e4-90e3-6a894cf33cc7", "CapeSaya 500 mg", 835000, 100],
  ["239e09c3-1daa-4937-a3e3-ef999febddf9", "CefazoGet 1g", 33125, 1],
  ["d1c75eaf-cda9-4a52-b082-d8bf01c71d2a", "CefeGet 1g", 592000, 10],
  ["77732d02-9f1b-4253-9442-6a383519c1ea", "CefoxiGet 1g", 36875, 1],
  ["5430ec5a-37a4-4fa6-9394-21412080071b", "CetriGet 10 mg", 4000, 10],
  ["5c75f56f-375c-4874-8ef7-518823b10eb1", "CisGet 2 MG/ML ( 10 MG / 5 ML )", 410000, 5],
  ["7ab8fd24-6c63-4c6b-a215-30e927a9132d", "CytaGet 100 mg", 23500, 1],
  ["043bc691-24a1-4fb3-94a6-8560756752ec", "CytaGet 500 mg", 83000, 1],
  ["3f33afdf-483e-4f02-9124-908393e1855c", "Danajoy 200 mg", 320000, 10],
  ["ccefa31c-056f-477a-b7a8-92cff8be9427", "DeciGet 50 mg", 1050000, 1],
  ["36b399da-bd67-4fe9-85bd-15bef19ab025", "DexmidoGet 100 mcg/1 ml", 800000, 10],
  ["16397469-fe1f-4467-99a8-d8d369cee921", "DexmidoGet 200 mcg/2 ml", 240000, 1],
  ["fb62fa3e-9f2a-4ac2-992c-6ca65d71f538", "DoseGet 120 mg/3 ml", 1050833, 1],
  ["f7dd22d6-ec8d-45f8-ab47-f4de67098f2f", "DoseGet 20 mg/0.5 mL", 360000, 1],
  ["a89cdd8c-6888-4260-a7fb-6a8267590fcb", "DoxGet 50 mg", 78000, 1],
  ["cc04b607-92ae-4cb1-8ae5-06c15072bb6f", "EnzaGet 40 mg", 1451408, 28],
  ["d0802ab5-68b0-4676-8b41-0c51c171b7f5", "EpiGet 10mg", 165000, 1],
  ["ce90917f-b301-40fb-9668-6dc2a139f548", "ErpoGet 4000 IU/ml", 620000, 10],
  ["c10a3f3a-3415-49ba-ad03-bc7005c48880", "Etrobax 120 mg", 55500, 30],
  ["aa172131-3551-4eaa-9fd5-0d5f96991cb5", "Etrobax 60 mg", 37500, 30],
  ["ac51e4d8-53bf-40eb-a220-f3ac804180ac", "Etrobax 90 mg", 46500, 30],
  ["e67c5b48-7bf4-418c-9b3b-0a8b942d16a3", "Finmod 500 mcg", 900000, 30],
  ["0cc8943c-8d07-431d-b496-9d2487fabe0f", "FluoroGet 500 mg/10 ml", 21000, 1],
  ["955f7b8c-cfbb-4c42-9c06-91d32690b17e", "FoliGet 5 mg", 50000, 100],
  ["bfd52cde-06ad-4c3f-80c9-1c6d81faac92", "GeMalaya 1 g", 664615, 1],
  ["30680144-b88a-4df4-adb7-3bcac0c9e93d", "GemGet 1 g", 664615, 1],
  ["3aaf9c08-a698-4ba5-b975-0f53efb99a08", "GemGet 200 mg", 216000, 1],
  ["b33b8d3f-e913-4c4f-9da5-d6df6a5e292d", "Geotek Bone Marrow Biopsy Needle", 145200, 1],
  ["25b219b9-1078-4a35-9128-1f3a3aa56319", "GetFil 300 mcg/0.5 ml", 375000, 1],
  ["fc485b77-776e-43a8-9189-8b7183b97384", "Getmeds Blood Transfusion Set", 3200, 1],
  ["0fc27cf8-06c1-47fd-89e8-a10e5ef31c19", "Goab 10 mg", 162000, 30],
  ["2e317076-0012-4275-bc60-eab4e66282f4", "Goab 5 mg", 144000, 30],
  ["01282ba0-09fe-4f91-b4ce-ab6d3e3c132d", "HydroxyGet 500 mg", 400000, 100],
  ["146add9a-9280-4d8d-9d14-29ca6c6103a5", "IdaGet 5 mg", 815000, 1],
  ["90c85a44-7908-4665-bdda-3fd016306ba1", "IfosfaGet 1 g", 200000, 1],
  ["e0e92e52-0333-470e-939d-d18b845a89c6", "Imonib 100 mg", 835000, 100],
  ["fb04a7e2-d709-4575-9fdb-437aed3445cf", "IohexiGet 350mg", 11400000, 30],
  ["c9c75d33-c87c-41c0-8957-7f9bcce277f4", "Irose 200 mg (equiv. to 65 mg Fe)", 50000, 100],
  ["305a6425-d333-43b2-9ba6-8118328a4eab", "Kontra 100 mg/ml (200 mg/2 ml)", 575000, 1],
  ["a40481f1-8b2f-4275-9a2d-20537c012786", "L-AspiGet 10000 IU", 250000, 1],
  ["fbc896e9-b6bf-4035-b368-72be28955ab0", "Lapanib 250 mg", 1425000, 30],
  ["b14a479c-7b6a-4999-8a68-7cae8b2efae6", "LetroGet 2.5 mg", 1002000, 100],
  ["2d45d6e3-9020-434a-aaaa-038a8c850b62", "LetroLakas 2.5 mg", 1002000, 100],
  ["00f2fe2a-652a-4298-953a-708abda43215", "LunaZol 4 mg", 538560, 1],
  ["05910aea-5388-4ebb-8940-2fbf7fc8845e", "MyxiGet 10ml", 275000, 1],
  ["bb1dfde3-758f-43aa-9348-d44ea3dae70f", "OndaGet 8 mg", 345600, 30],
  ["5c67b8be-d720-495b-8197-5fb6be48cc8c", "OxaliGet 100 mg/50 ml", 724456, 1],
  ["70928511-914d-43a4-9a94-5a9c59ea0e5c", "OxaliGet 50 mg/25 ml", 452785, 1],
  ["390054c2-5292-4ed0-8ebf-a80feae4c510", "PaloGet 250 mcg/5 ml", 360000, 1],
  ["60e4a1b3-02c5-49fa-8bff-648404b9ef1e", "PazoGet 200 mg", 1671000, 30],
  ["282e98c2-a430-4d1c-95ea-c36096978ff1", "PazoGet 400 mg", 3339000, 30],
  ["8ef3f250-858d-47ae-bda2-5c40f77a0aa2", "PemiGet 100 mg", 395000, 1],
  ["d2d99cdd-e27a-476c-a0d2-7eb49da099e6", "PemiGet 500 mg", 1675000, 1],
  ["1fcc78ca-5e23-44c8-aedb-4a9c1972af66", "Qprofol 10 mg/ml (200 mg/20 ml)", 450000, 10],
  ["7e9d1af1-190e-4516-897a-37b2d439d09e", "RocuGet 10mg/ml (50 mg/5 ml)", 57500, 1],
  ["1e732751-c23a-4284-8717-61c4be49e9c7", "SevelaGet 800 mg", 112500, 30],
  ["908d9b50-5ac7-47fc-b66b-a3fc095eff41", "Sondelbay 20 mcg/80 mcL (600 mcg/2.4 ml)", 2564500, 1],
  ["a9745be4-5816-42dc-a0a2-412cbe32081e", "Soraget 200 mg", 1650000, 60],
  ["6d03fc6b-baf0-480d-a2fe-ca27b7a30367", "SuperFlora GG", 45000, 10],
  ["ad18480b-4a46-47a3-a779-9deca751acd9", "SuperFlora GG Stick", 39900, 1],
  ["ccc2e0e3-7740-4201-ae93-0207b795e568", "SuperFlora W11", 85000, 10],
  ["ad065519-08a9-484c-96b2-bd2a1f15fd8b", "SykloGet 500 mg", 36000, 1],
  ["c2f4fb68-2895-45d5-b0a6-83aa8f88b49f", "Tadafil 10 mg", 504000, 30],
  ["792753fd-63b1-4d18-9b16-3410b258a194", "Tadafil 20 mg", 677793, 30],
  ["694ddc96-d7e6-4fa3-b6f5-8990f7867187", "TeicoGet 400 mg", 95000, 1],
  ["eb4d3c89-10f6-4af5-a506-0d9c75ce5311", "TemoGet 100 mg", 961607, 5],
  ["40f9835e-f0a7-453a-89e6-c0c002c91dbc", "Troynoxa 60 mg/0.6 ml", 53500, 1],
  ["4067f22d-f9b2-4098-a680-16c9fc1c66e9", "VancoGet 500mg", 28500, 1],
  ["a6b4f5a2-869f-4b21-ad77-4533c4112781", "VincriGet 1 mg/ml", 58000, 1],
  ["9c6e1a15-ebce-4fb1-a941-f6c371f64c01", "ZoloGet 4 mg", 538560, 1],
];

// The last of them: medicines named so differently here that only a person could pair them
// ("PacliGet 100 mg/16.7 ml" is "PacliGet 100mg 6 mg/ml (100 mg/16.7 ml)").
const WEBSITE_PRICES_PAIRED_2026_12_13: WebsitePrice[] = [
  ["62236b4e-b8ea-4cf0-bb6d-49c9ef240f34", "CarboGet 150 mg/15 ml", 237084, 1],
  ["40002019-74f7-4811-8760-4e464c119a74", "CarboGet 450 mg/45 ml", 722817, 1],
  ["748876d4-3ded-4c18-b77c-fa59b3b1cf31", "DoseGet 80 mg/2 ml", 1080000, 1],
  ["8b6b2454-ebca-4e65-ab97-e167e52fa1fc", "DoseGet RTU 20 mg", 450000, 1],
  ["19505d4b-7a1f-473c-b681-545d520e7f13", "DoseGet RTU 80 mg", 750000, 1],
  ["25935d48-526d-44ce-8206-4a294247ce16", "EpriGet 25,000 IU/5 ml", 42000, 1],
  ["66ce1616-5291-4ea8-8055-d5dd55d64e4e", "EpriGet 5,000 IU/5 ml", 18500, 1],
  ["9a427f61-105c-483e-9bf1-c5a6b1e3eecb", "Getmeds IV Infusion Set with Air Vent and 0.2-micron Filter", 50000, 1],
  ["358365e5-16f4-4e7b-9cfd-ce4119f97812", "MethoGet 500 mg/5 ml", 145000, 1],
  ["48298f76-9994-4ec9-873a-439760d5d3ce", "Ondenget 8 mg/4 ml", 270000, 5],
  ["6018e373-6327-40e0-9d70-0875417eafac", "PacliGet 100 mg/16.7 ml", 557846, 1],
  ["61a29826-0088-451a-b659-10d10dd47bcd", "PacliGet 260 mg/43.4 ml", 697308, 1],
  ["ae958c99-5d8b-4eb3-8187-63f080ba6c17", "PacliGet 300 mg/50 ml", 1434462, 1],
];

/** The medicines paired by hand, given the website's own price of 13 Dec. */
export const fillPairedWebsitePrices = (db: Database, say: (line: string) => void) =>
  fill(db, say, WEBSITE_PRICES_PAIRED_2026_12_13);

/** The medicines the website is joined to here, given the website's own price of 13 Dec. */
export const fillJoinedWebsitePrices = (db: Database, say: (line: string) => void) =>
  fill(db, say, WEBSITE_PRICES_JOINED_2026_12_13);

/** The Website list's first fill: the website's prices of 13 Dec, by the old id or the name. */
export const fillWebsitePrices = (db: Database, say: (line: string) => void) => fill(db, say, WEBSITE_PRICES_2026_12_13);

async function fill(db: Database, say: (line: string) => void, prices: WebsitePrice[]): Promise<void> {
  const [site] = await rows<{ id: number }>(
    db,
    sql`select id::int as id from channel_account where kind = 'website' and active and key like '%2mginc.com' limit 1`,
  );
  if (!site) return say("2mginc.com isn't connected here: nothing filled");
  let filled = 0;
  for (const [webId, name, packCentavos, packUnits] of prices) {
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
