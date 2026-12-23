// Carbon (VSDSVN03) demo files, hand-written from the catalog bodies; fake member VSDDEMXX, accounts DEM…, credit DEMC2601.
const CarbonSamples = (() => {
  const B5 = "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}";
  const IN = "{1:F01VSDSVN03AXXX0001000001}{2:O{MT}1015260102VSDDEMXXAXXX00010000012601021016N}{4:";
  const OUT = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN03XXXN}{4:";
  const inHead = mt => IN.replace("{MT}", mt);

  const mt301 = [OUT, ":20:DEM0000000102", ":12:301", ":77E:NORMAL", ":16R:GENL", ":23G:NEWM", ":22H::ACCT//AOPN", ":98A::PREP//20260102", ":16S:GENL",
    ":16R:REGDET", ":97A::SAFE//DEM0000001", ":95Q::INVE//DEMO ORGANISATION", ":95S::ALTE//VISD/CORP/VN/0000000001", ":98A::ISSU//20200101",
    ":94G::ISSU//DEMO ISSUING AUTHORITY", ":94G::EMAI//demo(at)example.com", ":94G::PHON//0900000000", ":94G::ADDR//1 DEMO STREET",
    ":70E::ADTX//DEM0000001", "TYPE//DOMCORP", ":22F::TPTY//EMIT", ":22F::ACTP//QUOT", ":16S:REGDET", B5];

  const mt518 = [inHead("518"), ":16R:GENL", ":20C::SEME//VSD0000000110", ":23G:NEWM", ":22F::TRTP//TRAD", ":16R:LINK", ":20C::PREV//", ":16S:LINK",
    ":16R:LINK", ":20C::TRRF//DEMC2601-000001", ":16S:LINK", ":16S:GENL", ":16R:CONFDET", ":98C::TRAD//20260102093000.000000", ":98A::SETT//20260105",
    ":90B::DEAL//ACTU/VND100000", ":19A::SETT//VND1000000", ":22H::BUSE//BUYI", ":22H::PAYM//APMT", ":16R:CONFPRTY", ":95R::AFFM//VSDSVN03", ":16S:CONFPRTY",
    ":16R:CONFPRTY", ":95R::BUYR//VSDDEMXX", ":16S:CONFPRTY", ":36B::SETT//UNIT/10", ":35B:/VN/DEMC2601", ":16S:CONFDET", ":16R:SETDET", ":22F::SETR//TRAD",
    ":16R:SETPRTY", ":95P::REAG//VSDDEMXX", ":20C::PROC//DEM0000000201", ":70D::REGI//DEM0000001", ":16S:SETPRTY", ":16S:SETDET", B5];

  const mt544 = [inHead("544"), ":16R:GENL", ":20C::SEME//VSD0000000111", ":23G:NEWM", ":98A::PREP//20260105", ":16R:LINK", ":13A::LINK//518",
    ":20C::RELA//DEMC2601-000001", ":16S:LINK", ":16S:GENL", ":16R:TRADDET", ":98A::SETT//20260105", ":35B:/VN/DEMC2601", ":16S:TRADDET", ":16R:FIAC",
    ":36B::SETT//UNIT/10", ":95P::ACOW//VSDDEMXX", ":97A::SAFE//DEM0000001", ":16S:FIAC", ":16R:SETDET", ":22F::SETR//TRAD", ":22F::STCO//NPAR",
    ":16R:SETPRTY", ":95P::PSET//VSDSVN03", ":16S:SETPRTY", ":16R:SETPRTY", ":95P::DEAG//VSDDEMXX", ":97A::SAFE//DEM0000002", ":16S:SETPRTY", ":16S:SETDET", B5];

  const ack = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}";

  // Account opening (598.301) → gateway ACK with echo → trade confirmation 518 → settlement 544.
  const chain = () => [
    "// 1767320100000.fin", ...mt301,
    "// 1767320100000.fin.ack", ack + mt301[0], ...mt301.slice(1),
    "// O518-trade-confirmation.fin", ...mt518,
    "// O544-receive-against-payment.fin", ...mt544,
  ].join("\n");

  // Raw "@" and Unicode instead of telex, empty qualifier value, unclosed sequence, block 4 without "-}", a Bond message in the Carbon tab, and a MT544 with wrong party side / bad ISIN.
  const broken = () => [
    "// 1767320200000.fin",
    OUT, ":20:DEM0000000103", ":12:301", ":77E:NORMAL", ":16R:GENL", ":23G:NEWM", ":22H::ACCT//AOPN", ":98A::PREP//", ":16S:GENL", ":16R:REGDET",
    ":97A::SAFE//DEM0000003", ":95Q::INVE//DEMO ÉCOLE", ":94G::EMAI//demo@example.com", ":94G::ADDR//2 DEMO ?AW? ROAD", B5,
    "// O518-unterminated.fin",
    inHead("518"), ":16R:GENL", ":20C::SEME//VSD0000000120", ":23G:NEWM", ":16R:LINK", ":20C::TRRF//DEMC2601-000002", ":16S:LINK",
    "{5:{MAC:00000000}{CHK:000000000000}{TNG:}}",
    "// bond-trade.fin",
    "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXN}{4:", ":20:DEM0000000008", ":12:222", ":77E:TRADE", ":16R:GENL", ":23G:NEWM", ":16S:GENL", B5,
    "// O544-wrong-party-side.fin",
    inHead("544"), ":16R:GENL", ":20C::SEME//VSD0000000199", ":23G:NEWM", ":98A::PREP//20260105", ":16R:LINK", ":13A::LINK//518",
    ":20C::RELA//DEMC2601-000001", ":16S:LINK", ":16S:GENL", ":16R:TRADDET", ":98A::SETT//20260105", ":35B:ISIN VN000DEMC269", ":16S:TRADDET", ":16R:FIAC",
    ":36B::SETT//UNIT/10", ":95P::ACOW//VSDDEMXX", ":97A::SAFE//DEM0000001", ":16S:FIAC", ":16R:SETDET", ":22F::SETR//TRAD", ":22F::STCO//NPAR",
    ":16R:SETPRTY", ":95P::PSET//VSDSVN03", ":16S:SETPRTY", ":16R:SETPRTY", ":95P::REAG//VSDDEMXX", ":97A::SAFE//DEM0000002", ":16S:SETPRTY", ":16S:SETDET", B5,
  ].join("\n");

  // Original MT518 vs corrected MT518 (swapped dates inside CONFDET, updated deal price / settlement amount, extra 20C::PREV value).
  const diff = () => ({
    a: mt518.join("\n"),
    b: [
      "{1:F01VSDSVN03AXXX0001000002}{2:O5181020260102VSDDEMXXAXXX00010000022601021021N}{4:",
      ":16R:GENL", ":20C::SEME//VSD0000000119", ":23G:NEWM", ":22F::TRTP//TRAD", ":16R:LINK", ":20C::PREV//VSD0000000110", ":16S:LINK",
      ":16R:LINK", ":20C::TRRF//DEMC2601-000001", ":16S:LINK", ":16S:GENL", ":16R:CONFDET", ":98A::SETT//20260105", ":98C::TRAD//20260102093000.000000",
      ":90B::DEAL//ACTU/VND120000", ":19A::SETT//VND1200000", ":22H::BUSE//BUYI", ":22H::PAYM//APMT", ":16R:CONFPRTY", ":95R::AFFM//VSDSVN03", ":16S:CONFPRTY",
      ":16R:CONFPRTY", ":95R::BUYR//VSDDEMXX", ":16S:CONFPRTY", ":36B::SETT//UNIT/10", ":35B:/VN/DEMC2601", ":16S:CONFDET", ":16R:SETDET", ":22F::SETR//TRAD",
      ":16R:SETPRTY", ":95P::REAG//VSDDEMXX", ":20C::PROC//DEM0000000201", ":70D::REGI//DEM0000001", ":16S:SETPRTY", ":16S:SETDET", B5,
    ].join("\n"),
  });

  return { chain, broken, diff };
})();
