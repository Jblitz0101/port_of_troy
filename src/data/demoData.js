export const countries = { NL: 'Nederland', DE: 'Duitsland', BE: 'België' };
export const parks = [
 {id:1,name:'Troy Bosrijk',country:'NL',region:'Limburg',description:'Een rustig verblijf tussen bos en heide.',price:95,capacity:4,tone:'forest'},
 {id:2,name:'Troy Waldsee',country:'DE',region:'Hessen',description:'Ontspannen tussen groene heuvels en water.',price:145,capacity:6,tone:'lake'},
 {id:3,name:'Troy Ardennen',country:'BE',region:'Ardennen',description:'Samen buiten zijn in een groene omgeving.',price:110,capacity:4,tone:'hills'}
];
export const types=['Huisje','Villa','Luxe villa','Bungalow','Tent'];
export const extras=[{id:'breakfast',name:'Ontbijtpakket',price:25},{id:'towels',name:'Extra handdoeken',price:12},{id:'welcome',name:'Welkomstpakket',price:20}];
export const services=[{id:'butler',name:'Butlers',description:'Persoonlijke ondersteuning tijdens je verblijf.'},{id:'wellness',name:'Wellness',description:'Even helemaal tot rust komen.'},{id:'restaurant',name:'Restaurants',description:'Samen genieten aan tafel.'},{id:'activity',name:'Activiteiten',description:'Ontdek het park en de omgeving.'},{id:'medical',name:'Zorg',description:'Hier komt de medische contactinformatie per park. Dit is geen werkende medische hulpfunctie.'},{id:'extra',name:'Extra services',description:'Een persoonlijk extraatje voor je vakantie.'}];
export const money = value => new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(value);
export function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return '';const d=new Date(value+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value?value:'';}
export function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
