// Fixed public examples from admin-demo. No browser telemetry.
export const days = [
  {day:"12/12",visits:2110,requests:17800},
  {day:"13/12",visits:2490,requests:19300},
  {day:"14/12",visits:2222,requests:18400},
  {day:"15/12",visits:3010,requests:24900},
  {day:"16/12",visits:2750,requests:21800},
  {day:"17/12",visits:2620,requests:20800},
  {day:"18/12",visits:2845,requests:23200},
];
export const rooms = [
  {id:"DEMO-001",kind:"Hoàn tiền",state:"Chờ xử lý",amount:4500000,time:"18/12 · 21:48"},
  {id:"DEMO-002",kind:"Hoàn tất",state:"Đã hoàn tất",amount:6500000,time:"18/12 · 21:31"},
  {id:"DEMO-003",kind:"Hoàn tiền",state:"Cần xem xét",amount:1800000,time:"18/12 · 21:12"},
  {id:"DEMO-004",kind:"Hoàn tất",state:"Chờ xử lý",amount:9000000,time:"18/12 · 20:55"},
  {id:"DEMO-005",kind:"Hoàn tiền",state:"Đã hoàn tất",amount:3000000,time:"18/12 · 20:14"},
  {id:"DEMO-006",kind:"Hoàn tất",state:"Chờ xử lý",amount:7200000,time:"18/12 · 19:42"},
];
export const events = [
  {id:"EV-DEMO-01",time:"21:48:22",kind:"Security",level:"Cảnh báo",source:"192.0.2.xxx",message:"Nhiều lần thử mã phòng không hợp lệ",result:"Giới hạn yêu cầu (giả lập)"},
  {id:"EV-DEMO-02",time:"21:43:10",kind:"Access",level:"Thông tin",source:"198.51.100.xxx",message:"Truy cập trang hướng dẫn",result:"200"},
  {id:"EV-DEMO-03",time:"21:40:05",kind:"Security",level:"Cao",source:"203.0.113.xxx",message:"Truy cập ngoài quyền được mô phỏng",result:"403"},
  {id:"EV-DEMO-04",time:"21:35:20",kind:"Audit",level:"Thông tin",source:"—",message:"Xem hồ sơ DEMO-002",result:"Chỉ đọc"},
  {id:"EV-DEMO-05",time:"21:29:44",kind:"Integrity",level:"Cảnh báo",source:"—",message:"Mẫu dữ liệu kiểm tra không khớp",result:"Từ chối (giả lập)"},
  {id:"EV-DEMO-06",time:"21:23:08",kind:"Application",level:"Thông tin",source:"—",message:"Kiểm tra trạng thái dịch vụ giả lập",result:"OK"},
  {id:"EV-DEMO-07",time:"21:17:09",kind:"Access",level:"Thông tin",source:"192.0.2.xxx",message:"Đọc trang chủ mẫu",result:"200"},
  {id:"EV-DEMO-08",time:"21:05:37",kind:"Database",level:"Thông tin",source:"—",message:"Bài kiểm tra database giả lập",result:"PASS"},
];
export const services = [
  {name:"Web",state:"Mẫu ổn định",value:"42 ms"},
  {name:"API",state:"Mẫu ổn định",value:"78 ms"},
  {name:"PostgreSQL",state:"Mẫu ổn định",value:"12 ms"},
  {name:"Worker",state:"Mẫu chờ",value:"0 công việc"},
];
