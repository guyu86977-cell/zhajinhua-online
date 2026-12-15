const socket=io();
const $=id=>document.getElementById(id);
let roomState=null, roomCode=null, myId=null;
socket.on("connect",()=>myId=socket.id);
function toast(t){$("toast").textContent=t;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",2400)}
function name(){return $("name").value.trim()||"玩家"}
function enter(data){if(data.error){$("lobbyMsg").textContent=data.error;return}roomCode=data.code;$("lobby").classList.add("hidden");$("game").classList.remove("hidden");$("roomCode").textContent=roomCode;toast("已进入房间，邀请朋友加入吧！")}
$("create").onclick=()=>{ $("lobbyMsg").textContent="";socket.emit("create",{name:name()},enter)};
$("join").onclick=()=>{ $("lobbyMsg").textContent="";socket.emit("join",{name:name(),code:$("code").value},enter)};
$("copy").onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);toast("房间号已复制："+roomCode)}catch(e){toast("房间号："+roomCode)}};
$("start").onclick=()=>socket.emit("start");
$("see").onclick=()=>socket.emit("action",{type:"see"});
$("call").onclick=()=>socket.emit("action",{type:"call"});
$("raise").onclick=()=>socket.emit("action",{type:"raise"});
$("fold").onclick=()=>socket.emit("action",{type:"fold"});
$("show").onclick=()=>socket.emit("action",{type:"show"});
$("leave").onclick=()=>location.reload();
socket.on("notice",toast);
socket.on("result",r=>{let extra=r.showdown?.map(x=>`${x.name}：${x.hand}`).join("；");toast(`${r.winner} 获胜，赢得 ${r.pot} 筹码${extra?"。"+extra:""}`)});
socket.on("state",s=>{roomState=s;render()});
function cardHTML(c){const red=c.s==="♥"||c.s==="♦";return `<div class="card ${red?"red":""}"><span>${c.n}</span><span class="suit">${c.s}</span></div>`}
function render(){
 const s=roomState;if(!s)return;
 $("pot").textContent=s.pot;$("message").textContent=s.message||"";
 $("players").innerHTML=s.players.map(p=>`<div class="player ${p.isTurn?"turn":""} ${p.id===myId?"me":""}"><span class="pname">${esc(p.name)}${p.id===myId?"（我）":""}</span><small>${p.chips} 筹码</small><div class="flag">${p.folded?"已弃牌":p.seen?"已看牌":s.started?"闷牌":p.isHost?"房主":"等待中"}</div></div>`).join("");
 const me=s.players.find(p=>p.id===myId);
 $("myCards").innerHTML=me?.cards?me.cards.map(cardHTML).join(""):'<span class="muted">发牌后，你的手牌会显示在这里</span>';
 const myTurn=s.started&&s.turnId===myId&&!me?.folded;
 $("status").textContent=s.started?(myTurn?"轮到你行动":`等待 ${s.players.find(p=>p.id===s.turnId)?.name||"玩家"} 操作`):"等待房主开始游戏";
 $("controls").classList.toggle("hidden",!s.started);
 ["see","call","raise","fold","show"].forEach(id=>$(id).disabled=!myTurn);
 $("start").classList.toggle("hidden",!(s.hostId===myId&&!s.started&&s.players.length>=2));
 if(s.hostId===myId&&!s.started&&s.players.length<2)$("status").textContent="至少需要 2 名玩家才能开始";
}
function esc(x){return String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
