// Bond (VSDSVN01) demo files, hand-written from the catalog bodies; fake member VSDDEMXX, accounts DEM…, bond DEMB2601.
const BondSamples = (() => {
  const B5 = "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}";
  const IN = "{1:F01VSDSVN01AXXX0001000001}{2:O{MT}1015260102VSDDEMXXAXXX00010000012601021016N}{4:";
  const OUT = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXN}{4:";
  const inHead = mt => IN.replace("{MT}", mt);

  const mt518 = [inHead("518"), ":16R:GENL", ":20C::SEME//VSD0000000010", ":23G:NEWM", ":22F::TRTR//TRAD", ":16R:LINK", ":20C::PREV//", ":16S:LINK",
    ":16R:LINK", ":20C::TRRF//DEMB2601-000001", ":16S:LINK", ":16S:GENL", ":16R:CONFDET", ":98C::TRAD//20260102093000.000000", ":98A::SETT//20260105",
    ":90B::DEAL//VND100000", ":19A::SETT//VND1000000000", ":22H::BUSE//BUYI", ":22H::PAYM//APMT", ":16R:CONFPRTY", ":95R::AFFM//VSDSVN01", ":16S:CONFPRTY",
    ":16R:CONFPRTY", ":95R::BUYR//VSDDEMXX", ":16S:CONFPRTY", ":36B::CONF//UNIT/10000", ":35B:/VN/DEMB2601", ":16S:CONFDET", ":16R:SETDET",
    ":22F::SETR//TRAD", ":16R:SETPRTY", ":95P::REAG//VSDDEMXX", ":20C::PROC//DEM0000000101", ":70D::REGI//DEM0000001", ":16S:SETPRTY", ":16S:SETDET", B5];

  const mt598 = [OUT, ":20:DEM0000000005", ":12:222", ":77E:TRADE", ":16R:GENL", ":23G:NEWM", ":16R:LINK", ":20C::PREV//VSD0000000010", ":16S:LINK",
    ":16R:STAT", ":20C::RELA//DEMB2601-000001", ":25D::STAT//CONF", ":16S:STAT", ":16S:GENL", B5];

  const settle = (mt, seme, party) => [inHead(mt), ":16R:GENL", `:20C::SEME//${seme}`, ":23G:NEWM", ":98A::PREP//20260105", ":16R:LINK", ":13A::LINK//518",
    ":20C::RELA//DEMB2601-000001", ":16S:LINK", ":16S:GENL", ":16R:TRADDET", ":98A::ESET//20260105", ":35B:/VN/DEMB2601", ":16S:TRADDET", ":16R:FIAC",
    ":36B::ESTT//UNIT/10000", ":95P::ACOW//VSDDEMXX", ":97A::SAFE//DEM0000001", ":16S:FIAC", ":16R:SETDET", ":22F::SETR//TRAD", ":22F::STCO//NPAR",
    ":16R:SETPRTY", ":95P::PSET//VSDSVN01", ":16S:SETPRTY", ":16R:SETPRTY", `:95P::${party}//VSDDEMXX`, ":97A::SAFE//DEM0000002", ":16S:SETPRTY", ":16S:SETDET", B5];

  const ack = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}";

  // 518 trade confirmation → member confirms (598.222) → gateway ACK with echo → settlement 544 (buyer) / 546 (seller).
  const chain = () => [
    "// O518-trade-confirmation.fin", ...mt518,
    "// 1767320100000.fin", ...mt598,
    "// 1767320100000.fin.ack", ack + mt598[0], ...mt598.slice(1),
    "// O544-receive-against-payment.fin", ...settle("544", "VSD0000000011", "DEAG"),
    "// O546-deliver-against-payment.fin", ...settle("546", "VSD0000000012", "REAG"),
  ].join("\n");

  // Block 1 too short, 16R/16S mismatch, stray "?" telex, NAK with echo, a Carbon message pasted into the Bond tab, and a MT518 with business-rule errors.
  const broken = () => [
    "// 1767320200000.fin",
    "{1:F01VSDDEMXX}{2:I598VSDSVN01XXXN}{4:", ":20:DEM0000000006", ":12:222", ":77E:TRADE", ":16R:GENL", ":23G:NEWM", ":16R:LINK",
    ":20C::PREV//VSD0000000010", ":16S:STAT", ":16S:GENL", B5,
    "// 1767320300000.fin.nak",
    "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:16:00}{451:1}{405:[T32] DEMO FORMAT ERROR}}" + OUT, ":20:DEM0000000007", ":12:222", ":77E:TRADE",
    ":16R:GENL", ":23G:NEWM", ":16R:STAT", ":20C::RELA//DEMB2601-000002", ":25D::STAT//CONF", ":70D::REAS//DEMO ?ZZ? NOTE", ":16S:STAT", ":16S:GENL", B5,
    "// carbon-account.fin",
    "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN03XXXN}{4:", ":20:DEM0000000102", ":12:301", ":77E:NORMAL", ":16R:GENL", ":23G:NEWM",
    ":22H::ACCT//AOPN", ":16S:GENL", B5,
    "// O518-business-rule-errors.fin",
    inHead("518"), ":16R:GENL", ":20C::SEME//VSD0000000099", ":23G:NEWM", ":22F::TRTR//TRAD", ":16R:LINK", ":20C::PREV//", ":16S:LINK",
    ":16R:LINK", ":20C::TRRF//DEMB2601-000099", ":16S:LINK", ":16S:GENL", ":16R:CONFDET", ":98C::TRAD//20260105093000.000000", ":98A::SETT//20260102",
    ":90B::DEAL//VND100000", ":19A::SETT//VND999000000", ":22H::BUSE//BUYI", ":22H::PAYM//APMT", ":16R:CONFPRTY", ":95R::AFFM//VSDSVN01", ":16S:CONFPRTY",
    ":16R:CONFPRTY", ":95R::BUYR//VSDDEMXX", ":16S:CONFPRTY", ":36B::CONF//UNIT/10000", ":35B:ISIN VN000DEMB269", ":16S:CONFDET", ":16R:SETDET",
    ":22F::SETR//TRAD", ":16R:SETPRTY", ":95P::REAG//VSDDEMXX", ":20C::PROC//DEM0000000199", ":70D::REGI//DEM0000001", ":16S:SETPRTY", ":16S:SETDET", B5,
  ].join("\n");

  // Sent MT598.222 vs VSD echo (I + MIR dialect, different session/ISN and CHK) — turning on "Ignore technical fields" yields 0 diffs.
  const diff = () => ({
    a: mt598.join("\n"),
    b: [
      "{1:F01VSDDEMXXASTP0002000310}{2:I5981015260102VSDDEMXXASTP00010002052601021016N}{4:",
      ...mt598.slice(1, -1),
      "-}{5:{MAC:11111111}{CHK:ABCDEF123456}{TNG:}}",
    ].join("\n"),
  });

  const mismatch = () => chain().replace(":36B::ESTT//UNIT/10000", ":36B::ESTT//UNIT/5000");

  return { chain, broken, mismatch, diff };
})();
