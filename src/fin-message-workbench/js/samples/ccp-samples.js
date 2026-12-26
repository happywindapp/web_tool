// CCP (VSDCCP68) demo files, hand-written from the catalog bodies; fake member VSDDEMXX, references 20260102000nn.
const CcpSamples = (() => {
  const B5 = "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}";
  const IN = "{1:F01VSDCCP68AXXX0000000001}{2:O{MT}VSDDEMXXAXXXN}{4:";
  const inHead = mt => IN.replace("{MT}", mt);

  // Margin obligation (598.903) → deposit credited (910) → withdrawal debited (900) → a second withdrawal rejected (198).
  const chain = () => [
    "// O598_2026010200002.fin",
    inHead("598"), ":20:2026010200002", ":12:903", ":77E:OBLINOTICE", ":16R:GENL", ":23G:MREE", ":98A::PREP//20260102", ":32A:260105VND500000000,",
    ":52A:VSDCCP68", ":59:VSDDEMXX.CM.DEM", ":16S:GENL", B5,
    "// O910_2026010200003.fin",
    inHead("910"), ":20:2026010200003", ":21:2026010200003", ":25:VSDDEMXX.CM", ":32A:260102VND500000000,", ":52A:VSDDEMXX", ":72:MARGDEPO//VSDDEMXX", B5,
    "// O900_2026010200008.fin",
    inHead("900"), ":20:2026010200008", ":21:2026010200007", ":25:VSDDEMXX.CM", ":32A:260102VND200000000,", ":52A:VSDDEMXX", ":72:MARGWITH", B5,
    "// O198_2026010200010.fin",
    inHead("198"), ":20:2026010200010", ":12:913", ":77E:CCP.CASH", ":16R:GENL", ":23G:REJT", ":98A::PREP//20260102", ":16R:LINK",
    ":20C::RELA//2026010200009", ":16S:LINK", ":70D::REAS//BALANCE IS NOT ENOUGH", ":16S:GENL", B5,
  ].join("\n");

  // Missing block 2, text before the first tag, malformed 32A line, NAK [T98] with echo, duplicated block 4.
  const broken = () => [
    "// O910_broken.fin",
    "{1:F01VSDCCP68AXXX0000000001}{4:", ":20:2026010200011", ":21:2026010200011", ":25:VSDDEMXX.CM", ":32A:260102VND500000000,", ":72:MARGDEPO//VSDDEMXX", B5,
    "// I103_2026010200012.fin.nak",
    "{1:F21VSDDEMXXAXXX0000000000}{4:{177:20260102 11:00:00}{451:1}{405:[T98] DEMO REJECT}}{1:F01VSDDEMXXAXXX0000000000}{2:I103VSDCCP68XXXXN}{4:",
    "DEMO NOTE", ":20:2026010200012", ":23B:CRED", ":32A:260105VND500000000,", ":50K:VSDDEMXX.CM", ":59:VSDDEMXX.R", ":70:MARGWITH", ":71A:BEN", B5,
    "// O900_duplicate-block.fin",
    inHead("900"), ":20:2026010200013", ":21:2026010200012", ":25:VSDDEMXX.CM", ":32A:260102VND100000000,", ":72:MARGWITH", "-}{4:", ":20:2026010200014", B5,
  ].join("\n");

  // MT910 margin deposit vs MT900 margin withdrawal (different MT, references, amount, narrative).
  const diff = () => ({
    a: [inHead("910"), ":20:2026010200003", ":21:2026010200003", ":25:VSDDEMXX.CM", ":32A:260102VND500000000,", ":52A:VSDDEMXX", ":72:MARGDEPO//VSDDEMXX", B5].join("\n"),
    b: [inHead("900"), ":20:2026010200008", ":21:2026010200007", ":25:VSDDEMXX.CM", ":32A:260102VND200000000,", ":52A:VSDDEMXX", ":72:MARGWITH", B5].join("\n"),
  });

  // Full margin cycle of one day (903 + CSV, 911 hint, 910 deposit, 900 withdrawal, 913 EOD balance) using fake member VSDDEMXX.
  const marginCsv = () => ({
    text: [
      "// O598_2026010500001.fin",
      inHead("598"), ":20:2026010500001", ":12:903", ":77E:OBLINOTICE", ":16R:GENL", ":23G:MREE", ":98A::PREP//20260105", ":32A:260105VND500000000,",
      ":52A:VSDCCP68", ":59:VSDDEMXX.CM.DEM", ":16S:GENL", B5,
      "// I598_2026010500002.fin",
      "{1:F01VSDDEMXXAXXX0000000001}{2:I598VSDCCP68XXXXN}{4:",
      ":20:2026010500002", ":12:911", ":77E:MARGHOLD", ":16R:GENL", ":23G:NEWM", ":98A::PREP//20260105",
      ":70E::SPRO//20260106", "20260105", "VSDDEMXX.CM", "500000000", "1", "DA NOP DU KI QUY", ":16S:GENL", B5,
      "// O910_2026010500003.fin",
      inHead("910"), ":20:2026010500003", ":21:2026010500003", ":25:VSDDEMXX.CM", ":32A:260105VND500000000,", ":52A:VSDDEMXX", ":72:MARGDEPO//VSDDEMXX", B5,
      "// O900_2026010500004.fin",
      inHead("900"), ":20:2026010500004", ":21:2026010500004", ":25:VSDDEMXX.CM", ":32A:260105VND100000000,", ":52A:VSDDEMXX", ":72:MARGWITH", B5,
      "// O598_2026010500005.fin",
      inHead("598"), ":20:2026010500005", ":12:913", ":77E:MARGBAL", ":16R:GENL", ":23G:NEWM", ":98A::PREP//20260105", ":32A:260105VND400000000,",
      ":52A:VSDCCP68", ":59:VSDDEMXX", ":16S:GENL", B5,
    ].join("\n"),
    files: [
      {
        name: "VSDDEMXX-2026010500001-.csv",
        text: [
          "MA_TVBT,MA_NHLKTT,SO_TK,NVKQ_T1,NVKQ_T,TONG_NVKQ",
          "DEM01,BANK01,VSDDEMXX.CM.DEM,200000000,150000000,350000000",
          "DEM01,BANK01,VSDDEMXX.PM.DEM,100000000,50000000,150000000",
        ].join("\n"),
      },
    ],
  });

  return { chain, broken, diff, marginCsv };
})();
