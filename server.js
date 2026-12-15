const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

// The current GitHub repository has index.html, app.js and style.css at its root.
app.get("/", (req, res) => res.sendFile(__dirname + "/index.html"));
app.get("/index.html", (req, res) => res.sendFile(__dirname + "/index.html"));
app.get("/app.js", (req, res) => res.sendFile(__dirname + "/app.js"));
app.get("/style.css", (req, res) => res.sendFile(__dirname + "/style.css"));

const rooms = new Map();
const ranks = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
const suits = ["♠","♥","♣","♦"];
const value = n => n === "A" ? 14 : n === "K" ? 13 : n === "Q" ? 12 : n === "J" ? 11 : Number(n);
function deck() {
  const d=[];
  for(const s of suits) for(const n of ranks) d.push({n,s,v:value(n)});
  for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]];}
  return d;
}
function handValue(c) {
  const v=c.map(x=>x.v).sort((a,b)=>b-a), flush=c.every(x=>x.s===c[0].s);
  const counts={};v.forEach(x=>counts[x]=(counts[x]||0)+1);
  const u=[...new Set(v)];let straight=u.length===3&&u[0]-u[2]===2, high=v[0];
  if(v.join(",")==="14,3,2"){straight=true;high=3;}
  if(Object.values(counts).includes(3))return [6,v[0]];
  if(straight&&flush)return [5,high];
  if(flush)return [4,...v];
  if(straight)return [3,high];
  if(Object.values(counts).includes(2))return [2,Number(Object.keys(counts).find(k=>counts[k]===2)),Number(Object.keys(counts).find(k=>counts[k]===1))];
  return [1,...v];
}
function compare(a,b){const x=handValue(a),y=handValue(b);for(let i=0;i<Math.max(x.length,y.length);i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)-(y[i]||0);return 0;}
function handName(c){return ["","单张","对子","顺子","金花","顺金","豹子"][handValue(c)[0]];}
function findRoom(id){return [...rooms.values()].find(r=>r.players.some(p=>p.id===id));}
function state(r,id){return {code:r.code,players:r.players.map(p=>({id:p.id,name:p.name,chips:p.chips,folded:p.folded,seen:p.seen,isHost:p.id===r.hostId,isTurn:r.started&&r.players[r.turn]?.id===p.id,cards:r.started&&p.id===id&&!p.folded?p.cards:null})),started:r.started,pot:r.pot,currentBet:r.currentBet,minBet:r.minBet,turnId:r.started?r.players[r.turn]?.id:null,message:r.message,round:r.round,hostId:r.hostId};}
function broadcast(r){r.players.forEach(p=>io.to(p.id).emit("state",state(r,p.id)));}
function settle(r,winner,showdown=false){
 if(!winner)return;
 const result={winner:winner.name,pot:r.pot,showdown:showdown?r.players.filter(p=>!p.folded).map(p=>({name:p.name,cards:p.cards,hand:handName(p.cards)})):[]};
 winner.chips+=r.pot;r.message=`${winner.name} 获胜，赢得 ${r.pot} 筹码！`;r.started=false;r.pot=0;r.currentBet=0;
 r.players.forEach(p=>{p.folded=false;p.seen=false;p.cards=null;p.putIn=0;});r.round++;
 broadcast(r);r.players.forEach(p=>io.to(p.id).emit("result",result));
}
function next(r){
 const alive=r.players.filter(p=>!p.folded);if(alive.length<=1){settle(r,alive[0]);return;}
 for(let k=1;k<=r.players.length;k++){const i=(r.turn+k)%r.players.length;if(!r.players[i].folded){r.turn=i;return;}}
}
function start(r){
 const d=deck();r.started=true;r.pot=0;r.currentBet=10;r.minBet=10;r.message="新一局开始，轮到玩家行动。";
 r.players.forEach(p=>{if(p.chips<100)p.chips=1000;p.cards=[d.pop(),d.pop(),d.pop()];p.folded=false;p.seen=false;p.putIn=10;p.chips-=10;r.pot+=10;});
 r.turn=0;broadcast(r);
}
function add(r,s,n,cb){r.players.push({id:s.id,name:String(n||"玩家").trim().slice(0,12)||"玩家",chips:1000,cards:null,folded:false,seen:false,putIn:0});s.join(r.code);r.message="玩家加入了房间";cb?.({ok:true,code:r.code});broadcast(r);}
io.on("connection",s=>{
 s.on("create",({name},cb)=>{let code;do{code=String(Math.floor(100000+Math.random()*900000));}while(rooms.has(code));const r={code,players:[],hostId:s.id,started:false,pot:0,currentBet:0,minBet:10,turn:0,message:"等待朋友加入",round:1};rooms.set(code,r);add(r,s,name,cb);});
 s.on("join",({code,name},cb)=>{const r=rooms.get(String(code||"").trim());if(!r)return cb?.({error:"房间不存在，请检查房间号。"});if(r.started)return cb?.({error:"本局已经开始，暂时不能加入。"});if(r.players.length>=6)return cb?.({error:"房间已满，最多 6 人。"});add(r,s,name,cb);});
 s.on("start",()=>{const r=findRoom(s.id);if(r&&r.hostId===s.id&&!r.started&&r.players.length>=2)start(r);});
 s.on("action",({type})=>{const r=findRoom(s.id);if(!r||!r.started)return;const p=r.players.find(x=>x.id===s.id);if(!p||r.players[r.turn]?.id!==s.id||p.folded)return;
 if(type==="see"){p.seen=true;r.message=p.name+" 看了牌。";}
 else if(type==="fold"){p.folded=true;r.message=p.name+" 弃牌。";}
 else if(type==="call"||type==="raise"){const mult=p.seen?2:1,target=type==="raise"?r.currentBet+Math.max(10,r.minBet):r.currentBet,due=Math.max(0,(target-p.putIn)*mult);if(due>p.chips)return s.emit("notice","筹码不足，无法完成下注。");p.chips-=due;p.putIn+=due/mult;r.pot+=due;if(type==="raise"){r.currentBet=p.putIn;r.message=p.name+" 加注。";}else r.message=p.name+" 跟注。";}
 else if(type==="show"){const alive=r.players.filter(x=>!x.folded);if(alive.length!==2)return s.emit("notice","只剩两名玩家时才能比牌。");const other=alive.find(x=>x.id!==p.id);settle(r,compare(p.cards,other.cards)>=0?p:other,true);return;}
 next(r);broadcast(r);
 });
 s.on("disconnect",()=>{const r=findRoom(s.id);if(!r)return;r.players=r.players.filter(p=>p.id!==s.id);if(!r.players.length){rooms.delete(r.code);return;}if(r.hostId===s.id)r.hostId=r.players[0].id;if(r.started&&r.players.filter(p=>!p.folded).length<=1)settle(r,r.players.find(p=>!p.folded));else{r.message="有玩家离开了房间。";broadcast(r);}});
});
server.listen(PORT,()=>console.log("Zhajinhua server listening on "+PORT));
