// Shared SWIFT field dictionary of the 3 VSD dialects — line: key|format|meaning VI|meaning EN[|CODE=vi~en;…]; key = tag or tag::QUAL, lookup falls back to the tag.
const FinFormats = (() => {
  const FIELDS = `20|16x|Số tham chiếu của bên gửi (duy nhất theo bên gửi)|Sender's transaction reference (unique per sender)
21|16x|Số tham chiếu liên quan|Related reference
12|3!n|Mã điện con của MT598|MT598 sub-message type
77E|73*35x|Chế độ nghiệp vụ / tham số của MT598|MT598 business mode / parameters|NORMAL=Tài khoản thông thường~Normal account;MODE=Điều chỉnh~Modification;TRADE=Kết quả giao dịch~Trade result;CASH=Phân bổ tiền~Cash allocation;ERRTRADE=KQGD không hợp lệ~Invalid trade;ISIN=Mã mới~New code;DLST=Huỷ đăng ký mã~Delisting;BALANCE=Số dư~Balance;CAINFO=Thực hiện quyền~Corporate action;OBLINOTICE=Thông báo nghĩa vụ ký quỹ~Margin obligation notice;OBLIADJUST=Điều chỉnh nghĩa vụ ký quỹ~Margin obligation adjustment;MARGBAL=Số dư ký quỹ~Margin balance;FEENOTICE=Giá dịch vụ bù trừ~Clearing fee notice;MARGHOLD=Xác nhận ký quỹ~Margin confirmation;CASHHOLD=Xác nhận thanh toán~Payment confirmation;SETL=Phân bổ thanh toán~Settlement allocation;CCP.CASH=Tiền CCP~CCP cash
77E::PROC|:4!c//73*35x|Chế độ nghiệp vụ (dạng có qualifier)|Processing mode (qualified form)|TRADE=Kết quả giao dịch~Trade result;ERRTRADE=KQGD không hợp lệ~Invalid trade
77E::CASH|:4!c//73*35x|Chế độ phân bổ tiền (dạng có qualifier)|Cash allocation mode (qualified form)
23G|4!c[/4!c]|Chức năng điện|Function of the message|NEWM=Điện mới~New;CANC=Huỷ~Cancel;REPL=Thay thế~Replace;INST=Chỉ thị / từ chối~Instruction;DUPL=Gửi lại~Duplicate;REJT=Từ chối (dialect CCP)~Reject (CCP dialect);MREE=Thông báo nghĩa vụ (dialect CCP)~Obligation notice (CCP dialect);ADDB=Bổ sung~Additional business;WITH=Rút đợt quyền~Withdrawal;RMDR=Nhắc~Reminder;CAST=Trạng thái huỷ đợt quyền~Cancellation status;EVST=Trạng thái đợt quyền~Event status
23B|4!c|Mã nghiệp vụ ngân hàng|Bank operation code|CRED=Chuyển khoản ghi có~Credit transfer
20C|:4!c//16x|Số tham chiếu có qualifier|Qualified reference
20C::SEME|:4!c//16x|Số tham chiếu của điện (bên gửi)|Sender's message reference
20C::PREV|:4!c//16x|Số tham chiếu điện trước (điện bị huỷ/sửa hoặc đang trả lời)|Previous message reference
20C::RELA|:4!c//16x|Số tham chiếu điện liên quan|Related message reference
20C::TRRF|:4!c//16x|Mã khớp lệnh tại Sở / mã giao dịch VSD|Trade (matching) reference
20C::PROC|:4!c//16x|Số hiệu lệnh của bên thanh toán|Processing (order) reference
20C::STAT|:4!c//16x|Số hiệu báo cáo / kết quả được xác nhận|Status (report) reference
20C::PCTI|:4!c//16x|Tham chiếu lưu ký chứng khoán chờ giao dịch|Pending-trading custody reference
20C::CORP|:4!c//16x|Mã đợt thực hiện quyền|Corporate action reference
13A::LINK|:4!c//3!c|MT của điện gốc được liên kết|MT of the linked message
13A::CAON|:4!c//3!c|Số thứ tự lựa chọn quyền|Corporate action option number
13B::STAT|:4!c//30x|Mã báo cáo cần tra xuất|Requested report code
12A::CLAS|:4!c//4!c/1!n|Phân loại chứng khoán|Instrument classification|NORM=Thông thường~Normal;PEND=Chờ giao dịch~Pending trading
17B::DFLT|:4!c//1!a|Lựa chọn mặc định|Default option flag
22H::ACCT|:4!c//4!c|Thao tác tài khoản|Account process instruction|AOPN=Mở / đăng ký tài khoản~Open / register account;AOPE=Mở tài khoản duyệt tức thời~Open account (instant approval);ACLS=Đóng / huỷ đăng ký tài khoản~Close / deregister account;TBAC=Chuyển toàn bộ và đóng tài khoản~Transfer balance and close;TWAC=Chuyển toàn bộ không đóng tài khoản~Transfer without closing;MODE=Điều chỉnh~Modify
22H::BUSE|:4!c//4!c|Chiều mua / bán|Buy / sell indicator|BUYI=Mua~Buy;SELL=Bán~Sell;CROF=Khớp chéo~Cross
22H::PAYM|:4!c//4!c|Hình thức thanh toán|Payment indicator|APMT=Có thanh toán tiền~Against payment;FREE=Không thanh toán tiền~Free of payment
22H::REDE|:4!c//4!c|Chiều giao / nhận|Receive / deliver indicator|RECE=Nhận~Receive;DELI=Giao~Deliver
22F|:4!c//4!c|Chỉ báo|Indicator
22F::TRTR|:4!c//4!c|Loại giao dịch|Trade transaction type|TRAD=Giao dịch~Trade
22F::TRTP|:4!c//4!c|Loại giao dịch (qualifier spec Carbon)|Trade transaction type (Carbon spec qualifier)|TRAD=Giao dịch~Trade
22F::SETR|:4!c//4!c|Loại thanh toán|Settlement transaction type|TRAD=Thanh toán giao dịch~Trade;COLO=Phong toả~Collateral;TBAC=Chuyển toàn bộ và đóng tài khoản~Transfer balance and close;TWAC=Chuyển toàn bộ không đóng tài khoản~Transfer without closing
22F::STCO|:4!c//4!c|Điều kiện thanh toán|Settlement condition|NPAR=Thanh toán toàn bộ~No partial;PHYS=Lưu ký / rút (hạch toán vật chất)~Physical;DLWM=Chuyển khoản không đối ứng~Delivery without matching
22F::TPTY|:4!c//4!c|Loại hình chủ thể Carbon|Carbon participant type|EMIT=Cơ sở phát thải~Emitter;PROJ=Chủ dự án tín chỉ~Credit project owner;ORGA=Tổ chức / cá nhân khác~Other organisation
22F::ACTP|:4!c//4!c|Loại tài khoản Carbon|Carbon account type|QUOT=Hạn ngạch~Quota;CRDT=Tín chỉ~Credit
22F::CAEV|:4!c//4!c|Loại sự kiện quyền|Corporate action event|MEET=Hội nghị trái chủ thường niên~Annual bondholder meeting;XMET=Hội nghị trái chủ bất thường~Extraordinary meeting;DVCA=Trả trái tức bằng tiền~Cash distribution;DVSE=Trả trái tức bằng trái phiếu~Bond distribution;CONV=Hoán đổi chứng khoán~Conversion;BPUT=Bán lại trái phiếu~Put redemption;INTR=Thanh toán lãi trái phiếu~Interest payment
22F::CAOP|:4!c//4!c|Loại lựa chọn quyền|Corporate action option|CASH=Nhận tiền~Cash;SECU=Nhận chứng khoán~Securities
25D|:4!c//4!c|Trạng thái|Status
25D::STAT|:4!c//4!c|Trạng thái xác nhận|Confirmation status|CONF=Xác nhận~Confirmed;REJT=Từ chối~Rejected
25D::IPRC|:4!c//4!c|Trạng thái xử lý yêu cầu|Instruction processing status|PACK=Đồng ý~Accepted;ACPT=Đồng ý~Accepted;REJT=Từ chối~Rejected;STIN=Tổ chức phát hành đã xác nhận~Issuer confirmed;PEND=Đang xử lý~Pending
25D::EPRC|:4!c//4!c|Trạng thái đợt quyền|Event processing status|COMP=Đã hoàn thành~Complete;PEND=Chưa hoàn thành~Pending
25D::PROC|:4!c//4!c|Trạng thái thông tin quyền|Corporate action processing status|COMP=Đã đủ thông tin~Complete;PREU=Sơ bộ~Preliminary
24B::REJT|:4!c//4!c|Mã lý do từ chối|Reject reason code|NARR=Lý do ghi bằng chữ~Narrative reason
98A|:4!c//8!n|Ngày (YYYYMMDD)|Date (YYYYMMDD)
98A::PREP|:4!c//8!n|Ngày tạo điện|Preparation date
98A::SETT|:4!c//8!n|Ngày thanh toán / hạch toán|Settlement / posting date
98A::ESET|:4!c//8!n|Ngày hạch toán thực tế|Effective settlement date
98A::ISSU|:4!c//8!n|Ngày cấp giấy tờ|Document issue date
98A::MATU|:4!c//8!n|Ngày kết thúc (NĐT chuyên nghiệp / chiến lược)|End date (professional / strategic investor)
98A::FRDT|:4!c//8!n|Từ ngày|From date
98A::TODT|:4!c//8!n|Đến ngày|To date
98A::RDTE|:4!c//8!n|Ngày chốt quyền|Record date
98C::TRAD|:4!c//8!n6!n|Thời điểm khớp lệnh|Trade date-time
90B::DEAL|:4!c//4!c/3!a15d|Giá khớp|Deal price
19A::SETT|:4!c//[N]3!a15d|Giá trị thanh toán|Settlement amount
36B|:4!c//4!c/15d|Số lượng|Quantity
36B::CONF|:4!c//4!c/15d|Khối lượng khớp|Confirmed quantity
36B::SETT|:4!c//4!c/15d|Khối lượng thanh toán / lưu ký|Settlement quantity
36B::ESTT|:4!c//4!c/15d|Khối lượng đã hạch toán|Effectively settled quantity
35B|[ISIN1!e12!c][/2!a/32x]|Mã chứng khoán / hạn ngạch / tín chỉ|Security / quota / credit identifier
97A|:4!c//35x|Tài khoản|Account
97A::SAFE|:4!c//35x|Tài khoản lưu ký / giao dịch của nhà đầu tư|Safekeeping account
97A::OWND|:4!c//35x|Tài khoản của chủ sở hữu|Owned account
95P|:4!c//4!a2!a2!c[3!c]|BIC bên liên quan|Party BIC
95P::ACOW|:4!c//4!a2!a2!c[3!c]|BIC thành viên quản lý tài khoản|Account owner BIC
95P::PSET|:4!c//4!a2!a2!c[3!c]|Nơi thanh toán (BIC VSD)|Place of settlement (VSD BIC)
95P::DEAG|:4!c//4!a2!a2!c[3!c]|BIC bên giao|Delivering agent BIC
95P::REAG|:4!c//4!a2!a2!c[3!c]|BIC bên nhận|Receiving agent BIC
95C::PSET|:4!c//2!a|Nơi thanh toán (mã quốc gia)|Place of settlement (country)
95Q::INVE|:4!c//4*35x|Tên nhà đầu tư|Investor name
95R|:4!c//34x|Bên liên quan (mã riêng)|Party (proprietary code)
95R::AFFM|:4!c//34x|Bên xác nhận (VSD)|Affirming party (VSD)
95R::BUYR|:4!c//34x|Thành viên bên mua|Buyer
95R::SELL|:4!c//34x|Thành viên bên bán|Seller
95R::ITYP|:4!c//34x|Tiêu chí nhà đầu tư chuyên nghiệp|Professional investor criterion
95S::ALTE|:4!c/[8c]/4!c/2!a/30x|Giấy tờ định danh: VISD/loại/quốc gia/số|Alternate ID: VISD/type/country/number
94G|:4!c//2*35x|Thông tin liên hệ|Contact details
94G::ISSU|:4!c//2*35x|Nơi cấp giấy tờ|Place of issue
94G::EMAI|:4!c//2*35x|Email (ký tự @ ghi là (at))|E-mail (@ written as (at))
94G::PHON|:4!c//2*35x|Số điện thoại|Phone
94G::ADDR|:4!c//2*35x|Địa chỉ|Address
94D::CITY|:4!c//[2!a]/35x|Thành phố|City
94C::NATO|:4!c//2!a|Quốc tịch|Nationality
70E|:4!c//10*35x|Diễn giải|Narrative
70E::ADTX|:4!c//10*35x|Thông tin bổ sung|Additional text
70E::SPRO|:4!c//10*35x|Thông tin xử lý (nhiều dòng theo quy ước)|Special processing (multi-line)
70E::TPRO|:4!c//10*35x|Ghi chú / lý do của KQGD|Trade processing narrative
70E::REGI|:4!c//4*35x|Thông tin đăng ký bổ sung|Registration narrative
70E::FIAN|:4!c//10*35x|Tên đầy đủ sản phẩm|Financial instrument name
70D|:4!c//6*35x|Diễn giải|Narrative
70D::REGI|:4!c//6*35x|Số tài khoản / loại nhà đầu tư|Investor account / registration
70D::REAS|:4!c//6*35x|Lý do|Reason
70D::DENC|:4!c//6*35x|Ghi chú ký gửi|Deposit narrative
93A::FROM|:4!c//4!c|Loại số dư chuyển đi|From balance|AVAL=Giao dịch~Available;PLED=Phong toả~Pledged;BLOK=Tạm giữ~Blocked;RSTR=Tạm ngừng~Restricted
93A::TOBA|:4!c//4!c|Loại số dư chuyển đến|To balance|AVAL=Giao dịch~Available;PLED=Phong toả~Pledged;BLOK=Tạm giữ~Blocked;RSTR=Tạm ngừng~Restricted
25|35x|Tài khoản (BIC.LOẠI)|Account (BIC.TYPE)
32A|6!n3!a15d|Ngày giá trị, loại tiền, số tiền|Value date, currency, amount
32B|3!a15d|Loại tiền, số tiền|Currency, amount
50K|4*35x|Tài khoản chuyển (BIC.LOẠI)|Ordering account (BIC.TYPE)
59|4*35x|Tài khoản nhận (BIC[.LOẠI[.X]])|Beneficiary account (BIC[.TYPE[.X]])
52A|4!a2!a2!c[3!c]|BIC bên gửi lệnh|Ordering institution BIC
72|6*35x|Mã nghiệp vụ và thông tin người gửi|Business code and sender information|MARGDEPO=Nộp tiền ký quỹ~Margin deposit;SETLDEPO=Nộp tiền thanh toán~Settlement deposit;SETLTRNF=Điều chuyển thanh toán~Settlement transfer;MARGWITH=Rút ký quỹ~Margin withdrawal;MARGCLOS=Tất toán ký quỹ~Margin closing
70|4*35x|Mã nghiệp vụ chuyển tiền|Remittance business code|MARGWITH=Rút ký quỹ~Margin withdrawal;SETLTRNF=Điều chuyển thanh toán~Settlement transfer
71A|3!a|Bên chịu phí|Details of charges|BEN=Bên nhận chịu~Beneficiary;OUR=Bên gửi chịu~Ordering party;SHA=Chia sẻ~Shared
177|8!n 8x|Thời điểm ACK/NAK|ACK/NAK date-time
451|1!n|Kết quả tiếp nhận|Accept / reject flag|0=ACK — đã tiếp nhận~ACK — accepted;1=NAK — bị từ chối~NAK — rejected
405|*x|Lý do NAK (mã [Tnn] + mô tả)|NAK reason ([Tnn] code + text)`;

  const SEQS = `GENL|Thông tin chung|General information
LINK|Liên kết|Linkage
REGDET|Chi tiết đăng ký|Registration details
STAT|Trạng thái|Status
REAS|Lý do|Reason
CONFDET|Chi tiết xác nhận|Confirmation details
CONFPRTY|Bên xác nhận|Confirmation party
SETDET|Chi tiết thanh toán|Settlement details
SETPRTY|Bên thanh toán|Settlement party
TRADDET|Chi tiết giao dịch|Trade details
FIA|Thuộc tính chứng khoán|Financial instrument attributes
FIAC|Tài khoản chứng khoán|Financial instrument account
OTHRPRTY|Bên khác|Other parties
SETTRAN|Giao dịch thanh toán|Settlement transaction
INPOSDET|Chi tiết chuyển đổi số dư|Intra-position details
USECU|Chứng khoán cơ sở|Underlying securities
ACCTINFO|Thông tin tài khoản|Account information
CADETL|Chi tiết sự kiện quyền|Corporate action details
CAOPTN|Lựa chọn quyền|Corporate action option
ADDINFO|Thông tin thêm|Additional information`;

  // NAK codes in field 405 (VSD connection spec 20.3, error code table).
  const NAK = `T00|User không có quyền thực hiện báo cáo|User not allowed to run the report
T02|Lỗi không xác định|Unknown error
T31|Dữ liệu bị thiếu hoặc không đúng|Missing or invalid data
T32|Không tìm thấy dữ liệu|Data not found
T33|Dữ liệu nhập vào quá dài|Input data too long
T38|Gửi điện ngoài giờ giao dịch|Message sent outside business hours
T44|Không tìm thấy thành viên|Member not found
T75|Không xác định được nghiệp vụ|Unknown business operation
T83|User chưa được đăng ký|User not registered
T84|User không có quyền thực hiện nghiệp vụ|User not allowed to perform the operation
T98|Mã điện bị trùng|Duplicate message reference
C01|Lỗi hệ thống|System error
C02|Không tìm thấy user trên Core|User not found in Core
C03|Không tìm thấy thông tin tìm kiếm|Search information not found
C04|Không tìm thấy mã tìm kiếm|Search code not found
C05|Lỗi nghiệp vụ|Business error`;

  const qualified = new Set("12A 13A 13B 17B 19A 20C 22F 22H 24B 25D 36B 69A 70C 70D 70E 90A 90B 92A 92D 93A 94C 94D 94G 95C 95P 95Q 95R 95S 97A 98A 98C".split(" "));
  const parseEnum = s => Object.fromEntries((s || "").split(";").filter(Boolean).map(e => {
    const i = e.indexOf("="), [vi, en] = e.slice(i + 1).split("~");
    return [e.slice(0, i), [vi, en]];
  }));
  const rows = text => text.split("\n").map(l => l.split("|"));
  const fields = new Map(rows(FIELDS).map(([key, fmt, vi, en, enums]) => [key, { fmt, mean: [vi, en], enums: parseEnum(enums) }]));
  const seqs = new Map(rows(SEQS).map(([k, vi, en]) => [k, [vi, en]]));
  const naks = new Map(rows(NAK).map(([k, vi, en]) => [k, [vi, en]]));
  const lookup = key => fields.get(key) || fields.get(key.split("::")[0]);

  return {
    qualified, parseEnum,
    fmt: key => lookup(key)?.fmt ?? "",
    mean: key => lookup(key)?.mean ?? null,
    enums: key => fields.get(key)?.enums ?? {},
    has: key => fields.has(key),
    keys: () => [...fields.keys()],
    seq: name => seqs.get(name) ?? null,
    seqNames: () => [...seqs.keys()],
    nak: code => naks.get(code) ?? null,
    nakCodes: () => [...naks.keys()],
  };
})();
