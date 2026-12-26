const http=require('http'),fs=require('fs'),{WebSocketServer}=require('ws');
const MAPS=[
 {nome:'Pátio',chao:0x6b7a5a,ceu:0x9fc4e8,caixas:[[-6,-3,3,3],[6,3,3,3],[0,0,2,6]]},
 {nome:'Fornalha',chao:0x4a3b39,ceu:0x2b1d2e,caixas:[[0,-6,8,2],[0,6,8,2],[-7,0,2,4],[7,0,2,4]]}];
let db={};try{db=JSON.parse(fs.readFileSync('ranking.json'))}catch{}
const salas=new Map();let fila=null;
const send=(ws,m)=>ws.readyState===1&&ws.send(JSON.stringify(m));
const top=()=>Object.values(db).filter(p=>p.v+p.d>0).sort((a,b)=>b.elo-a.elo).slice(0,100);
const bloqueado=(m,x,z,r=0)=>Math.abs(x)>14||Math.abs(z)>14||m.caixas.some(([cx,cz,w,d])=>Math.abs(x-cx)<w/2+r&&Math.abs(z-cz)<d/2+r);

function iniciar(a,b){
 const mapa=MAPS[Math.random()*MAPS.length|0];
 const s={mapa,p:[a,b],fim:Date.now()+90000};
 [a,b].forEach((w,i)=>{w.sala=s;w.st={x:0,z:i?12:-12,yaw:i?Math.PI:0,hp:100,arma:'faca',f:0,s:0,cd:0,atk:0};
  send(w,{t:'inicio',eu:i,mapa,nomes:[db[a.id].nome,db[b.id].nome]})});
 s.loop=setInterval(()=>tick(s),33);
}
function terminar(s,venc){
 clearInterval(s.loop);
 const [a,b]=s.p.map(w=>db[w.id]);
 const res=venc===null?0.5:venc===0?1:0;
 const delta=Math.round(32*(res-1/(1+10**((b.elo-a.elo)/400))));
 a.elo+=delta;b.elo-=delta;
 if(venc!==null){const p=[a,b];p[venc].v++;p[1-venc].d++}
 fs.writeFileSync('ranking.json',JSON.stringify(db));
 s.p.forEach((w,i)=>{w.sala=null;send(w,{t:'fim',res:venc===null?'empate':venc===i?'vitoria':'derrota',perfil:db[w.id],top:top()})});
}
function tick(s){
 s.p.forEach(w=>{const p=w.st;let dx=Math.sin(p.yaw)*p.f-Math.cos(p.yaw)*p.s,dz=Math.cos(p.yaw)*p.f+Math.sin(p.yaw)*p.s;
  const n=Math.max(1,Math.hypot(dx,dz));dx*=.22/n;dz*=.22/n;
  if(!bloqueado(s.mapa,p.x+dx,p.z,.5))p.x+=dx;
  if(!bloqueado(s.mapa,p.x,p.z+dz,.5))p.z+=dz;});
 const [a,b]=s.p.map(w=>w.st);
 if(a.hp<=0||b.hp<=0)return terminar(s,a.hp<=0&&b.hp<=0?null:a.hp<=0?1:0);
 if(Date.now()>s.fim)return terminar(s,a.hp===b.hp?null:a.hp>b.hp?0:1);
 s.p.forEach(w=>send(w,{t:'estado',j:[a,b],tempo:Math.ceil((s.fim-Date.now())/1000)}));
}
function atacar(w){
 const s=w.sala,p=w.st,o=s.p.find(x=>x!==w).st,now=Date.now();
 if(now<p.cd)return;
 const faca=p.arma==='faca';p.cd=now+(faca?500:700);p.atk++;
 const x=o.x-p.x,z=o.z-p.z,frente=x*Math.sin(p.yaw)+z*Math.cos(p.yaw),lado=Math.abs(x*Math.cos(p.yaw)-z*Math.sin(p.yaw));
 if(frente<=0||lado>(faca?1.2:.7)||(faca&&frente>2.4))return;
 for(let k=1;k<60;k++)if(bloqueado(s.mapa,p.x+x*k/60,p.z+z*k/60))return;
 o.hp-=faca?34:20;
}
const server=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');fs.createReadStream(__dirname+'/index.html').pipe(r)});
new WebSocketServer({server,maxPayload:1024}).on('connection',ws=>{
 ws.on('error',()=>{});
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}if(!m)return;
  if(m.t==='oi'){if(ws.sala||typeof m.id!=='string'||!/^[a-z0-9-]{8,40}$/.test(m.id))return;ws.id=m.id;
   const nome=String(m.nome||'Jogador').slice(0,16);db[m.id]??={nome,elo:1000,v:0,d:0};db[m.id].nome=nome;
   return send(ws,{t:'perfil',perfil:db[m.id],top:top()})}
  if(!ws.id)return;
  if(ws.sala){const p=ws.st;
   if(m.t==='in'){p.f=Math.max(-1,Math.min(1,+m.f||0));p.s=Math.max(-1,Math.min(1,+m.s||0));p.yaw=+m.yaw||0}
   if(m.t==='trocar')p.arma=p.arma==='faca'?'pistola':'faca';
   if(m.t==='atirar'){p.arma='pistola';atacar(ws)}
   if(m.t==='atacar')atacar(ws);
   return}
  const livre=o=>o&&o!==ws&&o.readyState===1&&!o.sala&&o.id!==ws.id;
  if(m.t==='fila'){if(livre(fila)){const o=fila;fila=null;iniciar(o,ws)}else{fila=ws;send(ws,{t:'aviso',msg:'Procurando adversário…'})}}
  if(m.t==='criar'){const c=Math.random().toString(36).slice(2,7).toUpperCase();salas.set(c,ws);if(fila===ws)fila=null;send(ws,{t:'sala',codigo:c})}
  if(m.t==='entrar'){const o=salas.get(String(m.codigo).toUpperCase());if(livre(o)){salas.delete(String(m.codigo).toUpperCase());if(fila===o||fila===ws)fila=null;iniciar(o,ws)}else send(ws,{t:'aviso',msg:'Sala não encontrada'})}
 });
 ws.on('close',()=>{if(fila===ws)fila=null;for(const[c,o]of salas)if(o===ws)salas.delete(c);if(ws.sala)terminar(ws.sala,1-ws.sala.p.indexOf(ws))});
});
server.listen(process.env.PORT||3000,()=>console.log('DUELS em http://localhost:'+(process.env.PORT||3000)));
