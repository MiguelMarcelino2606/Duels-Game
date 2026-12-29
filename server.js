const http=require('http'),fs=require('fs'),{WebSocketServer}=require('ws');
const MAPS=[
 {nome:'Pátio',chao:0x6b7a5a,ceu:0x9fc4e8,caixas:[[-6,-3,3,3],[6,3,3,3],[0,0,2,6]]},
 {nome:'Fornalha',chao:0x4a3b39,ceu:0x2b1d2e,caixas:[[0,-6,8,2],[0,6,8,2],[-7,0,2,4],[7,0,2,4]]}];
let db={};try{db=JSON.parse(fs.readFileSync('ranking.json'))}catch{}
const TREINO={nome:'Treino',chao:0x3f6b73,ceu:0xbfe3ff,caixas:[[-9,4,2,2],[9,4,2,2],[0,9,6,1]]};
const salas=new Map();let fila=null,filaC=null;
const temporada=()=>{const d=new Date();return Math.max(1,(d.getFullYear()-2027)*12+d.getMonth()+1)};
const divisao=e=>['Bronze','Prata','Ouro','Platina','Diamante','Mestre'][Math.max(0,Math.min(5,Math.floor((e-900)/150)))];
function virar(p){const t=temporada();p.temp??=t;p.hist??=[];p.premios??=[];p.jogos??=0;
 if(p.temp<t){if(p.jogos)p.premios.push(`Temporada ${p.temp}: ${divisao(p.elo)}`);p.elo=Math.round((p.elo+1000)/2);p.temp=t;p.jogos=0}}
const send=(ws,m)=>ws.readyState===1&&ws.send(JSON.stringify(m));
const top=()=>Object.values(db).map(p=>(virar(p),p)).filter(p=>p.v+p.d>0).sort((a,b)=>b.elo-a.elo).slice(0,100).map(({nome,elo,v,d})=>({nome,elo,v,d}));
const bloqueado=(m,x,z,r=0)=>Math.abs(x)>14||Math.abs(z)>14||m.caixas.some(([cx,cz,w,d])=>Math.abs(x-cx)<w/2+r&&Math.abs(z-cz)<d/2+r);

