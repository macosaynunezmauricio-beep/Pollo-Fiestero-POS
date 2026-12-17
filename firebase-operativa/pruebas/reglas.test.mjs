import { test } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment,assertSucceeds,assertFails } from "@firebase/rules-unit-testing";
import { collection,doc,getDoc,getDocs,query,setDoc,where,writeBatch } from "firebase/firestore";

test("canales aislados y producción exige autorización, propiedad y borrado del domicilio",async()=>{
  const env=await initializeTestEnvironment({projectId:"demo-pollo-operativo",firestore:{rules:readFileSync(new URL("../firestore.rules",import.meta.url),"utf8")}});
  const auth=(uid,method)=>env.authenticatedContext(uid,{firebase:{sign_in_provider:method}}).firestore();
  const key="caja-operativa-12345678", mock="caja-piloto-12345678";
  const cash=auth("caja-001","anonymous"), cashOther=auth("caja-002","anonymous"), pilot=auth("caja-003","anonymous");
  const rider=auth("rider-001","password"), stranger=auth("rider-002","password");
  const guest=env.unauthenticatedContext().firestore();
  const active={folio:"0051",estado:"preparando",revision:1,creadoMs:1797392000000,cobrarCentavos:20000,riderUid:"rider-001",cajaUid:"caja-001",colonia:"Zona ficticia",direccion:"Calle ficticia",referencias:"Cruce ficticio"};
  const blank={...active,estado:"entregado",revision:2,colonia:"",direccion:"",referencias:""};
  const testOrder={folio:"0051",estado:"preparando",revision:1,creadoMs:1797392000000,cobrarCentavos:20000,riderUid:"rider-001",colonia:"Colonia de prueba",direccion:"Domicilio ficticio · no entregar",referencias:"Caja piloto · pedido simulado"};
  try{
    await env.withSecurityRulesDisabled(async ctx=>{
      for(const id of ["caja-001","caja-002"])await setDoc(doc(ctx.firestore(),"cajasOperativas",id),{enabled:true,riderUid:"rider-001"});
      await setDoc(doc(ctx.firestore(),"cajaPiloto","caja-003"),{riderUid:"rider-001"});
      await setDoc(doc(ctx.firestore(),"repartidoresOperativos","rider-001"),{enabled:true});
    });
    const ref=c=>doc(c,"repartoOperativo",key);
    await assertFails(setDoc(ref(pilot),active));
    await assertFails(setDoc(ref(cashOther),active));
    await assertFails(setDoc(doc(cash,"repartoOperativo",mock),active));
    await assertFails(setDoc(doc(cash,"reparto",mock),testOrder));
    await assertSucceeds(setDoc(doc(pilot,"reparto",mock),testOrder));
    await assertFails(setDoc(ref(cash),{...active,telefono:"No permitido"}));
    const dispatch=c=>doc(c,"repartoOperativo","caja-operativa-pendiente123");
    const contact="\nTeléfono de entrega · 9990000001";
    await assertSucceeds(setDoc(dispatch(cash),{...active,direccion:"Dirección pendiente · Espera a Caja"+contact}));
    await assertSucceeds(getDoc(dispatch(rider)));
    await assertFails(getDoc(dispatch(stranger)));
    await assertSucceeds(setDoc(dispatch(cash),{...active,revision:2,direccion:"Listo en cocina · Dirección pendiente"+contact}));
    await assertSucceeds(setDoc(dispatch(cash),{...active,revision:3,estado:"listo",direccion:active.direccion+contact}));
    await assertFails(setDoc(dispatch(cash),{...blank,revision:4,direccion:contact}));
    await assertSucceeds(setDoc(dispatch(cash),{...blank,revision:4,estado:"anulado"}));
    await assertFails(getDoc(dispatch(rider)));
    await assertSucceeds(setDoc(ref(cash),active));
    await assertFails(getDoc(ref(guest)));
    await assertFails(getDoc(ref(cashOther)));
    await assertFails(getDoc(ref(stranger)));
    await assertSucceeds(getDoc(ref(rider)));
    await assertSucceeds(getDocs(query(collection(rider,"repartoOperativo"),
      where("riderUid","==","rider-001"),where("estado","in",["preparando","listo"]))));
    await assertFails(setDoc(ref(rider),blank));
    await assertFails(setDoc(ref(cash),{...blank,direccion:active.direccion}));
    await assertFails(setDoc(ref(cash),{...active,estado:"listo"}));
    const delivery=writeBatch(cash);
    delivery.set(ref(cash),blank);
    delivery.set(doc(cash,"resumenOperativo","rider-001","entregas",key),{folio:"0051",dia:"2026-12-15",entregadoMs:1797392600000,comisionCentavos:2000,porCobrarCentavos:20000});
    await assertSucceeds(delivery.commit());
    await assertFails(getDoc(ref(rider)));
    await assertSucceeds(getDoc(doc(rider,"resumenOperativo","rider-001","entregas",key)));
    await assertFails(getDoc(doc(stranger,"resumenOperativo","rider-001","entregas",key)));
    await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"cajasOperativas","caja-001"),{enabled:false,riderUid:"rider-001"}));
    await assertFails(setDoc(ref(cash),{...blank,revision:3}));
  }finally{await env.cleanup();}
});
