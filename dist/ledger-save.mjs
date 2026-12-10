// Cargo, credits, objectives, and settlement receipts have one durable boundary.
export const LEDGER_KEY='ashen.mining.v1';
export const SAVE_DENIED='Storage unavailable. Progress was not saved. You can retry.';
export function commitLedger(current,operate,write){
 const before=JSON.stringify(current),draft=JSON.parse(before);
 const message=operate(draft);
 const after=JSON.stringify(draft);
 if(after===before)return {status:'unchanged',ledger:current,message};
 try{write(after)}catch{return {status:'rejected',ledger:current,message:SAVE_DENIED}}
 return {status:'committed',ledger:draft,message};
}
