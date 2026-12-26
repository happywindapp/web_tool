// English issue strings for Phase 02 (cross-field business rules and ISIN / LEI check digits).
I18n.add({
  "Ngày thanh toán :98A::SETT: ({sett}) nhỏ hơn ngày giao dịch ({trad})": "Settlement date :98A::SETT: ({sett}) is earlier than trade date ({trad})",
  "Giá trị :19A::SETT: ({amt}) lệch với :90B::DEAL: × :36B: ({calc}) hơn 1 {ccy}": "Settlement amount :19A::SETT: ({amt}) differs from :90B::DEAL: × :36B: ({calc}) by more than 1 {ccy}",
  "Tiền tệ của :{key}: ({ccy}) khác với :{otherKey}: ({otherCcy}) trong cùng điện": "Currency of :{key}: ({ccy}) differs from :{otherKey}: ({otherCcy}) in the same message",
  "MT{mt} phải có bên {want} trong sequence SETPRTY": "MT{mt} requires {want} in sequence SETPRTY",
  "Mã ISIN {code} trong :35B: sai chữ số kiểm tra (ISO 6166)": "ISIN {code} in :35B: has an invalid check digit (ISO 6166)",
  "Mã LEI {code} trong :{key}: sai mã kiểm tra mod-97 (ISO 17442)": "LEI {code} in :{key}: fails the mod-97 check (ISO 17442)",
  "Ngày thanh toán :{key}: ({date}) rơi vào cuối tuần": "Settlement date :{key}: ({date}) falls on a weekend",
  "Ngày thanh toán :{key}: ({date}) rơi vào ngày nghỉ sàn": "Settlement date :{key}: ({date}) falls on an exchange holiday",
});
