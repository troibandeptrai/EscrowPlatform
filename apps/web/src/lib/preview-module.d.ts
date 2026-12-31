declare module "nguoitrunggian-preview" {
  export const SampleProfile: typeof import("../features/bank/SampleProfile").SampleProfile;
  export const PreviewFinish: typeof import("../features/room/PreviewFinish").PreviewFinish;
  export const PreviewReceipt: typeof import("../features/room/PreviewFinish").PreviewReceipt;
  export const Reports: typeof import("../features/admin/Reports").Reports;
  export const ROOM_SAMPLE: typeof import("./preview-data").ROOM_SAMPLE;
}
