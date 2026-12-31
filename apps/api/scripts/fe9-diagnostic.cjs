"use strict";
// Disposable Nest runner only. No request data, SQL, error messages or full paths.
function diagnostic(error) {
  const output = [];
  for (let e=error, i=0; e && i<5; e=e.cause, i++) {
    const kind = ["RangeError","TypeError","ReferenceError","DrizzleQueryError","SyntaxError"].includes(e.name) ? e.name : "Error";
    const code = typeof e.code==="string" && /^[A-Z0-9]{5}$/.test(e.code) ? " SQLSTATE="+e.code : "";
    const frame = String(e.stack||"").split("\n").filter(line=>/^\s+at /.test(line))
      .map(line=>line.match(/(admin-security\.controller|session\.guard|admin-policy|soc|cookie[\\/]index|response)\.js:\d+:\d+/)?.[0]).find(Boolean);
    output.push(kind+code+(frame?" "+frame:""));
  }
  return "FE9 diagnostic "+output.join(" <- ");
}
function install(app) {
  const {BaseExceptionFilter}=require("@nestjs/core");
  class DiagnosticFilter extends BaseExceptionFilter {
    catch(error,host) {
      if(typeof error?.getStatus!=="function" || error.getStatus()>=500)
        console.error(diagnostic(error));
      return super.catch(error,host);
    }
  }
  app.useGlobalFilters(new DiagnosticFilter(app.getHttpAdapter()));
}
module.exports={diagnostic,install};
