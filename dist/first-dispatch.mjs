import {capacity} from './mining.mjs';
import {createMarketManifest} from './market-manifest.mjs';

export const DISPATCH=Object.freeze({destination:1,resource:1,units:4,unitPrice:19});
const {destination,resource,units,unitPrice}=DISPATCH;
export function dispatchState(ledger){
 const contract=ledger.firstDispatch;
 if(!contract)return 'new';
 const receipt=ledger.market?.receipts?.[contract.id];
 if(receipt?.status==='settled'&&receipt.resource===resource&&receipt.units===units&&receipt.world===destination&&receipt.unitPrice===unitPrice)return 'complete';
 return ledger.market?.active?.id===contract.id?'loaded':'interrupted';
}
export function loadDispatch(ledger){
 const state=dispatchState(ledger);
 if(state==='complete')return {ok:false,message:'First Dispatch is already paid.'};
 if(state==='loaded')return {ok:false,message:'First Dispatch is already loaded.'};
 if(ledger.market?.active)return {ok:false,message:'Finish or cancel your other freight manifest first.'};
 const missing=state==='new'?Math.max(0,units-ledger.ore[resource]):0;
 if(ledger.ore[resource]+missing<units)return {ok:false,message:'Recover four brine ice on Nacre to reload the waybill.'};
 if(ledger.ore.reduce((a,b)=>a+b,0)+missing>capacity(ledger))return {ok:false,message:'Free space in your hold before taking the dispatch.'};
 ledger.ore[resource]+=missing;
 const made=createMarketManifest(ledger,resource,destination,unitPrice,units);
 if(!made.ok){ledger.ore[resource]-=missing;return made;}
 ledger.firstDispatch={id:made.manifest.id};
 return {ok:true,message:'Four brine ice are on the waybill. Deliver to Hearth N-04 for 76 credits.'};
}
