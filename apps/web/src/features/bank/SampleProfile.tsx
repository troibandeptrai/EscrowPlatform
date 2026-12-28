import { ROOM_SAMPLE } from "@/lib/preview-data";

export function SampleProfile({buyer,code,change}:{
  buyer:boolean; code:string; change:(value:typeof ROOM_SAMPLE)=>void;
}) {
  return <label className="stack">
    <strong>{buyer ? "Tài khoản hoàn tiền của người mua" : "Tài khoản nhận của người bán"}</strong>
    <select className="input" aria-label="Tài khoản mẫu" value={code}
      onChange={e=>change(e.target.value==="DEMO2" ? {...ROOM_SAMPLE,bankCode:"DEMO2",
        bankName:"Demo B",accountNumber:"0000000002",accountHolderName:"DU LIEU MAU B"} : ROOM_SAMPLE)}>
      <option value="DEMO">Demo · 0000000000 · DU LIEU MAU</option>
      <option value="DEMO2">Demo B · 0000000002 · DU LIEU MAU B</option>
    </select>
    <small>Chỉ chọn dữ liệu giả lập cho phòng này.</small>
  </label>;
}