function iniciar(a,b,casual){
 if(a===fila||b===fila)fila=null;if(a===filaC||b===filaC)filaC=null;
 const v={votando:true,casual,p:[a,b],votos:[null,null]};
 v.fechar=()=>{clearTimeout(v.timer);const e=v.votos.filter(x=>x!==null);comecarDuelo(a,b,MAPS[e.length?e[Math.random()*e.length|0]:Math.random()*MAPS.length|0],casual)};
 v.timer=setTimeout(v.fechar,10000);[a,b].forEach(w=>{w.sala=v;w.quer=false;w.rival=null;send(w,{t:'voto',mapas:MAPS})});
}
function comecarDuelo(a,b,mapa,casual){
 const s={mapa,casual,p:[a,b],fim:Date.now()+90000};emDuelo.set(a.id,s);emDuelo.set(b.id,s);
 [a,b].forEach((w,i)=>{w.sala=s;w.quer=false;w.rival=null;w.st={x:0,z:i?12:-12,yaw:i?Math.PI:0,hp:100,arma:'faca',f:0,s:0,cd:0,atk:0};
  send(w,{t:'inicio',eu:i,mapa,nomes:[db[a.id].nome,db[b.id].nome],anims:[db[a.id].anim,db[b.id].anim],skins:[db[a.id].skin,db[b.id].skin]})});
 s.loop=setInterval(()=>tick(s),33);
}
const emDuelo=new Map();
function cair(w){const s=w.sala,i=s.p.indexOf(w),outro=s.p[1-i];
 if(s.pausa)return;
 if(s.usou?.[i])return terminar(s,1-i);
 (s.usou??=[])[i]=true;clearInterval(s.loop);s.pausa={i,resto:s.fim-Date.now()};let seg=15;
 s.loop=setInterval(()=>{if(--seg<0)terminar(s,outro.readyState===1?1-i:null);else send(outro,{t:'pausa',seg})},1000);
}
function voltar(ws,s,i){const velho=s.p[i];clearInterval(s.loop);velho.sala=null;
 ws.sala=s;ws.st=velho.st;ws.st.f=ws.st.s=0;s.p[i]=ws;s.fim=Date.now()+s.pausa.resto;s.pausa=null;emDuelo.set(ws.id,s);
 const[a,b]=s.p.map(w=>db[w.id]);
 send(ws,{t:'inicio',eu:i,mapa:s.mapa,yaw:ws.st.yaw,nomes:[a.nome,b.nome],anims:[a.anim,b.anim],skins:[a.skin,b.skin]});
 s.loop=setInterval(()=>tick(s),33);
}
const online=new Map(),porPub=pub=>Object.values(db).find(p=>p.pub===pub),salvar=()=>fs.writeFileSync('ranking.json',JSON.stringify(db));
function amigos(ws){const eu=db[ws.id],info=pub=>{const p=porPub(pub);return{pub,nome:p.nome,elo:p.elo,on:online.has(pub)}};send(ws,{t:'amigos',lista:eu.amigos.map(info),pedidos:eu.pedidos.map(info)})}
const avisar=pub=>{const w=online.get(pub);if(w)amigos(w)};
function social(ws,m){const eu=db[ws.id],p=porPub(m.pub),o=online.get(m.pub),amigo=eu.amigos.includes(m.pub),sem=(l,x)=>l.filter(y=>y!==x);
 if(m.t==='buscar'){const q=String(m.q||'').trim().toLowerCase();return send(ws,{t:'busca',lista:q?Object.values(db).filter(x=>x.pub&&x!==eu&&x.nome.toLowerCase().includes(q)).slice(0,10).map(({pub,nome,elo})=>({pub,nome,elo})):[]})}
 if(!p||p===eu)return;
 if(m.t==='pedir'){if(!amigo&&!p.pedidos.includes(eu.pub))p.pedidos.push(eu.pub);send(ws,{t:'aviso',msg:'Solicitação enviada'})}
 else if(m.t==='responder'){if(!eu.pedidos.includes(m.pub))return;eu.pedidos=sem(eu.pedidos,m.pub);p.pedidos=sem(p.pedidos,eu.pub);if(m.ok&&!amigo){eu.amigos.push(m.pub);p.amigos.push(eu.pub)}}
 else if(m.t==='remover'){eu.amigos=sem(eu.amigos,m.pub);p.amigos=sem(p.amigos,eu.pub)}
 else if(m.t==='convidar'){if(!amigo||!o||o.sala)return send(ws,{t:'aviso',msg:'Amigo offline ou em partida'});ws.convidou=m.pub;send(o,{t:'convite',pub:eu.pub,nome:eu.nome});return send(ws,{t:'aviso',msg:'Convite enviado'})}
 else return;
 salvar();amigos(ws);avisar(m.pub);
}
function treinar(w){
 const bot={readyState:0},s={mapa:TREINO,p:[w,bot],fim:Infinity,treino:true};
 s.p.forEach((o,i)=>{o.sala=s;o.st={x:0,z:i?2:-8,yaw:i?Math.PI:0,hp:100,arma:'faca',f:0,s:0,cd:0,atk:0}});
 send(w,{t:'inicio',eu:0,mapa:TREINO,nomes:['Você','Alvo'],treino:true});s.loop=setInterval(()=>tick(s),33);
}
function sairTreino(w){clearInterval(w.sala.loop);w.sala=null}
function terminar(s,venc){
 clearInterval(s.loop);s.p.forEach(w=>emDuelo.delete(w.id));
 const [a,b]=s.p.map(w=>db[w.id]);virar(a);virar(b);
 const res=venc===null?0.5:venc===0?1:0;
 const delta=s.casual?0:Math.round(32*(res-1/(1+10**((b.elo-a.elo)/400))));
 a.elo+=delta;b.elo-=delta;
 if(!s.casual){a.jogos++;b.jogos++}
 if(venc!==null&&!s.casual){const p=[a,b];p[venc].v++;p[1-venc].d++}
 [a,b].forEach((p,i)=>p.hist=[{adv:[b,a][i].nome,res:venc===null?'Empate':venc===i?'Vitória':'Derrota',delta:i?-delta:delta,casual:!!s.casual,data:Date.now()},...p.hist].slice(0,10));
 fs.writeFileSync('ranking.json',JSON.stringify(db));
 const dano=[0,1].map(i=>Math.min(100,100-s.p[1-i].st.hp));
 s.p.forEach((w,i)=>{w.sala=null;w.rival=s.p[1-i];w.casual=s.casual;send(w,{t:'fim',casual:!!s.casual,eu:i,venc,nomes:[a.nome,b.nome],dano,golpes:s.p.map(o=>o.st.atk),delta:i?-delta:delta,res:venc===null?'empate':venc===i?'vitoria':'derrota',perfil:db[w.id],top:top()})});
}
function tick(s){
 s.p.forEach(w=>{const p=w.st;let dx=Math.sin(p.yaw)*p.f-Math.cos(p.yaw)*p.s,dz=Math.cos(p.yaw)*p.f+Math.sin(p.yaw)*p.s;
  const n=Math.max(1,Math.hypot(dx,dz));dx*=.22/n;dz*=.22/n;
  if(!bloqueado(s.mapa,p.x+dx,p.z,.5))p.x+=dx;
  if(!bloqueado(s.mapa,p.x,p.z+dz,.5))p.z+=dz;});
 const [a,b]=s.p.map(w=>w.st);
 if(s.treino){if(b.hp<=0)b.hp=100}else if(a.hp<=0||b.hp<=0)return terminar(s,a.hp<=0&&b.hp<=0?null:a.hp<=0?1:0);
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
const wss=new WebSocketServer({server,maxPayload:1024});
setInterval(()=>wss.clients.forEach(w=>{if(w.mudo)return w.terminate();w.mudo=true;w.ping()}),5000);
wss.on('connection',ws=>{
 ws.on('error',()=>{});ws.on('pong',()=>ws.mudo=false);
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}if(!m)return;
  if(m.t==='oi'){if(ws.sala||typeof m.id!=='string'||!/^[a-z0-9-]{8,40}$/.test(m.id))return;ws.id=m.id;
   const nome=String(m.nome||'Jogador').slice(0,16);db[m.id]??={nome,elo:1000,v:0,d:0};db[m.id].nome=nome;db[m.id].skin=[0,1].map(i=>[0,1,2,3].includes(m.skin?.[i])?m.skin[i]:0);db[m.id].anim=['padrao','ninja','zumbi','gingado','levitacao'].includes(m.anim)?m.anim:'padrao';
   const eu=db[m.id];virar(eu);eu.pub??=Math.random().toString(36).slice(2,10);eu.amigos??=[];eu.pedidos??=[];online.set(eu.pub,ws);salvar();
   send(ws,{t:'perfil',perfil:eu,top:top()});amigos(ws);eu.amigos.forEach(avisar);
   const s=emDuelo.get(m.id);if(s){const i=s.p.findIndex(w=>w.id===m.id);if(!s.pausa&&m.volta)cair(s.p[i]);if(s.pausa?.i===i&&emDuelo.has(m.id))voltar(ws,s,i)}return}
  if(!ws.id)return;
  if(ws.sala?.votando){const v=ws.sala;if(m.t==='voto'&&MAPS[m.mapa]){v.votos[v.p.indexOf(ws)]=m.mapa;if(v.votos.every(x=>x!==null))v.fechar()}return}
  if(ws.sala?.pausa)return;
  if(ws.sala){const p=ws.st;
   if(m.t==='sair'&&ws.sala.treino)return sairTreino(ws);
   if(m.t==='in'){p.f=Math.max(-1,Math.min(1,+m.f||0));p.s=Math.max(-1,Math.min(1,+m.s||0));p.yaw=+m.yaw||0}
   if(m.t==='pular'&&!(Date.now()<p.pulo)){p.pulo=Date.now()+600;p.pulos=(p.pulos||0)+1}
   if(m.t==='trocar')p.arma=p.arma==='faca'?'pistola':'faca';
   if(m.t==='atirar'){p.arma='pistola';atacar(ws)}
   if(m.t==='atacar')atacar(ws);
   return}
  const livre=o=>o&&o!==ws&&o.readyState===1&&!o.sala&&o.id!==ws.id;
  if(m.t==='treino'){if(fila===ws)fila=null;return treinar(ws)}
  if(m.t==='revanche'){const o=ws.rival;if(!o||o.readyState!==1||o.sala||o.rival!==ws)return send(ws,{t:'aviso',msg:'O adversário não está mais disponível'});
   ws.quer=true;if(o.quer)iniciar(o,ws,ws.casual);else{send(ws,{t:'aviso',msg:'Esperando o adversário aceitar…'});send(o,{t:'aviso',msg:'Seu adversário quer revanche!'})}return}
  if(['buscar','pedir','responder','remover','convidar'].includes(m.t))return social(ws,m);
  if(m.t==='aceitar'){const o=online.get(m.pub);if(livre(o)&&o.convidou===db[ws.id].pub){o.convidou=null;if(fila===o||fila===ws)fila=null;iniciar(o,ws)}else send(ws,{t:'aviso',msg:'Convite expirado'});return}
  if(m.t==='casual'){if(fila===ws)fila=null;if(livre(filaC))iniciar(filaC,ws,true);else{filaC=ws;send(ws,{t:'aviso',msg:'Procurando adversário (casual)…'})}return}
  if(['fila','criar','treino'].includes(m.t)&&filaC===ws)filaC=null;
  if(m.t==='treino'){if(fila===ws)fila=null;return treinar(ws)}
  if(m.t==='fila'){if(livre(fila)){const o=fila;fila=null;iniciar(o,ws)}else{fila=ws;send(ws,{t:'aviso',msg:'Procurando adversário…'})}}
  if(m.t==='criar'){const c=Math.random().toString(36).slice(2,7).toUpperCase();salas.set(c,ws);if(fila===ws)fila=null;send(ws,{t:'sala',codigo:c})}
  if(m.t==='entrar'){const o=salas.get(String(m.codigo).toUpperCase());if(livre(o)){salas.delete(String(m.codigo).toUpperCase());if(fila===o||fila===ws)fila=null;iniciar(o,ws)}else send(ws,{t:'aviso',msg:'Sala não encontrada'})}
 });
 ws.on('close',()=>{if(filaC===ws)filaC=null;const eu=db[ws.id];if(eu&&online.get(eu.pub)===ws){online.delete(eu.pub);eu.amigos.forEach(avisar)}if(fila===ws)fila=null;for(const[c,o]of salas)if(o===ws)salas.delete(c);if(ws.sala?.votando){const v=ws.sala;clearTimeout(v.timer);v.p.forEach(o=>{o.sala=null;if(o!==ws)send(o,{t:'cancelado',msg:'O adversário saiu'})})}else if(ws.sala?.treino)sairTreino(ws);else if(ws.sala)cair(ws)});
});
server.listen(process.env.PORT||3000,()=>console.log('DUELS em http://localhost:'+(process.env.PORT||3000)));
