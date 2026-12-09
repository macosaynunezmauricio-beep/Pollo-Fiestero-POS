'use strict';
const Zones = (() => {
  // Catálogo de colonias por tarifa de envío. Precios en centavos enteros,
  // como todo el dinero en la app. La caja puede agregar colonias locales.
  // La tarifa real es mezcla de distancia y tiempo: por eso los barrios del
  // Centro cuestan $25 aunque estén cerca, y colonias lejanas pero de acceso
  // rápido (Polígono 108, Leandro Valle…) se quedan en $25.
  // Límites de cobertura: al poniente se llega hasta Av. Itzáes y NO se
  // cruza; al sur el límite es Villa Magna del Sur / el Periférico (más allá
  // solo la tarifa manual excepcional de $35); al norte y oriente se corta
  // antes del Periférico (San Pedro Cholul y Cholul quedan fuera).
  const rows = [
    // $15 — anillo cercano
    ['esperanza','Esperanza',15], ['wallis','Wallis',15],
    ['del-carmen','Del Carmen',15], ['lazaro-cardenas','Lázaro Cárdenas',15],
    ['cortes-sarmiento','Cortés Sarmiento',15], ['chuminopolis','Chuminópolis',15],
    ['jardines-de-miraflores','Jardines de Miraflores',15], ['waspa','Waspa',15],
    ['centro-cercano','Centro — cercano',15,'Del local (59 x 61 y 63) a la calle 36, entre las calles 57 y 65'],
    // $20 — anillo siguiente
    ['fraccionamiento-del-parque','Fraccionamiento del Parque',20],
    ['emilio-portes-gil','Emilio Portes Gil',20], ['miraflores','Miraflores',20],
    ['ampliacion-miraflores','Ampliación Miraflores',20], ['industrial','Industrial',20],
    ['centro-intermedio','Centro — intermedio',20,'Pasando la calle 36 hacia el poniente (referencia: 36 x 59 y 61)'],
    ['el-fenix','El Fénix',20], ['madrid','Madrid',20],
    ['trava-quintero','Trava Quintero',20], ['lourdes-industrial','Lourdes Industrial',20],
    ['villa-fontana','Villa Fontana',20],
    // $25 — oriente y sur cercanos, barrios del Centro y accesos rápidos
    ['fidel-velazquez','Fidel Velázquez',25,'Aplica a todas las etapas'], ['fidel-velazquez-2','Fidel Velázquez 2ª Etapa',25],
    ['mejorada','Mejorada (Centro)',25], ['santa-lucia','Santa Lucía (Centro)',25],
    ['san-juan','San Juan (Centro)',25], ['san-cristobal','San Cristóbal (Centro)',25],
    ['maximo-ancona','Máximo Ancona',25], ['melchor-ocampo','Melchor Ocampo',25],
    ['melchor-ocampo-2','Melchor Ocampo II',25], ['felipe-carrillo-puerto','Felipe Carrillo Puerto',25],
    ['pacabtun','Pacabtún',25], ['nueva-pacabtun','Nueva Pacabtún',25],
    ['azcorra','Azcorra',25], ['vicente-solis','Vicente Solís',25],
    ['maria-luisa','María Luisa',25], ['canto','Canto',25],
    ['san-pablo-oriente','San Pablo Oriente',25], ['salvador-alvarado-sur','Salvador Alvarado Sur',25],
    ['cecilio-chi','Cecilio Chi',25], ['salvador-alvarado-oriente','Salvador Alvarado Oriente',25],
    ['los-reyes','Los Reyes',25], ['manuel-avila-camacho','Manuel Ávila Camacho',25],
    ['manuel-avila-camacho-2','Manuel Ávila Camacho II',25], ['mayapan','Mayapán',25],
    ['nueva-mayapan','Nueva Mayapán',25], ['chichen-itza','Chichén Itzá',25],
    ['nueva-chichen-itza','Nueva Chichén Itzá',25], ['amalia-solorzano','Amalia Solórzano',25],
    ['amalia-solorzano-2','Amalia Solórzano II',25], ['bosques-de-oriente','Bosques de Oriente',25],
    ['san-camilo','San Camilo',25], ['morelos-oriente','Morelos Oriente',25],
    ['kukulcan','Kukulcán',25], ['nueva-kukulcan','Nueva Kukulcán',25],
    ['zona-macroplaza','Zona Macroplaza',25,'Sur de Jardines del Norte'],
    ['poligono-108','Polígono 108',25], ['poligono-108-ctm','Polígono 108 CTM',25],
    ['poligono-itzimna','Polígono Itzimná',25],
    ['leandro-valle','Leandro Valle',25], ['emiliano-zapata-oriente','Emiliano Zapata Oriente',25],
    ['las-brisas','Las Brisas',25], ['benito-juarez-oriente','Benito Juárez Oriente',25],
    ['francisco-villa-oriente','Francisco Villa Oriente',25], ['meliton-salazar','Melitón Salazar',25],
    ['dolores-otero','Dolores Otero',25], ['san-jose-vergel','San José Vergel',25],
    ['san-antonio-kaua','San Antonio Kaua',25],
    ['cinco-colonias','Cinco Colonias',25],
    // $30 — bordes de la zona
    ['san-antonio-kaua-2','San Antonio Kaua II',30],
    ['mulchechen','Mulchechén',30,'Solo del lado de Mérida. No se entrega en Kanasín.'],
    ['villa-magna-del-sur','Villa Magna del Sur',30], ['mercedes-barrera','Mercedes Barrera',30],
    ['san-antonio-kaua-3','San Antonio Kaua III',30],
    ['panteon-florido','Zona Panteón Florido / Av. Itzáes',30,'Colonias rumbo al Panteón Florido y Av. Itzáes; no se cruza Itzáes']
  ];
  const defaults = rows.map(([id,name,pesos,note]) => ({id,name,fee:pesos*100,note:note||''}));
  let custom = [];
  const setting='deliveryZones';
  const available=()=>[...defaults,...custom];
  // Tarifas que caja puede aplicar a mano cuando la colonia no está en el
  // catálogo. Los $35 son la excepción fuera de línea (pasando Villa Magna
  // del Sur hasta el Periférico); por eso no son una zona del catálogo.
  const manualFees = [1500,2000,2500,3000,3500];
  // Mismo patrón de búsqueda que la cartera de clientes: ignora acentos.
  const clean = s => String(s??'').trim().replace(/\s+/g,' ');
  const key = s => clean(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const base = s => key(s).replace(/\s*\([^)]*\)\s*$/,'');
  const slugify = s => s.replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  const slug = s => slugify(base(s));
  const reserved = s => /(?:^|-)jardines-del-norte(?:-|$)|(?:^|-)kanasin(?:-|$)|^(?:(?:colonia|fraccionamiento)-)?(?:san-pedro-)?cholul(?:-|$)/.test(slugify(key(s)));
  const sameName=(a,b)=>base(a)===base(b)||key(a)===key(b);
  const standardFee=fee=>Number.isSafeInteger(fee)&&fee>0&&fee<=3000;
  function validEntry(z){
    return !!z&&Object.keys(z).length===3&&typeof z.name==='string'&&z.name===clean(z.name)&&z.name.length>=2&&z.name.length<=100
      &&!/[<>\p{C}]/u.test(z.name)&&!!slug(z.name)&&z.id==='custom-'+slug(z.name)&&standardFee(z.fee);
  }
  function addTo(list,name,fee){
    const z={name:clean(name),id:'custom-'+slug(name),fee};
    if(reserved(z.name))throw new Error('Esa colonia está fuera de cobertura y no se puede guardar.');
    if(!standardFee(fee))throw new Error('Escribe una tarifa mayor a $0 y de hasta $30. Usa la tarifa manual para una excepción.');
    if(!validEntry(z))throw new Error('Escribe un nombre válido para la colonia.');
    if(/^fidel-velazquez(?:-|$)|^mulchechen(?:-|$)/.test(slug(z.name))||
      [...defaults,...list].some(existing=>existing.id===z.id||sameName(existing.name,z.name)||slug(existing.name)===slug(z.name)))
      throw new Error('Esa colonia ya está en el catálogo. Búscala para seleccionarla.');
    if(list.length>=250)throw new Error('Se alcanzó el límite de colonias locales.');
    return [...list,z];
  }
  function validateStored(list){
    if(!Array.isArray(list)||list.length>250)return false;
    try{
      list.reduce((seen,z)=>{
        if(!validEntry(z))throw new Error('Colonia inválida');
        return addTo(seen,z.name,z.fee);
      },[]);
      return true;
    }catch{return false;}
  }
  async function load(){
    const value=await Storage.getSetting(setting);
    custom=validateStored(value)?value:[];
  }
  async function add(name,fee){
    custom=await Storage.updateSetting(setting,value=>addTo(validateStored(value)?value:[],name,fee));
    return custom.at(-1);
  }
  function byId(id) { return available().find(z=>z.id===id)||null; }
  function search(query) {
    const q=key(query).trim();
    const rows=available(), exact=find(query);
    return q?[...new Set([...(exact?[exact]:[]),...rows.filter(z=>key(z.name).includes(q))])]:rows;
  }
  function find(name) {
    const q=key(name).trim();
    if(!q||reserved(name)) return null;
    const rows=available();
    return rows.find(z=>key(z.name)===q) || rows.find(z=>base(z.name)===q)
      || (/^fidel-velazquez(?:-|$)/.test(slug(name))?byId('fidel-velazquez'):null);
  }
  function delivery(zone) {
    return {type:'delivery',zoneId:zone.id,colonia:zone.name,fee:zone.fee};
  }
  function manual(fee,colonia) {
    return {type:'delivery',zoneId:null,colonia:String(colonia||'').trim()||'Otra colonia',fee,manual:true};
  }
  return {get zones(){return available();},manualFees,byId,search,find,delivery,manual,load,add,validateStored,isOutside:reserved};
})();
if (typeof module!=='undefined') module.exports=Zones;
