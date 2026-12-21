/* ============================================================
   ZW 游艺 · Fortune & Folly layer
   摇签宝箱 / 气势连击 / 今日签 / 功名碑 / 雅集商城 / 押注 / 机缘
   Self-contained; routes coins through crEarn/crSpend (play page)
   or window.zwCoin (desk & home). All state in localStorage.
   ============================================================ */
(function(){
"use strict";
var LSKEY="zw.joy";
function en(){try{
  /* 权威来源：中/EN 单选钮（本帧或同源父帧），其次 class，最后 localStorage */
  var docs=[document];try{if(window.parent&&window.parent!==window&&window.parent.document)docs.push(window.parent.document)}catch(_){}
  for(var di=0;di<docs.length;di++){var rs=docs[di].querySelectorAll('[role="radio"][aria-checked="true"]');
   for(var i=0;i<rs.length;i++){var t=(rs[i].textContent||'').trim();if(t==='EN')return true;if(t==='中')return false}}
  if(document.documentElement.classList.contains("zw-op-en"))return true;
  return localStorage.getItem("zw.lang")==="en";
}catch(e){}return false}
function T(zh,e2){return en()?e2:zh}
function dname(d){return en()?(d.en||d.zh):d.zh}
function ls(k,d){try{var v=localStorage.getItem(LSKEY);var o=v?JSON.parse(v):{};return k==null?o:(o[k]===undefined?d:o[k])}catch(e){return d}}
function lss(k,v){try{var o=ls(null,{});o[k]=v;localStorage.setItem(LSKEY,JSON.stringify(o))}catch(e){}}
function today(){var d=new Date();return d.getFullYear()+"-"+(d.getMonth()+1)+"-"+d.getDate()}
function hash(s){var h=0;for(var i=0;i<s.length;i++){h=(h*31+s.charCodeAt(i))>>>0}return h}
function unl(){try{return localStorage.getItem("zw.vip")==="1"}catch(e){return false}}/* VIP 白名单兑换后永久 ♾️；名单在 index.html 的 ZW_VIP */
function coins(){if(unl())return 999999;
  try{if(typeof CR!=="undefined"&&CR&&typeof CR.bal==="number")return CR.bal}catch(e){}
  try{var w=JSON.parse(localStorage.getItem("zw.wallet")||"null");if(w&&typeof w.bal==="number")return w.bal}catch(e){}
  try{var c=JSON.parse(localStorage.getItem("zw.credits")||"null");if(c&&typeof c.bal==="number")return c.bal}catch(e){}return 0}
function earn(amt,src,note){amt=Math.floor(amt||0);if(amt<=0)return 0;
  try{if(typeof window.crEarn==="function"){var r=window.crEarn(src,amt,note);if(r>0)return r}}catch(e){}
  try{if(typeof window.zwCoin==="function"){window.zwCoin(amt,"wallet",note||src);return amt}}catch(e){}return 0}
function spend(amt,src,note){amt=Math.floor(amt||0);if(amt<=0)return 0;
  if(unl())return amt;
  if(coins()<amt)return 0;
  try{if(typeof window.crSpend==="function"){var r=window.crSpend(src,amt,note);if(r>=amt)return r;if(r>0)return r}}catch(e){}
  try{if(typeof window.zwCoin==="function"){if(coins()<amt)return 0;window.zwCoin(-amt,"wallet",note||src);return amt}}catch(e){}return 0}

/* ---------- stats ---------- */
function stat(){return ls("stat",{})}
function bump(k,n){var s=stat();s[k]=(s[k]||0)+(n||1);lss("stat",s)}
var META={welcome:1,share:1,quest:1,chest:1,tierwin:1,wager:1,ach:1,event:1,gacha:1,shop:1,feedback:1};
var ACTION={typing:1,snake:1,match:1,falling:1,syn:1,chess:1,dialect:1,dict:1,pron:1,listen:1,dialogue:1,lounge:1,goal:1,comp:1,brush:1,speak:1,section:1};
var NORESET={section:1,wallet:1,shop:1,gacha:1,wager:1,quest:1,chest:1,ach:1,event:1,tierwin:1};
/* 雅集类别被动加成：装备对应类别后，对口玩法收益提升 */
var CAT_PERK={brush:{brush:1.3,speak:1.3},paper:{typing:1.2,match:1.2,falling:1.2},sound:{listen:1.3,dict:1.3,pron:1.3}};
function catBonus(src){try{var e=eq();
  for(var c in CAT_PERK){if(e[c]){var d=shopDef(e[c]);if(d&&d.cat===c&&CAT_PERK[c][src])return CAT_PERK[c][src]}}return 1}catch(_){return 1}}
function LSnum(k){try{return parseInt(localStorage.getItem(k)||"0",10)||0}catch(e){return 0}}
function secCount(){try{var p=JSON.parse(localStorage.getItem("zw-progress-local")||"{}"),n=0;
  var bases={single:0,double:2700,triple:5400,quad:8100};
  ["single","double","triple","quad"].forEach(function(t){var base=bases[t]||0;
   for(var ch=0;ch<27;ch++){var ok=true;for(var i=0;i<10;i++){var e=p[base+ch*10+i];if(!e||!e.done){ok=false;break}}if(ok)n++}});return n}catch(e){return 0}}

/* ---------- combo 气势 ---------- */
var combo={n:0,mult:1,last:0,t4:false,t8:false};
function comboSave(){lss("combo",combo)}
function comboLoad(){var c=ls("combo",null);if(c&&typeof c.n==="number")combo=c}
function comboHit(){var now=Date.now();if(now-combo.last>25000){combo.n=0;combo.t4=false;combo.t8=false}combo.last=now;combo.n++;
  var m=1+Math.min(7,Math.floor(combo.n/5));
  if(m>combo.mult){combo.mult=m;var s=stat();if(m>(s.comboMax||0)){s.comboMax=m;lss("stat",s)}}
  comboSave();paintCombo();
  if(combo.mult>=4&&!combo.t4){combo.t4=true;track("combo4")}if(combo.mult>=8&&!combo.t8){combo.t8=true;track("combo8")}}
function comboMiss(){if(combo.n>0||combo.mult>1){combo.n=0;combo.mult=1;combo.t4=false;combo.t8=false;comboSave();paintCombo()}}
function comboMult(){return combo.mult}
var cEl=null;
function paintCombo(){/* 火焰 ×2 徽章已删除 */if(cEl){cEl.remove();cEl=null}}
function ensureComboEl(){/* no-op: do not inject the fire badge */}

/* ---------- wrap crEarn/crSpend for combo ---------- */
function wrapCredits(){try{
  if(typeof window.crEarn==="function"&&!window.crEarn.__zwj){var oe=window.crEarn;
    window.crEarn=function(src,amt,note){if(ACTION[src]&&!META[src]){comboHit();amt=Math.round(amt*comboMult()*catBonus(src))}
      var r=oe(src,amt,note);if(r>0){bump("earn_"+src,r);if(!META[src])bump("earnTot",r)}return r};
    window.crEarn.__zwj=1}
  if(typeof window.crSpend==="function"&&!window.crSpend.__zwj){var os=window.crSpend;
    window.crSpend=function(src,amt,note){if(!NORESET[src])comboMiss();var r=os(src,amt,note);if(r>0)bump("spendTot",r);return r};
    window.crSpend.__zwj=1}
}catch(e){}}

/* ---------- toast / modal helpers ---------- */
function toast(msg,kind){try{
  if(typeof window.zwToast==="function"){window.zwToast(msg,kind);return}
  if(typeof window.toast==="function"){window.toast(msg);return}
}catch(e){}
  var d=document.createElement("div");d.className="zwj-toast";
  d.style.cssText="position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:2147483600;padding:10px 18px;border-radius:12px;background:rgba(24,18,10,.92);color:#f5ead0;font:600 14px/1.4 system-ui;box-shadow:0 8px 30px rgba(0,0,0,.35);animation:zwjTin .3s ease";
  d.textContent=msg;document.body.appendChild(d);setTimeout(function(){d.style.opacity="0";d.style.transition="opacity .4s";setTimeout(function(){d.remove()},400)},2600)}
function overlay(html){var w=document.createElement("div");w.className="zwj-ov";
  w.style.cssText="position:fixed;inset:0;z-index:2300;display:flex;align-items:center;justify-content:center;background:rgba(15,10,5,.55);backdrop-filter:blur(4px);animation:zwjFin .25s ease";
  w.innerHTML='<div class="zwj-card" style="position:relative;width:min(420px,92vw);max-height:86vh;overflow:auto;border-radius:20px;background:linear-gradient(160deg,#fbf5e6,#f1e6cf);color:#3a2d1c;padding:26px 24px;box-shadow:0 24px 80px rgba(0,0,0,.45);font-family:Georgia,\'Songti SC\',serif"></div>';
  w.querySelector(".zwj-card").innerHTML=html;
  w.addEventListener("click",function(e){if(e.target===w)close()});
  function close(){w.remove()}
  w.querySelectorAll("[data-x]").forEach(function(b){b.onclick=close});
  document.body.appendChild(w);return{el:w,close:close}}

/* ---------- 摇签宝箱 ---------- */
var TIERS=[{k:"dixia",w:50,amt:2,nm:"下下签",en2:"Lowest"},{k:"zhong",w:30,amt:6,nm:"中平签",en2:"Fair"},{k:"shang",w:15,amt:15,nm:"上上签",en2:"High"},{k:"zhuang",w:5,amt:50,nm:"状元签",en2:"Top"}];
function drawTier(){var r=Math.random()*100,acc=0;
  for(var i=0;i<TIERS.length;i++){acc+=TIERS[i].w;if(r<acc)return TIERS[i]}return TIERS[0]}
function chest(reason,big){
  /* 若已有摇签/机缘浮层开着，别悄悄丢掉这次奖励：等它关了再补弹（最多等 30 秒） */
  if(document.querySelector(".zwj-ov")){
    var tries=0;
    var iv=setInterval(function(){
      if(!document.querySelector(".zwj-ov")){clearInterval(iv);chest(reason,big);}
      else if(++tries>=30){clearInterval(iv);}
    },1000);
    return null;
  }
  var t=big?{k:"zhuang",w:5,amt:50,nm:"状元签",en2:"Top"}:drawTier();
  var got=earn(t.amt,"chest",T("摇签 · ","Fortune · ")+T(t.nm,t.en2));
  bump("chest_"+t.k,1);bump("chestAny",1);if(t.k==="zhuang")track("jackpot");
  var o=overlay('<div style="text-align:center"><div style="font-size:12px;letter-spacing:.2em;color:#8a6d3b">'+T("问签 · ","ASKING FORTUNE · ")+(reason||T("今日运势","Today"))+'</div>'
   +'<div id="zwjPot" style="font-size:52px;margin:14px 0;transition:transform .5s">🎋</div>'
   +'<div id="zwjStick" style="display:none;font-size:15px;color:#6d5320;margin-bottom:10px"></div>'
   +'<div id="zwjRes" style="min-height:70px"></div></div>');
  var pot=o.el.querySelector("#zwjPot");
  pot.style.animation="zwjShake .55s ease-in-out";
  setTimeout(function(){
    pot.style.display="none";
    var st=o.el.querySelector("#zwjStick");st.style.display="block";
    st.textContent="❖ "+T(t.nm,t.en2)+" ❖";
    var res=o.el.querySelector("#zwjRes");
    res.innerHTML='<div style="font-size:34px;font-weight:800;color:#8f2f1f;animation:zwjPop .5s cubic-bezier(.2,1.4,.4,1)">+'+(got||t.amt)+'</div>'
     +'<div style="font-size:13px;color:#7a5c2e;margin-top:4px">'+T("铜钱 · Coins","Coins")+'</div>'
     +'<button data-x style="margin-top:16px;padding:9px 26px;border:0;border-radius:99px;background:#8f2f1f;color:#f7ecd2;font:700 14px system-ui;cursor:pointer">'+T("收下","Collect")+'</button>';
    var cb=res.querySelector("[data-x]");if(cb)cb.onclick=o.close;
    try{if(window.sKey)window.sKey()}catch(e){}
    try{if(window.Burst&&window.Burst.kick)window.Burst.kick(t.k==="zhuang"?3:1)}catch(e){}
  },620);
  return o}

/* ---------- 今日签 quests (lazy ck) ---------- */
var QUEST_POOL=[
 {id:"sec",   zh:"通关任意一小节",en:"Clear any section",rw:15,ck:function(){return secCount()>=1}},
 {id:"snake", zh:"贪吃蛇最佳 30 分",en:"Snake best 30+",rw:15,ck:function(){return LSnum("zw.snakeBest")>=30}},
 {id:"arc",   zh:"街机最佳 150 分",en:"Arcade best 150+",rw:15,ck:function(){return LSnum("zw.arcadeBest")>=150||LSnum("zw.chalBest")>=150}},
 {id:"earn",  zh:"游戏收益累计 ≥30",en:"Earn ≥30 from games",rw:15,ck:function(){return stat().earnTot>=30}},
 {id:"combo", zh:"达成 ×4 气势连击",en:"Reach ×4 combo",rw:15,ck:function(){return (stat().comboMax||0)>=4}},
 {id:"chest", zh:"摇签 1 次",en:"Draw a fortune stick",rw:10,ck:function(){return (stat().chestAny||0)>=1}},
 {id:"wager", zh:"参与 1 次押注",en:"Place 1 wager",rw:10,ck:function(){return (stat().wager||0)>=1}},
 {id:"rich",  zh:"余额达到 200",en:"Balance reaches 200",rw:20,ck:function(){return coins()>=200}}];
function quests(){var d=today(),q=ls("quests",null);
  if(!q||q.date!==d){var h=hash(d),pool=QUEST_POOL.slice(),out=[];
    for(var i=0;i<3;i++){var j=(h+i*7)%pool.length;out.push(pool.splice(j,1)[0])}
    q={date:d,items:out.map(function(x){return{id:x.id,claimed:false}})};lss("quests",q)}
  return q}
function poor(need){var o=overlay('<div style="text-align:center"><div style="font-size:40px">🪙</div>'
   +'<div style="font-size:19px;font-weight:800;color:#8f2f1f;margin:8px 0 4px">'+T("铜钱不足","Not enough coins")+'</div>'
   +'<div style="font-size:13.5px;color:#7a5c2e;line-height:1.7">'+(need?T("需要 ","Need ")+need+" · ":"")+T("当前 ","Have ")+(unl()?"♾️":coins())+' '+T("铜钱","coins")+'</div>'
   +'<div style="font-size:12.5px;color:#a3803f;margin-top:8px">'+T("通关小节、挑战游戏、完成今日签都能赚铜钱","Clear sections, play games and finish daily sticks to earn coins")+'</div>'
   +'<button data-x style="margin-top:16px;padding:9px 26px;border:0;border-radius:99px;background:#8f2f1f;color:#f7ecd2;font:700 14px system-ui;cursor:pointer">'+T("知道了","Got it")+'</button></div>');return o}
function questDef(id){for(var i=0;i<QUEST_POOL.length;i++)if(QUEST_POOL[i].id===id)return QUEST_POOL[i];return{id:id,rw:10,zh:id,en:id,ck:function(){return false}}}
function qDone(it){try{return questDef(it.id).ck()}catch(e){return false}}
function claimQuest(id){var q=quests(),it=null;q.items.forEach(function(x){if(x.id===id)it=x});
  if(!it||it.claimed||!qDone(it))return;
  it.claimed=true;lss("quests",q);
  var rw=questDef(id).rw;
  earn(rw,"quest",T("今日签 · ","Daily · ")+dname(questDef(id)));
  toast("✂ "+T("签已兑现 +"+rw+" 铜钱","Claimed +"+rw));
  var all=q.items.every(function(x){return x.claimed||x.id===id});
  if(all){var qd=ls("qdays",[]);if(qd[qd.length-1]!==today()){qd.push(today());qd=qd.slice(-30);lss("qdays",qd)}
    if(!ls("qbonus_"+today(),false)){lss("qbonus_"+today(),true);earn(30,"quest",T("满签奖","Full set bonus"));toast("🎋 "+T("满签奖 +30","Full set +30"))}}
  achCheck("quest");paintPanel()}

/* ---------- 功名碑 achievements ---------- */
var ACHS=[
 {id:"first",zh:"初露锋芒",en:"First Steps",rw:20,ck:function(){return (stat().sec||0)>=1||secCount()>=1}},
 {id:"sec10",zh:"十关连过",en:"Ten Sections",rw:50,ck:function(){return secCount()>=10}},
 {id:"sec30",zh:"半卷功成",en:"Thirty Sections",rw:120,ck:function(){return secCount()>=30}},
 {id:"earn500",zh:"小有积蓄",en:"Coin Purse",rw:30,ck:function(){return (stat().earnTot||0)>=500}},
 {id:"earn2000",zh:"腰缠万贯",en:"Small Fortune",rw:100,ck:function(){return (stat().earnTot||0)>=2000}},
 {id:"snake100",zh:"蛇行千里",en:"Snake Charmer",rw:40,ck:function(){return LSnum("zw.snakeBest")>=100}},
 {id:"arc300",zh:"落字如雨",en:"Falling Master",rw:60,ck:function(){return LSnum("zw.arcadeBest")>=300||LSnum("zw.chalBest")>=300}},
 {id:"chessw",zh:"棋逢对手",en:"Checkmate",rw:40,ck:function(){return LSnum("zw.chessWins")>=1}},
 {id:"wagerw",zh:"赌神附体",en:"High Roller",rw:60,ck:function(){return (stat().wagerWin||0)>=1}},
 {id:"combo8",zh:"气势如虹",en:"Unstoppable",rw:50,ck:function(){return (stat().comboMax||0)>=8}},
 {id:"jackpot",zh:"状元及第",en:"Jackpot",rw:80,ck:function(){return (stat().chest_zhuang||0)>=1}},
 {id:"rich300",zh:"家财三百",en:"Well Off",rw:40,ck:function(){return coins()>=300}},
 {id:"rich1000",zh:"富甲一方",en:"Tycoon",rw:150,ck:function(){return coins()>=1000}},
 {id:"quest3",zh:"三日满签",en:"Three-day streak",rw:80,ck:function(){return (ls("qdays",[])||[]).length>=3}},
 {id:"gacha",zh:"开运初试",en:"First Draw",rw:10,ck:function(){return (stat().gacha||0)>=1}},
 {id:"shop5",zh:"雅集藏珍",en:"Collector",rw:60,ck:function(){return (ls("inv",[])||[]).length>=5}}];
function achs(){return ls("ach",{})}
function achCheck(){try{var a=achs(),changed=false;
  ACHS.forEach(function(d){if(!a[d.id]){var ok=false;try{ok=d.ck()}catch(e){}
    if(ok){a[d.id]=Date.now();changed=true;
      earn(d.rw,"ach",T("功名碑 · ","Honors · ")+dname(d));
      setTimeout(function(){toast("🏅 "+T("功名 · ","Honor · ")+dname(d)+" +"+d.rw)},400)}}});
  if(changed)lss("ach",a);paintPanel()}catch(e){}}
function track(ev){try{bump("ev_"+ev,1);achCheck()}catch(e){}}

/* ---------- 雅集 shop ---------- */
var SHOP=[
 {id:"br_lh",cat:"brush",zh:"狼毫笔",en:"Langhao Brush",pr:80},
 {id:"br_yh",cat:"brush",zh:"羊毫笔",en:"Yanghao Brush",pr:80},
 {id:"br_jh",cat:"brush",zh:"兼毫笔",en:"Jianhao Brush",pr:150},
 {id:"br_jh2",cat:"brush",zh:"鸡毫笔",en:"Jihou Brush",pr:300},
 {id:"pp_sm",cat:"paper",zh:"素宣纸",en:"Plain Xuan",pr:0},
 {id:"pp_ym",cat:"paper",zh:"云母纹",en:"Mica Pattern",pr:120},
 {id:"pp_lz",cat:"paper",zh:"蜡染纸",en:"Batik Paper",pr:200},
 {id:"pp_jb",cat:"paper",zh:"金箔笺",en:"Gold-leaf",pr:500},
 {id:"sd_md",cat:"sound",zh:"墨滴音",en:"Ink-drop",pr:100},
 {id:"sd_bz",cat:"sound",zh:"编钟音",en:"Bianzhong",pr:150},
 {id:"sd_gz",cat:"sound",zh:"古筝音",en:"Guzheng",pr:200},
 {id:"sd_yy",cat:"sound",zh:"夜雨音",en:"Night Rain",pr:300},
 {id:"fr_by",cat:"frame",zh:"榜眼框",en:"Bangyan Frame",pr:150},
 {id:"fr_th",cat:"frame",zh:"探花框",en:"Tanhua Frame",pr:300},
 {id:"fr_zy",cat:"frame",zh:"状元框",en:"Zhuangyuan Frame",pr:600},
 {id:"ti_ds",cat:"title",zh:"称号·赌神",en:"Title: High Roller",pr:100},
 {id:"ti_tb",cat:"title",zh:"称号·铁笔",en:"Title: Iron Brush",pr:100},
 {id:"ti_zy",cat:"title",zh:"称号·状元",en:"Title: Top Scholar",pr:200},
 {id:"fx_mh",cat:"fx",zh:"墨花粒子",en:"Ink-burst FX",pr:200},
 {id:"fx_jf",cat:"fx",zh:"金粉彩带",en:"Gold Dust FX",pr:400}];
function inv(){return ls("inv",[])}
function eq(){var e=ls("eq",{});if(!e||typeof e!=="object")e={};return e}
function shopDef(id){for(var i=0;i<SHOP.length;i++)if(SHOP[i].id===id)return SHOP[i];return null}
function buyItem(id){var d=shopDef(id);if(!d)return;
  if(inv().indexOf(id)>=0){equipItem(id);return}
  if(d.pr>0&&coins()<d.pr){poor(d.pr);return}
  if(d.pr>0&&!spend(d.pr,"shop",T("雅集 · ","Shop · ")+dname(d)))return;
  var v=inv();v.push(id);lss("inv",v);equipItem(id);
  bump("shopN",1);achCheck();toast("🎎 "+T("购得 ","Bought ")+dname(d));
  paintPanel()}
function equipItem(id){var d=shopDef(id);if(!d)return;var e=eq();e[d.cat]=id;lss("eq",e);applyEquip();paintPanel()}
function applyEquip(){try{
  var e=eq(),root=document.documentElement;
  ["zwj-paper-ym","zwj-paper-lz","zwj-paper-jb","zwj-fx-mh","zwj-fx-jf"].forEach(function(c){root.classList.remove(c)});
  if(e.paper==="pp_ym")root.classList.add("zwj-paper-ym");
  if(e.paper==="pp_lz")root.classList.add("zwj-paper-lz");
  if(e.paper==="pp_jb")root.classList.add("zwj-paper-jb");
  if(e.fx==="fx_mh")root.classList.add("zwj-fx-mh");
  if(e.fx==="fx_jf")root.classList.add("zwj-fx-jf");
  document.querySelectorAll(".zwj-frame").forEach(function(x){x.remove()});
  if(e.frame&&e.frame!=="fr_by"){var f=document.createElement("style");f.className="zwj-frame";
    var col=e.frame==="fr_zy"?"#c9a227":(e.frame==="fr_th"?"#9a7bd0":"#4a7ba6");
    f.textContent="header img.rounded-full,.av,img.avatar{outline:3px solid "+col+"!important;outline-offset:2px}";
    document.head.appendChild(f)}
}catch(e){}}
function gacha(){var cost=50;if(coins()<cost){poor(cost);return}
  var owned=inv(),pool=SHOP.filter(function(d){return d.pr>0&&owned.indexOf(d.id)<0});
  if(!pool.length){toast(T("雅集已集齐","Collection complete"));return}
  if(!spend(cost,"gacha","开运签"))return;
  var tot=0;pool.forEach(function(d){tot+=Math.max(1,Math.round(600/d.pr))});
  var r=Math.random()*tot,pick=pool[0],acc=0;
  for(var i=0;i<pool.length;i++){acc+=Math.max(1,Math.round(600/pool[i].pr));if(r<acc){pick=pool[i];break}}
  var v=inv();v.push(pick.id);lss("inv",v);equipItem(pick.id);
  bump("gacha",1);achCheck();
  var o=overlay('<div style="text-align:center"><div style="font-size:12px;letter-spacing:.25em;color:#8a6d3b">'+T("开运签 · ","FORTUNE DRAW · ")+'</div>'
   +'<div style="font-size:44px;margin:18px 0">🎋</div>'
   +'<div id="zwjG2" style="font-size:20px;font-weight:800;color:#8f2f1f;min-height:30px"></div>'
   +'<div style="font-size:13px;color:#7a5c2e;margin-top:6px;min-height:20px" id="zwjG3"></div>'
   +'<button data-x style="margin-top:18px;padding:9px 26px;border:0;border-radius:99px;background:#8f2f1f;color:#f7ecd2;font:700 14px system-ui;cursor:pointer">'+T("收入雅集","Collect")+'</button></div>');
  setTimeout(function(){var g2=o.el.querySelector("#zwjG2"),g3=o.el.querySelector("#zwjG3");
    if(g2)g2.textContent=dname(pick); if(g3)g3.textContent=T("已收入雅集 · 已装备","Added to collection · equipped");
    try{if(window.sKey)window.sKey()}catch(e){}},700)}

/* ---------- 押注 wager (chess) ---------- */
var wager={bet:0};
function wagerStart(bet){bet=Math.floor(bet||0);if(bet<5||bet>50)return false;
  if(coins()<bet){poor(bet);return false}
  if(!spend(bet,"wager",T("押注 ","Wager ")+bet))return false;
  wager.bet=bet;bump("wager",1);track("wager");toast("🎲 "+T("已押 ","Bet ")+bet+" "+T("铜钱","coins"));return true}
function wagerSettle(win){var b=wager.bet;wager.bet=0;if(!b)return 0;
  if(win){var r=earn(b*2,"wager",T("押注胜 · 本金x2","Wager win · 2x"));bump("wagerWin",1);achCheck();return r}return 0}

/* ---------- 随机机缘 (play page only) ---------- */
var QUIZ=[
 {q:"「天」的意思是？",opts:["天空","大地","火焰"],a:0},
 {q:"「水」的拼音是？",opts:["huǒ","shuǐ","mù"],a:1},
 {q:"「人」怎么读？",opts:["rén","rǔ","rì"],a:0},
 {q:"「月」通常指？",opts:["太阳","月亮","星星"],a:1},
 {q:"「一」的拼音是？",opts:["èr","yī","sān"],a:1},
 {q:"「山」的意思是？",opts:["河流","高山","平原"],a:1},
 {q:"「口」的拼音是？",opts:["kǒu","mā","shǒu"],a:0},
 {q:"「日」通常指？",opts:["月亮","太阳","星辰"],a:1}];
var lastEvent=ls("eventT",0);
function maybeEvent(){try{
  if(!/play\//.test(location.pathname))return;
  if(document.hidden)return;
  if(document.querySelector(".zwj-ov"))return;
  var now=Date.now();if(now-lastEvent<15*60*1000)return;
  if(Math.random()>0.10)return;
  lastEvent=now;lss("eventT",now);
  if(Math.random()<0.6){var g=15+Math.floor(Math.random()*4)*15;
    var o=overlay('<div style="text-align:center"><div style="font-size:12px;letter-spacing:.25em;color:#8a6d3b">'+T("机缘 · ","FORTUNE · ")+'</div>'
     +'<div style="font-size:46px;margin:14px 0">🕊️</div>'
     +'<div style="font-size:17px;font-weight:700">'+T("飞鸽传书","A carrier pigeon arrives")+'</div>'
     +'<div style="font-size:14px;color:#7a5c2e;margin-top:6px">+'+g+' '+T("铜钱","coins")+'</div>'
     +'<button id="zwjEvOk" style="margin-top:16px;padding:9px 26px;border:0;border-radius:99px;background:#8f2f1f;color:#f7ecd2;font:700 14px system-ui;cursor:pointer">'+T("收下","Accept")+'</button></div>');
    o.el.querySelector("#zwjEvOk").onclick=function(){earn(g,"event",T("机缘 · 飞鸽","Event · Pigeon"));track("event");o.close()};
    setTimeout(function(){try{if(window.sKey)window.sKey()}catch(e){}},300);
  }else{var q=QUIZ[Math.floor(Math.random()*QUIZ.length)];
    var o2=overlay('<div style="text-align:center"><div style="font-size:12px;letter-spacing:.25em;color:#8a6d3b">'+T("机缘 · ","FORTUNE · ")+'</div>'
     +'<div style="font-size:40px;margin:12px 0">👴</div>'
     +'<div style="font-size:16px;font-weight:700;margin-bottom:14px">'+q.q+'</div><div id="zwjQ" style="display:flex;flex-direction:column;gap:8px"></div></div>');
    var box=o2.el.querySelector("#zwjQ");
    q.opts.forEach(function(op,i){var b=document.createElement("button");
      b.style.cssText="padding:10px;border:1.5px solid #d8c49a;border-radius:12px;background:#fffaf0;color:#3a2d1c;font:600 15px system-ui;cursor:pointer";
      b.textContent=op;b.onclick=function(){
        if(i===q.a){b.style.background="#d8ecd0";b.style.borderColor="#4a8f5d";earn(40,"event",T("机缘 · 考校","Event · Trial"));track("event");toast("🎉 +40 "+T("铜钱","coins"))}
        else{b.style.background="#f3d9d0";b.style.borderColor="#b0604a";toast(T("答错了","Wrong answer"),"warn")}
        setTimeout(function(){o2.close()},700)};
      box.appendChild(b)});
  }}catch(e){}}

/* ---------- panel UI ---------- */
var panel=null,panelTab="quest";
function ensurePanel(){
  if(panel)return panel;
  var st=document.createElement("style");st.textContent=
   "@keyframes zwjTin{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}"+
   "@keyframes zwjFin{from{opacity:0}to{opacity:1}}"+
   "@keyframes zwjShake{0%,100%{transform:rotate(0)}20%{transform:rotate(-7deg)}40%{transform:rotate(6deg)}60%{transform:rotate(-5deg)}80%{transform:rotate(3deg)}}"+
   "@keyframes zwjPop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}"+
   ".zwj-btn{position:fixed;right:14px;bottom:14px;z-index:2147483200;width:46px;height:46px;border-radius:50%;border:2px solid #c9a227;background:linear-gradient(160deg,#8f2f1f,#6d1f14);color:#f7ecd2;font:800 20px/1 'Songti SC',serif;cursor:pointer;box-shadow:0 6px 20px rgba(120,40,20,.4);display:flex;align-items:center;justify-content:center;transition:transform .2s}"+
   ".zwj-btn:hover{transform:scale(1.08)}"+
   ".zwj-panel{position:fixed;right:14px;bottom:70px;z-index:2147483300;width:min(360px,92vw);max-height:72vh;overflow:auto;border-radius:18px;background:linear-gradient(165deg,#fdf8ec,#f2e7cf);color:#3a2d1c;box-shadow:0 20px 60px rgba(0,0,0,.4);font-family:Georgia,'Songti SC',serif;animation:zwjTin2 .3s ease}"+
   "@keyframes zwjTin2{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}"+
   ".zwj-tabs{display:flex;gap:4px;padding:10px 12px 0;border-bottom:1.5px solid #e2d2ae}"+
   ".zwj-tab{flex:1;padding:8px 4px;border:0;background:none;font:700 13px system-ui;color:#8a6d3b;cursor:pointer;border-bottom:2.5px solid transparent}"+
   ".zwj-tab.on{color:#8f2f1f;border-bottom-color:#8f2f1f}"+
   ".zwj-body{padding:14px 16px 18px}"+
   ".zwj-q{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e6d6ae;border-radius:12px;margin-bottom:8px;background:#fffaf0}"+
   ".zwj-q.done{opacity:.55}"+
   ".zwj-q .t{flex:1;font-size:14px}"+
   ".zwj-q .rw{font-size:12px;color:#8a6d3b;white-space:nowrap}"+
   ".zwj-q button{padding:6px 14px;border:0;border-radius:99px;background:#8f2f1f;color:#f7ecd2;font:700 12.5px system-ui;cursor:pointer}"+
   ".zwj-q button:disabled{background:#c9b890}"+
   ".zwj-ach{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px dashed #e2d2ae;font-size:13.5px}"+
   ".zwj-ach.got{opacity:.45}"+
   ".zwj-ach .rw{margin-left:auto;color:#8f2f1f;font-weight:700;font-size:12.5px}"+
   ".zwj-shop{display:grid;grid-template-columns:1fr 1fr;gap:8px}"+
   ".zwj-it{padding:10px;border:1.5px solid #e6d6ae;border-radius:12px;background:#fffaf0;cursor:pointer;text-align:center;transition:border-color .15s}"+
   ".zwj-it:hover{border-color:#c9a227}"+
   ".zwj-it.own{border-color:#8f2f1f;background:#fdf0e2}"+
   ".zwj-it .n{font-size:13.5px;font-weight:700}"+
   ".zwj-it .p{font-size:11.5px;color:#8a6d3b;margin-top:3px}"+
   ".zwj-cat{font-size:11px;letter-spacing:.15em;color:#a3803f;margin:10px 0 6px;font-weight:700}"+
   "html.zwj-paper-ym body::after{content:'';position:fixed;inset:0;pointer-events:none;z-index:2147483100;opacity:.05;background:repeating-linear-gradient(45deg,transparent 0 16px,rgba(110,80,30,.6) 16px 17px)}"+
   "html.zwj-paper-lz body::after{content:'';position:fixed;inset:0;pointer-events:none;z-index:2147483100;opacity:.05;background:radial-gradient(rgba(140,40,30,.5) 1.2px,transparent 1.3px);background-size:22px 22px}"+
   "html.zwj-paper-jb body::after{content:'';position:fixed;inset:0;pointer-events:none;z-index:2147483100;opacity:.06;background:linear-gradient(115deg,transparent 30%,rgba(212,175,55,.35) 45%,rgba(255,230,150,.5) 50%,rgba(212,175,55,.35) 55%,transparent 70%);background-size:300% 300%;animation:zwjGold 9s linear infinite}"+
   "@keyframes zwjGold{0%{background-position:0% 0%}100%{background-position:300% 300%}}"+
   "html.zwj-fx-mh .zwj-btn{animation:zwjBtnPulse 2.2s ease-in-out infinite}"+
   "html.zwj-fx-jf .zwj-btn{box-shadow:0 0 20px rgba(212,175,55,.85),0 6px 20px rgba(120,40,20,.4)}"+
   "@keyframes zwjBtnPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}";
  document.head.appendChild(st);
  /* 「签」入口已彻底删除，不再注入按钮 */
  panel=document.createElement("div");panel.className="zwj-panel";panel.style.display="none";
  panel.addEventListener("click",function(e){e.stopPropagation()});
  document.body.appendChild(panel);return panel}
function togglePanel(){/* 签面板入口已删除 */return}
function paintPanel(){if(!panel||panel.style.display==="none")return;
  var bal=coins(),q=quests(),a=achs(),invv=inv(),e=eq();
  var title="";for(var i=0;i<SHOP.length;i++)if(SHOP[i].id===e.title)title=SHOP[i].zh;
  var tabs=[['quest',T("今日签","Daily")],['ach',T("功名碑","Honors")],['shop',T("雅集","Collection")]];
  var h='<div style="padding:12px 16px 8px;display:flex;align-items:center;gap:10px;border-bottom:1px solid #e2d2ae">'
    +'<div style="width:38px;height:38px;border-radius:50%;background:#8f2f1f;color:#f7ecd2;display:flex;align-items:center;justify-content:center;font:800 18px serif">'+(en()?"☯":"签")+'</div>'
    +'<div style="flex:1"><div style="font-weight:800;font-size:15px">'+T("游艺","Games & Fortune")+'</div>'
    +(title?'<div style="font-size:12px;color:#8a6d3b">「'+title+'」</div>':'')+'</div>'
    +'<div style="font-weight:800;color:#8f2f1f">'+(unl()?"♾️":bal)+' '+T("钱","coins")+'</div></div>'
   +'<div class="zwj-tabs">'+tabs.map(function(t){return '<button class="zwj-tab'+(panelTab===t[0]?" on":"")+'" data-tab="'+t[0]+'">'+t[1]+'</button>'}).join("")+'</div><div class="zwj-body">';
  if(panelTab==="quest"){
    h+=q.items.map(function(it){var d=questDef(it.id),done=qDone(it);
      return '<div class="zwj-q'+(it.claimed?" done":"")+'"><div class="t">'+(en()?d.en:d.zh)+'</div>'
       +'<div class="rw">+'+d.rw+'</div>'
       +(it.claimed?'<span style="color:#4a8f5d;font-size:12px">✓</span>':(done?'<button data-claim="'+it.id+'">'+T("领取","Claim")+'</button>':'<button disabled>…</button>'))+'</div>'}).join("")
     +'<div style="font-size:12px;color:#8a6d3b;margin-top:8px">'+T("每日零点换新签 · 三签全领加奖","New sticks at midnight · claim all 3 for bonus")+'</div>';
  }else if(panelTab==="ach"){
    h+=ACHS.map(function(d){var got=a[d.id];
      return '<div class="zwj-ach'+(got?" got":"")+'"><span style="font-size:17px">'+(got?"🏅":"🔒")+'</span><span>'+(en()?d.en:d.zh)+'</span><span class="rw">+'+d.rw+'</span></div>'}).join("");
  }else{
    h+='<button id="zwjGacha" style="width:100%;padding:11px;border:0;border-radius:12px;background:linear-gradient(160deg,#8f2f1f,#6d1f14);color:#f7ecd2;font:800 14px system-ui;cursor:pointer;margin-bottom:4px">🎋 '+T("开运签 · 50 钱","Fortune Draw · 50")+'</button>'
     +'<div style="font-size:11.5px;color:#8a6d3b;margin-bottom:8px">'+T("随机获得未收藏的雅集珍品","Draw a random item you don't own yet")+'</div>';
    var PERK={brush:T("收益+30%","earn +30%"),paper:T("收益+20%","earn +20%"),sound:T("收益+25%","earn +25%")};
    var cats={brush:T("笔刷","Brushes"),paper:T("宣纸","Papers"),sound:T("音效","Sounds"),frame:T("头像框","Frames"),title:T("称号","Titles"),fx:T("特效","Effects")};
    Object.keys(cats).forEach(function(c){
      h+='<div class="zwj-cat">'+cats[c]+(PERK[c]?' <span style="color:#8f2f1f;font-weight:400">'+PERK[c]+'</span>':'')+'</div><div class="zwj-shop">';
      SHOP.filter(function(d){return d.cat===c}).forEach(function(d){
        var own=invv.indexOf(d.id)>=0,on=e[d.cat]===d.id;
        h+='<div class="zwj-it'+(own?" own":"")+'" data-buy="'+d.id+'"><div class="n">'+(en()?d.en:d.zh)+(on?' <span style="color:#8f2f1f">●</span>':"")+'</div><div class="p">'+(own?T("已拥有","Owned"):(d.pr===0?T("默认","Default"):("🪙 "+d.pr)))+'</div></div>'});
      h+='</div>'});
  }
  h+='</div>';
  panel.innerHTML=h;
  panel.querySelectorAll(".zwj-tab").forEach(function(b){b.onclick=function(){panelTab=b.dataset.tab;paintPanel()}});
  panel.querySelectorAll("[data-claim]").forEach(function(b){b.onclick=function(){claimQuest(b.dataset.claim)}});
  panel.querySelectorAll("[data-buy]").forEach(function(b){b.onclick=function(){buyItem(b.dataset.buy)}});
  var g=panel.querySelector("#zwjGacha");if(g)g.onclick=gacha}

/* ---------- public API ---------- */
window.ZW_JOY={
  open:togglePanel,
  chest:chest,
  track:track,
  comboMult:comboMult,
  comboHit:comboHit,
  comboMiss:comboMiss,
  wagerStart:wagerStart,
  wagerSettle:wagerSettle,
  gacha:gacha,
  buy:buyItem,
  onSection:function(o){try{
    bump("sec",1);achCheck();
    var secR=earn(10,"section",T("小节通关","Section clear"));
    if(secR)setTimeout(function(){toast("📜 "+T("小节通关 +","Section clear +")+secR+" "+T("铜钱","coins"))},380);
    var clean=o&&(o.clean||(o.acc>=95));
    if(clean){bump("clutch",1);var cb=earn(8,"event",T("险胜 · 零错/高精度","Clutch · flawless"));if(cb)toast("⚡ "+T("险胜 +","")+cb+" "+T("铜钱","coins"))}
    chest(o&&o.allDone?"tier": "section",!!(o&&o.allDone));
  }catch(e){}},
  onGameOver:function(kind,score,best){try{
    bump("go_"+kind,1);
    if(kind==="snake"&&score>=30)track("snake30");
    if(kind==="arcade"&&score>=150)track("arc150");
    if(Math.random()<0.4)chest(kind);
  }catch(e){}},
  refresh:paintPanel};

/* ---------- boot ---------- */
function boot(){try{
  comboLoad();/* ensureComboEl removed */wrapCredits();applyEquip();/* 签 panel/button not mounted */
  /* 点击外部关闭：本帧 + 跨 iframe 广播（嵌入模式下面板可能开在别的文档里） */
  var pcLast={id:null};
  function pcClose(){if(panel)panel.style.display="none"}
  function pcMsg(id){try{if(window.parent!==window)window.parent.postMessage({zwj:"pc",id:id},location.origin)}catch(_){}
    document.querySelectorAll("iframe").forEach(function(f){try{if(f.contentWindow)f.contentWindow.postMessage({zwj:"pc",id:id},location.origin)}catch(_){}})}
  window.addEventListener("message",function(e){try{var d=e.data;
    if(d&&d.zwj==="pc"&&e.origin===location.origin){if(d.id===pcLast.id)return;pcLast.id=d.id;pcClose();pcMsg(d.id)}}catch(_){}});
  document.addEventListener("click",function(e){try{
    if(e.target.closest&&e.target.closest(".zwj-ov"))return;
    var inside=panel&&panel.contains(e.target),onBtn=window.__zwjBtn&&window.__zwjBtn.contains(e.target);
    if(inside||onBtn)return;
    var id="c"+Date.now()+""+Math.random();pcLast.id=id;pcClose();pcMsg(id);
  }catch(_){}});
  setInterval(function(){try{maybeEvent();achCheck();if(combo.n>0&&Date.now()-combo.last>25000){combo.n=0;combo.t4=false;combo.t8=false;comboSave();paintCombo()}}catch(e){}},60000);
  setTimeout(function(){achCheck()},3000);
  /* chess wager injection */
  var mo=new MutationObserver(function(){try{
    var cm=document.getElementById("chess-modal");
    if(cm&&!cm.classList.contains("hidden")&&!cm.querySelector(".zwj-bet")){
      var row=document.createElement("div");row.className="zwj-bet";
      row.style.cssText="display:flex;gap:6px;align-items:center;justify-content:center;margin-top:8px;flex-wrap:wrap";
      row.innerHTML='<span style="font-size:12px;color:#8a6d3b">'+T("押注","Wager")+':</span>';
      [5,10,20,50].forEach(function(v){var b=document.createElement("button");
        b.textContent="🪙"+v;b.style.cssText="padding:5px 10px;border:1.5px solid #d8c49a;border-radius:99px;background:#fffaf0;color:#3a2d1c;font:700 12px system-ui;cursor:pointer";
        b.onclick=function(){wagerStart(v)};row.appendChild(b)});
      var tip=cm.querySelector("#chessTip");
      if(tip&&tip.parentNode)tip.parentNode.insertBefore(row,tip.nextSibling);else cm.appendChild(row);
    }
  }catch(e){}});
  mo.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
  /* 语言切换时面板即时重绘（zw-op-en class 变化） */
  try{new MutationObserver(function(){try{paintPanel()}catch(e){}}).observe(document.documentElement,{attributes:true,attributeFilter:["class"]})}catch(e){}
}catch(e){}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
})();
