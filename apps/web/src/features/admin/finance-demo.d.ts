declare module "*/admin-demo/finance.js" {
  type Entry = {id:string; room:string; date:string; type:string; status:string; stage:string; ledger:number; collected:number|null};
  const finance: {
    report(from:string,to:string): {
      start:number|null; end:number|null; incoming:number; outgoing:number;
      extra:number; short:number; issues:number; rows:Entry[];
      fees:{paid:number; pending:number; assessed:number};
      daily:{day:string; incoming:number; outgoing:number}[];
    };
    labels:Record<string,string>; types:Record<string,string>; stages:Record<string,string>;
    csv(rows:Entry[]):string;
    feeCsv(rows:Entry[]):string;
  };
  export default finance;
}
